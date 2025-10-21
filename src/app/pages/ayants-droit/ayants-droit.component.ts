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

import { AyantDroit } from '../../core/models/ayant-droit';
import { Adherent } from '../../core/models/adherent';
import {
  AyantDroitService,
  CreateAyantDroitPayload,
  UpdateAyantDroitPayload
} from '../../core/services/ayant-droit.service';
import { AdherentService } from '../../core/services/adherent.service';
import { AuthService } from '../../core/services/auth.service';

type StatusFilter = 'all' | 'actif' | 'suspendu';
type LienFilter = 'all' | 'conjoint' | 'enfant' | 'parent';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

const LIEN_OPTIONS: Array<{ value: 'conjoint' | 'enfant' | 'parent'; label: string }> = [
  { value: 'conjoint', label: 'Conjoint' },
  { value: 'enfant', label: 'Enfant' },
  { value: 'parent', label: 'Parent' }
];

const STATUT_OPTIONS: Array<{ value: 'actif' | 'suspendu'; label: string }> = [
  { value: 'actif', label: 'Actif' },
  { value: 'suspendu', label: 'Suspendu' }
];

const SEXE_OPTIONS = [
  { value: 'M', label: 'Masculin' },
  { value: 'F', label: 'Feminin' },
  { value: 'Autre', label: 'Autre' }
];

