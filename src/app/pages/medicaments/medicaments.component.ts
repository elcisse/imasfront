import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';

import { Medicament } from '../../core/models/medicament';
import {
  CreateMedicamentPayload,
  MedicamentService,
  UpdateMedicamentPayload
} from '../../core/services/medicament.service';
import { AuthService } from '../../core/services/auth.service';

type StatusFilter = 'all' | 'actif' | 'inactif';
type BooleanFilter = 'all' | 'true' | 'false';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

const STATUT_OPTIONS: Array<{ value: 'actif' | 'inactif'; label: string }> = [
  { value: 'actif', label: 'Actif' },
  { value: 'inactif', label: 'Inactif' }
];

@Component({
  selector: 'app-medicaments',
  templateUrl: './medicaments.component.html',
  styleUrl: './medicaments.component.css',
  standalone: false
})
export class MedicamentsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly medicamentService = inject(MedicamentService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly medicaments = signal<Medicament[]>([]);
  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly mutationInProgress = signal<number | null>(null);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly selectedMedicament = signal<Medicament | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});

  protected readonly searchTerm = signal('');
  protected readonly statutFilter = signal<StatusFilter>('all');
  protected readonly actifFilter = signal<BooleanFilter>('all');
  protected readonly exclusionFilter = signal<BooleanFilter>('all');

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly pageSizeOptions = [10, 20, 50, 100];
  protected readonly pageSize = signal<number>(20);
  protected readonly currentPage = signal<number>(1);

  protected readonly filteredMedicaments = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const statut = this.statutFilter();
    const actif = this.actifFilter();
    const exclusion = this.exclusionFilter();

    return this.medicaments().filter((medicament) => {
      if (statut !== 'all') {
        if ((medicament.statut_temp ?? 'actif') !== statut) {
          return false;
        }
      }

      if (actif !== 'all') {
        const isActive = medicament.actif;
        if ((actif === 'true' && !isActive) || (actif === 'false' && isActive)) {
          return false;
        }
      }

      if (exclusion !== 'all') {
        const isExcluded = medicament.exclusion;
        if ((exclusion === 'true' && !isExcluded) || (exclusion === 'false' && isExcluded)) {
          return false;
        }
      }

      if (!term) {
        return true;
      }

      const haystack = [
        medicament.marque,
        medicament.code,
        medicament.dci_temp,
        medicament.forme,
        medicament.voie,
        medicament.dosage_temp
      ]
        .filter(Boolean)
        .map((value) => value!.toLowerCase());

      return haystack.some((value) => value.includes(term));
    });
  });

  protected readonly totalItems = computed(() => this.filteredMedicaments().length);
  protected readonly totalPages = computed(() => {
    const total = this.totalItems();
    const size = this.pageSize();
    return total > 0 ? Math.ceil(total / size) : 1;
  });
  protected readonly pageStart = computed(() => {
    if (!this.totalItems()) {
      return 0;
    }
    return (this.currentPage() - 1) * this.pageSize() + 1;
  });
  protected readonly pageEnd = computed(() => {
    if (!this.totalItems()) {
      return 0;
    }
    return Math.min(this.pageStart() + this.pageSize() - 1, this.totalItems());
  });
  protected readonly paginatedMedicaments = computed(() => {
    const items = this.filteredMedicaments();
    const size = this.pageSize();
    const page = this.currentPage();
    const totalPages = this.totalPages();
    const safePage = Math.min(Math.max(page, 1), totalPages);
    if (safePage !== page) {
      queueMicrotask(() => this.currentPage.set(safePage));
    }
    const start = (safePage - 1) * size;
    return items.slice(start, start + size);
  });

  protected readonly statutOptions = STATUT_OPTIONS;

  protected readonly form = this.fb.group({
    marque: this.fb.control<string | null>(null, Validators.maxLength(255)),
    code: this.fb.control<string | null>(null, Validators.maxLength(255)),
    dci_temp: this.fb.control<string | null>(null, Validators.maxLength(255)),
    forme: this.fb.control<string | null>(null, Validators.maxLength(255)),
    voie: this.fb.control<string | null>(null, Validators.maxLength(60)),
    dosage_val: this.fb.control<string | null>(null, Validators.maxLength(255)),
    dosage_temp: this.fb.control<string | null>(null, Validators.maxLength(255)),
    presentation: this.fb.control<string | null>(null, Validators.maxLength(255)),
    barcode: this.fb.control<string | null>(null, Validators.maxLength(32)),
    atc_code: this.fb.control<string | null>(null, Validators.maxLength(50)),
    exclusion: this.fb.nonNullable.control(false),
    prix_vente_ht: this.fb.control<string | null>(null, Validators.maxLength(255)),
    actif: this.fb.nonNullable.control(true),
    prix_reference_temp: this.fb.control<string | null>(null, Validators.maxLength(255)),
    statut_temp: this.fb.control<'actif' | 'inactif' | null>(null, Validators.required)
  });

  constructor() {
    effect(() => {
      if (!this.formVisible()) {
        this.apiErrors.set({});
      }
    });
  }

  ngOnInit(): void {
    this.observeSearchChanges();
    this.loadMedicaments();
  }

  openCreateForm(): void {
    this.selectedMedicament.set(null);
    this.form.reset({
      marque: null,
      code: null,
      dci_temp: null,
      forme: null,
      voie: null,
      dosage_val: null,
      dosage_temp: null,
      presentation: null,
      barcode: null,
      atc_code: null,
      exclusion: false,
      prix_vente_ht: null,
      actif: true,
      prix_reference_temp: null,
      statut_temp: 'actif'
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  openEditForm(medicament: Medicament): void {
    this.selectedMedicament.set(medicament);
    this.form.reset({
      marque: medicament.marque ?? null,
      code: medicament.code ?? null,
      dci_temp: medicament.dci_temp ?? null,
      forme: medicament.forme ?? null,
      voie: medicament.voie ?? null,
      dosage_val: medicament.dosage_val ?? null,
      dosage_temp: medicament.dosage_temp ?? null,
      presentation: medicament.presentation ?? null,
      barcode: medicament.barcode ?? null,
      atc_code: medicament.atc_code ?? null,
      exclusion: medicament.exclusion ?? false,
      prix_vente_ht: medicament.prix_vente_ht ?? null,
      actif: medicament.actif ?? false,
      prix_reference_temp: medicament.prix_reference_temp ?? null,
      statut_temp: (medicament.statut_temp as 'actif' | 'inactif') ?? 'actif'
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formSubmitting.set(false);
    this.selectedMedicament.set(null);
    this.apiErrors.set({});
    this.form.reset({
      marque: null,
      code: null,
      dci_temp: null,
      forme: null,
      voie: null,
      dosage_val: null,
      dosage_temp: null,
      presentation: null,
      barcode: null,
      atc_code: null,
      exclusion: false,
      prix_vente_ht: null,
      actif: true,
      prix_reference_temp: null,
      statut_temp: null
    });
  }

  onStatutFilterChange(rawValue: string): void {
    const allowed: StatusFilter[] = ['all', 'actif', 'inactif'];
    this.statutFilter.set(allowed.includes(rawValue as StatusFilter) ? (rawValue as StatusFilter) : 'all');
    this.resetPagination();
  }

  onActifFilterChange(rawValue: string): void {
    const allowed: BooleanFilter[] = ['all', 'true', 'false'];
    this.actifFilter.set(allowed.includes(rawValue as BooleanFilter) ? (rawValue as BooleanFilter) : 'all');
    this.resetPagination();
  }

  onExclusionFilterChange(rawValue: string): void {
    const allowed: BooleanFilter[] = ['all', 'true', 'false'];
    this.exclusionFilter.set(allowed.includes(rawValue as BooleanFilter) ? (rawValue as BooleanFilter) : 'all');
    this.resetPagination();
  }

  onClearFilters(): void {
    this.statutFilter.set('all');
    this.actifFilter.set('all');
    this.exclusionFilter.set('all');
    this.searchControl.setValue('');
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const normalize = (value: string | null | undefined) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed : null;
    };

    const payloadBase: Partial<CreateMedicamentPayload & UpdateMedicamentPayload> = {
      marque: normalize(values.marque),
      code: normalize(values.code),
      dci_temp: normalize(values.dci_temp),
      forme: normalize(values.forme),
      voie: normalize(values.voie),
      dosage_val: normalize(values.dosage_val),
      dosage_temp: normalize(values.dosage_temp),
      presentation: normalize(values.presentation),
      barcode: normalize(values.barcode),
      atc_code: normalize(values.atc_code),
      exclusion: values.exclusion ?? false,
      prix_vente_ht: normalize(values.prix_vente_ht),
      actif: values.actif ?? false,
      prix_reference_temp: normalize(values.prix_reference_temp),
      statut_temp: values.statut_temp ?? undefined
    };

    if (!payloadBase.statut_temp) {
      this.form.controls.statut_temp.setErrors({ required: true });
      return;
    }

    this.formSubmitting.set(true);
    this.apiErrors.set({});

    const selected = this.selectedMedicament();

    if (selected) {
      this.medicamentService
        .update(selected.id, payloadBase)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.formSubmitting.set(false);
            this.applyUpdatedMedicament(updated);
            this.feedback.set({ kind: 'success', text: 'Medicament mis a jour.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de mettre a jour le medicament.')
        });
      return;
    }

    const createPayload: CreateMedicamentPayload = {
      ...(payloadBase as CreateMedicamentPayload)
    };

    this.medicamentService
      .create(createPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.formSubmitting.set(false);
          this.insertMedicament(created);
          this.feedback.set({ kind: 'success', text: 'Medicament cree.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de creer le medicament.')
      });
  }

  deleteMedicament(medicament: Medicament): void {
    if (this.deleteInProgress()) {
      return;
    }

    const confirmed = window.confirm(
      `Supprimer le medicament "${medicament.marque || medicament.code || medicament.dci_temp}" ?`
    );
    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(medicament.id);
    this.medicamentService
      .delete(medicament.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteInProgress.set(null);
          this.medicaments.update((items) => items.filter((item) => item.id !== medicament.id));
          this.feedback.set({ kind: 'success', text: 'Medicament supprime.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer le medicament.');
        }
      });
  }

  toggleActif(medicament: Medicament): void {
    if (this.mutationInProgress()) {
      return;
    }

    this.mutationInProgress.set(medicament.id);
    this.medicamentService
      .update(medicament.id, { actif: !medicament.actif })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.mutationInProgress.set(null);
          this.applyUpdatedMedicament(updated);
          this.feedback.set({
            kind: 'success',
            text: updated.actif ? 'Medicament active.' : 'Medicament desactive.'
          });
        },
        error: (error) => {
          this.mutationInProgress.set(null);
          this.handleHttpError(error, 'Impossible de mettre a jour le statut actif.');
        }
      });
  }

  toggleExclusion(medicament: Medicament): void {
    if (this.mutationInProgress()) {
      return;
    }

    this.mutationInProgress.set(medicament.id);
    this.medicamentService
      .update(medicament.id, { exclusion: !medicament.exclusion })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.mutationInProgress.set(null);
          this.applyUpdatedMedicament(updated);
          this.feedback.set({
            kind: 'success',
            text: updated.exclusion ? 'Medicament exclu.' : 'Exclusion retiree.'
          });
        },
        error: (error) => {
          this.mutationInProgress.set(null);
          this.handleHttpError(error, 'Impossible de mettre a jour l\'exclusion.');
        }
      });
  }

  trackByMedicamentId(_index: number, medicament: Medicament): number {
    return medicament.id;
  }

  onPageSizeChange(rawValue: string): void {
    const nextValue = Number(rawValue);
    if (!Number.isFinite(nextValue) || nextValue <= 0) {
      return;
    }
    this.pageSize.set(nextValue);
    this.resetPagination();
  }

  goToPreviousPage(): void {
    this.currentPage.update((page) => Math.max(1, page - 1));
  }

  goToNextPage(): void {
    const total = this.totalPages();
    this.currentPage.update((page) => Math.min(total, page + 1));
  }

  private observeSearchChanges(): void {
    this.searchControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        this.searchTerm.set(value);
        this.resetPagination();
      });
  }

  private loadMedicaments(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.medicamentService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (medicaments) => {
          this.listLoading.set(false);
          this.setMedicaments(medicaments);
          this.resetPagination();
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les medicaments.', true);
        }
      });
  }

  private setMedicaments(medicaments: Medicament[]): void {
    this.medicaments.set(
      [...medicaments].sort((a, b) => {
        const marqueA = a.marque ?? '';
        const marqueB = b.marque ?? '';
        const marqueCompare = marqueA.localeCompare(marqueB, 'fr', { sensitivity: 'base' });
        if (marqueCompare !== 0) {
          return marqueCompare;
        }
        const codeA = a.code ?? '';
        const codeB = b.code ?? '';
        return codeA.localeCompare(codeB, 'fr', { sensitivity: 'base' });
      })
    );
  }

  private insertMedicament(medicament: Medicament): void {
    this.medicaments.update((items) =>
      [...items, medicament].sort((a, b) => {
        const marqueA = a.marque ?? '';
        const marqueB = b.marque ?? '';
        const marqueCompare = marqueA.localeCompare(marqueB, 'fr', { sensitivity: 'base' });
        if (marqueCompare !== 0) {
          return marqueCompare;
        }
        const codeA = a.code ?? '';
        const codeB = b.code ?? '';
        return codeA.localeCompare(codeB, 'fr', { sensitivity: 'base' });
      })
    );
  }

  private applyUpdatedMedicament(updated: Medicament): void {
    this.medicaments.update((items) =>
      items
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) => {
          const marqueA = a.marque ?? '';
          const marqueB = b.marque ?? '';
          const marqueCompare = marqueA.localeCompare(marqueB, 'fr', { sensitivity: 'base' });
          if (marqueCompare !== 0) {
            return marqueCompare;
          }
          const codeA = a.code ?? '';
          const codeB = b.code ?? '';
          return codeA.localeCompare(codeB, 'fr', { sensitivity: 'base' });
        })
    );
  }

  private resetPagination(): void {
    this.currentPage.set(1);
  }

  private handleFormError(error: unknown, fallbackMessage: string): void {
    this.formSubmitting.set(false);

    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.redirectToLogin();
        return;
      }

      if (error.status === 423) {
        this.feedback.set({
          kind: 'error',
          text: "Votre compte est desactive. Veuillez contacter l'administrateur."
        });
        return;
      }

      if (error.status === 422 && error.error) {
        this.apiErrors.set(error.error.errors || {});
        this.feedback.set({ kind: 'error', text: 'Certains champs sont invalides.' });
        return;
      }
    }

    this.feedback.set({ kind: 'error', text: fallbackMessage });
  }

  private handleHttpError(error: unknown, fallbackMessage: string, silent = false): void {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.redirectToLogin();
        return;
      }

      if (error.status === 423) {
        if (!silent) {
          this.feedback.set({
            kind: 'error',
            text: "Votre compte est desactive. Veuillez contacter l'administrateur."
          });
        }
        return;
      }
    }

    if (silent) {
      this.listError.set(fallbackMessage);
    } else {
      this.feedback.set({ kind: 'error', text: fallbackMessage });
    }
  }

  private redirectToLogin(): void {
    this.authService.clearSession();
    this.router.navigate(['/login']);
  }
}