@Component({
  selector: 'app-ayants-droit',
  templateUrl: './ayants-droit.component.html',
  styleUrl: './ayants-droit.component.css',
  standalone: false
})
export class AyantsDroitComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ayantDroitService = inject(AyantDroitService);
  private readonly adherentService = inject(AdherentService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly ayantsDroit = signal<AyantDroit[]>([]);
  protected readonly adherents = signal<Adherent[]>([]);

  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly adherentsLoading = signal(true);
  protected readonly adherentsError = signal<string | null>(null);

  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly selectedAyant = signal<AyantDroit | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});

  protected readonly searchTerm = signal('');
  protected readonly adherentFilter = signal<number | 'all'>('all');
  protected readonly statutFilter = signal<StatusFilter>('all');
  protected readonly lienFilter = signal<LienFilter>('all');

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly pageSizeOptions = [10, 20, 50, 100];
  protected readonly pageSize = signal<number>(20);
  protected readonly currentPage = signal<number>(1);

  protected readonly filteredAyants = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const adherent = this.adherentFilter();
    const statut = this.statutFilter();
    const lien = this.lienFilter();

    return this.ayantsDroit().filter((ayant) => {
      if (adherent !== 'all' && ayant.adherent_id !== adherent) {
        return false;
      }

      if (statut !== 'all' && ayant.statut !== statut) {
        return false;
      }

      if (lien !== 'all' && ayant.lien !== lien) {
        return false;
      }

      if (!term) {
        return true;
      }

      const adherentName = ayant.adherent
        ? `${ayant.adherent.prenom || ''} ${ayant.adherent.nom || ''} ${ayant.adherent.matricule || ''}`.toLowerCase()
        : '';

      const haystack = [
        ayant.prenom,
        ayant.nom,
        ayant.lien,
        adherentName
      ]
        .filter(Boolean)
        .map((value) => value!.toLowerCase());

      return haystack.some((value) => value.includes(term));
    });
  });

  protected readonly totalItems = computed(() => this.filteredAyants().length);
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
  protected readonly paginatedAyants = computed(() => {
    const items = this.filteredAyants();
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

  protected readonly lienOptions = LIEN_OPTIONS;
  protected readonly statutOptions = STATUT_OPTIONS;
  protected readonly sexeOptions = SEXE_OPTIONS;

  protected readonly form = this.fb.group({
    adherent_id: this.fb.control<number | null>(null, Validators.required),
    lien: this.fb.control<'conjoint' | 'enfant' | 'parent' | null>(null, Validators.required),
    prenom: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    nom: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    photo: this.fb.control<string | null>(null, Validators.maxLength(255)),
    date_naissance: this.fb.control<string | null>(null),
    sexe: this.fb.control<string | null>(null, Validators.maxLength(10)),
    statut: this.fb.control<'actif' | 'suspendu' | null>(null, Validators.required)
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
    this.loadReferentials();
    this.loadAyants();
  }

  openCreateForm(): void {
    this.selectedAyant.set(null);
    this.form.reset({
      adherent_id: null,
      lien: null,
      prenom: '',
      nom: '',
      photo: null,
      date_naissance: null,
      sexe: null,
      statut: 'actif'
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  openEditForm(ayant: AyantDroit): void {
    this.selectedAyant.set(ayant);
    this.form.reset({
      adherent_id: ayant.adherent_id ?? null,
      lien: (ayant.lien as 'conjoint' | 'enfant' | 'parent') ?? null,
      prenom: ayant.prenom ?? '',
      nom: ayant.nom ?? '',
      photo: ayant.photo ?? null,
      date_naissance: ayant.date_naissance ?? null,
      sexe: ayant.sexe ?? null,
      statut: (ayant.statut as 'actif' | 'suspendu') ?? 'actif'
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formSubmitting.set(false);
    this.selectedAyant.set(null);
    this.apiErrors.set({});
    this.form.reset({
      adherent_id: null,
      lien: null,
      prenom: '',
      nom: '',
      photo: null,
      date_naissance: null,
      sexe: null,
      statut: null
    });
  }

  onAdherentFilterChange(rawValue: string): void {
    if (rawValue === 'all') {
      this.adherentFilter.set('all');
      this.resetPagination();
      return;
    }

    const nextValue = Number(rawValue);
    if (Number.isFinite(nextValue)) {
      this.adherentFilter.set(nextValue);
      this.resetPagination();
    }
  }

  onStatutFilterChange(rawValue: string): void {
    const allowed: StatusFilter[] = ['all', 'actif', 'suspendu'];
    this.statutFilter.set(allowed.includes(rawValue as StatusFilter) ? (rawValue as StatusFilter) : 'all');
    this.resetPagination();
  }

  onLienFilterChange(rawValue: string): void {
    const allowed: LienFilter[] = ['all', 'conjoint', 'enfant', 'parent'];
    this.lienFilter.set(allowed.includes(rawValue as LienFilter) ? (rawValue as LienFilter) : 'all');
    this.resetPagination();
  }

  onClearFilters(): void {
    this.adherentFilter.set('all');
    this.statutFilter.set('all');
    this.lienFilter.set('all');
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

    const payloadBase: Partial<CreateAyantDroitPayload & UpdateAyantDroitPayload> = {
      adherent_id: values.adherent_id ?? undefined,
      lien: values.lien ?? undefined,
      prenom: values.prenom.trim(),
      nom: values.nom.trim(),
      photo: normalize(values.photo),
      date_naissance: values.date_naissance ?? null,
      sexe: normalize(values.sexe),
      statut: values.statut ?? undefined
    };

    if (!payloadBase.adherent_id || !payloadBase.lien || !payloadBase.statut) {
      if (!payloadBase.adherent_id) {
        this.form.controls.adherent_id.setErrors({ required: true });
      }
      if (!payloadBase.lien) {
        this.form.controls.lien.setErrors({ required: true });
      }
      if (!payloadBase.statut) {
        this.form.controls.statut.setErrors({ required: true });
      }
      return;
    }

    this.formSubmitting.set(true);
    this.apiErrors.set({});

    const selected = this.selectedAyant();

    if (selected) {
      this.ayantDroitService
        .update(selected.id, payloadBase)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.formSubmitting.set(false);
            this.applyUpdatedAyant(updated);
            this.feedback.set({ kind: 'success', text: 'Ayant droit mis a jour.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de mettre a jour l\'ayant droit.')
        });
      return;
    }

    const createPayload: CreateAyantDroitPayload = {
      ...(payloadBase as CreateAyantDroitPayload)
    };

    this.ayantDroitService
      .create(createPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.formSubmitting.set(false);
          this.insertAyant(created);
          this.feedback.set({ kind: 'success', text: 'Ayant droit cree.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de creer l\'ayant droit.')
      });
  }

  deleteAyant(ayant: AyantDroit): void {
    if (this.deleteInProgress()) {
      return;
    }

    const confirmed = window.confirm(
      `Supprimer l'ayant droit "${ayant.prenom} ${ayant.nom}" ?`
    );
    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(ayant.id);
    this.ayantDroitService
      .delete(ayant.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteInProgress.set(null);
          this.ayantsDroit.update((items) => items.filter((item) => item.id !== ayant.id));
          this.feedback.set({ kind: 'success', text: 'Ayant droit supprime.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer l\'ayant droit.');
        }
      });
  }

  trackByAyantId(_index: number, ayant: AyantDroit): number {
    return ayant.id;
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

  private loadAyants(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.ayantDroitService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ayants) => {
          this.listLoading.set(false);
          this.setAyants(ayants);
          this.resetPagination();
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les ayants droit.', true);
        }
      });
  }

  private loadReferentials(): void {
    this.adherentsLoading.set(true);
    this.adherentsError.set(null);

    this.adherentService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (adherents) => {
          this.adherentsLoading.set(false);
          this.adherents.set(
            [...adherents].sort((a, b) => {
              const nameA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
              const nameB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
              return nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
            })
          );
        },
        error: () => {
          this.adherentsLoading.set(false);
          this.adherentsError.set('Impossible de charger les adherents.');
        }
      });
  }

  private setAyants(ayants: AyantDroit[]): void {
    this.ayantsDroit.set(
      [...ayants].sort((a, b) => {
        const nameA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
        const nameB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
        return nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
      })
    );
  }

  private insertAyant(ayant: AyantDroit): void {
    this.ayantsDroit.update((items) =>
      [...items, ayant].sort((a, b) => {
        const nameA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
        const nameB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
        return nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
      })
    );
  }

  private applyUpdatedAyant(updated: AyantDroit): void {
    this.ayantsDroit.update((items) =>
      items
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) => {
          const nameA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
          const nameB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
          return nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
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
