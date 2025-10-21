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

import { Prestataire } from '../../core/models/prestataire';
import { Department } from '../../core/models/department';
import { Classification } from '../../core/models/classification';
import {
  CreatePrestatairePayload,
  PrestataireService,
  UpdatePrestatairePayload
} from '../../core/services/prestataire.service';
import { DepartmentService } from '../../core/services/department.service';
import { ClassificationService } from '../../core/services/classification.service';
import { AuthService } from '../../core/services/auth.service';

type StatusFilter = 'all' | 'active' | 'inactive';
type TypeFilter = 'all' | 'Structure Sanitaire' | 'Pharmacie';
type SectorFilter = 'all' | 'public' | 'prive';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

const TYPE_OPTIONS: Array<{ value: 'Structure Sanitaire' | 'Pharmacie'; label: string }> = [
  { value: 'Structure Sanitaire', label: 'Structure sanitaire' },
  { value: 'Pharmacie', label: 'Pharmacie' }
];

const SECTOR_OPTIONS: Array<{ value: 'public' | 'prive'; label: string }> = [
  { value: 'public', label: 'Public' },
  { value: 'prive', label: 'Prive' }
];

@Component({
  selector: 'app-prestataires',
  templateUrl: './prestataires.component.html',
  styleUrl: './prestataires.component.css',
  standalone: false
})
export class PrestatairesComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly prestataireService = inject(PrestataireService);
  private readonly departmentService = inject(DepartmentService);
  private readonly classificationService = inject(ClassificationService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly prestataires = signal<Prestataire[]>([]);
  protected readonly departments = signal<Department[]>([]);
  protected readonly classifications = signal<Classification[]>([]);
  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly departmentsLoading = signal(true);
  protected readonly classificationsLoading = signal(true);
  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly mutationInProgress = signal<number | null>(null);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly selectedPrestataire = signal<Prestataire | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});
  protected readonly searchTerm = signal('');
  protected readonly statusFilter = signal<StatusFilter>('all');
  protected readonly typeFilter = signal<TypeFilter>('all');
  protected readonly sectorFilter = signal<SectorFilter>('all');
  protected readonly departmentFilter = signal<number | 'all'>('all');

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly pageSizeOptions = [5, 10, 20, 50];
  protected readonly pageSize = signal<number>(10);
  protected readonly currentPage = signal<number>(1);

  protected readonly filteredPrestataires = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();
    const type = this.typeFilter();
    const sector = this.sectorFilter();
    const department = this.departmentFilter();

    return this.prestataires().filter((prestataire) => {
      if (status === 'active' && prestataire.desactive) {
        return false;
      }
      if (status === 'inactive' && !prestataire.desactive) {
        return false;
      }
      if (type !== 'all' && prestataire.type !== type) {
        return false;
      }
      if (sector !== 'all' && prestataire.public_prive !== sector) {
        return false;
      }
      if (department !== 'all' && prestataire.department_id !== department) {
        return false;
      }
      if (!term) {
        return true;
      }
      const fields = [
        prestataire.denomination,
        prestataire.type,
        prestataire.telephone,
        prestataire.email || '',
        prestataire.contact_personne || '',
        prestataire.tel_contact_personne || '',
        prestataire.department?.name || '',
        prestataire.classification?.classif || '',
        prestataire.public_prive || '',
        prestataire.url_mpas || ''
      ];
      return fields.some((value) => value?.toLowerCase().includes(term));
    });
  });

  protected readonly totalItems = computed(() => this.filteredPrestataires().length);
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
  protected readonly paginatedPrestataires = computed(() => {
    const items = this.filteredPrestataires();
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

  protected readonly isEditMode = computed(() => !!this.selectedPrestataire());
  protected readonly formTitle = computed(() =>
    this.isEditMode() ? 'Modifier un prestataire' : 'Creer un prestataire'
  );

  protected readonly typesOptions = TYPE_OPTIONS;
  protected readonly sectorOptions = SECTOR_OPTIONS;

  protected readonly form = this.fb.group({
    department_id: this.fb.control<number | null>(null, Validators.required),
    classification_id: this.fb.control<number | null>(null, Validators.required),
    type: this.fb.control<'Structure Sanitaire' | 'Pharmacie' | null>(null, Validators.required),
    denomination: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    adresse: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    telephone: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(50)]),
    email: this.fb.control<string | null>(null, [Validators.email, Validators.maxLength(255)]),
    contact_personne: this.fb.control<string | null>(null, Validators.maxLength(255)),
    tel_contact_personne: this.fb.control<string | null>(null, Validators.maxLength(50)),
    date_agreement: this.fb.control<string | null>(null),
    public_prive: this.fb.control<'public' | 'prive' | null>(null),
    url_mpas: this.fb.control<string | null>(null, Validators.maxLength(2048)),
    desactive: this.fb.nonNullable.control(false)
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
    this.loadDepartments();
    this.loadClassifications();
    this.loadPrestataires();
  }

  openCreateForm(): void {
    this.selectedPrestataire.set(null);
    this.form.reset({
      department_id: null,
      classification_id: null,
      type: null,
      denomination: '',
      adresse: '',
      telephone: '',
      email: null,
      contact_personne: null,
      tel_contact_personne: null,
      date_agreement: null,
      public_prive: null,
      url_mpas: null,
      desactive: false
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  openEditForm(prestataire: Prestataire): void {
    this.selectedPrestataire.set(prestataire);
    this.form.reset({
      department_id: prestataire.department_id ?? null,
      classification_id: prestataire.classification_id ?? null,
      type: (prestataire.type as 'Structure Sanitaire' | 'Pharmacie') ?? null,
      denomination: prestataire.denomination ?? '',
      adresse: prestataire.adresse ?? '',
      telephone: prestataire.telephone ?? '',
      email: prestataire.email ?? null,
      contact_personne: prestataire.contact_personne ?? null,
      tel_contact_personne: prestataire.tel_contact_personne ?? null,
      date_agreement: prestataire.date_agreement ?? null,
      public_prive: prestataire.public_prive ?? null,
      url_mpas: prestataire.url_mpas ?? null,
      desactive: prestataire.desactive ?? false
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formSubmitting.set(false);
    this.selectedPrestataire.set(null);
    this.apiErrors.set({});
    this.form.reset({
      department_id: null,
      classification_id: null,
      type: null,
      denomination: '',
      adresse: '',
      telephone: '',
      email: null,
      contact_personne: null,
      tel_contact_personne: null,
      date_agreement: null,
      public_prive: null,
      url_mpas: null,
      desactive: false
    });
  }

  onStatusFilterChange(rawValue: string): void {
    const allowed: StatusFilter[] = ['all', 'active', 'inactive'];
    this.statusFilter.set(allowed.includes(rawValue as StatusFilter) ? (rawValue as StatusFilter) : 'all');
    this.resetPagination();
  }

  onTypeFilterChange(rawValue: string): void {
    const allowed: TypeFilter[] = ['all', 'Structure Sanitaire', 'Pharmacie'];
    this.typeFilter.set(allowed.includes(rawValue as TypeFilter) ? (rawValue as TypeFilter) : 'all');
    this.resetPagination();
  }

  onSectorFilterChange(rawValue: string): void {
    const allowed: SectorFilter[] = ['all', 'public', 'prive'];
    this.sectorFilter.set(allowed.includes(rawValue as SectorFilter) ? (rawValue as SectorFilter) : 'all');
    this.resetPagination();
  }

  onDepartmentFilterChange(rawValue: string): void {
    if (rawValue === 'all') {
      this.departmentFilter.set('all');
      this.resetPagination();
      return;
    }

    const nextValue = Number(rawValue);
    if (!Number.isFinite(nextValue)) {
      return;
    }

    this.departmentFilter.set(nextValue);
    this.resetPagination();
  }

  onClearFilters(): void {
    this.statusFilter.set('all');
    this.typeFilter.set('all');
    this.sectorFilter.set('all');
    this.departmentFilter.set('all');
    this.searchControl.setValue('');
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const trim = (value: string | null | undefined) => value?.trim() ?? '';

    const payloadBase: Partial<CreatePrestatairePayload & UpdatePrestatairePayload> = {
      department_id: values.department_id ?? undefined,
      classification_id: values.classification_id ?? undefined,
      type: values.type ?? undefined,
      denomination: trim(values.denomination),
      adresse: trim(values.adresse),
      telephone: trim(values.telephone),
      email: values.email ? values.email.trim() : null,
      contact_personne: values.contact_personne ? values.contact_personne.trim() : null,
      tel_contact_personne: values.tel_contact_personne ? values.tel_contact_personne.trim() : null,
      date_agreement: values.date_agreement ? values.date_agreement : null,
      public_prive: values.public_prive ?? null,
      url_mpas: values.url_mpas ? values.url_mpas.trim() : null,
      desactive: values.desactive ?? false
    };

    if (
      payloadBase.department_id === undefined ||
      payloadBase.classification_id === undefined ||
      payloadBase.type === undefined ||
      !payloadBase.denomination ||
      !payloadBase.adresse ||
      !payloadBase.telephone
    ) {
      if (payloadBase.department_id === undefined) {
        this.form.controls.department_id.setErrors({ required: true });
      }
      if (payloadBase.classification_id === undefined) {
        this.form.controls.classification_id.setErrors({ required: true });
      }
      if (payloadBase.type === undefined) {
        this.form.controls.type.setErrors({ required: true });
      }
      if (!payloadBase.denomination) {
        this.form.controls.denomination.setErrors({ required: true });
      }
      if (!payloadBase.adresse) {
        this.form.controls.adresse.setErrors({ required: true });
      }
      if (!payloadBase.telephone) {
        this.form.controls.telephone.setErrors({ required: true });
      }
      return;
    }

    this.formSubmitting.set(true);
    this.apiErrors.set({});

    const selected = this.selectedPrestataire();

    if (selected) {
      this.prestataireService
        .update(selected.id, payloadBase)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.formSubmitting.set(false);
            this.applyUpdatedPrestataire(updated);
            this.feedback.set({ kind: 'success', text: 'Prestataire mis a jour.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de mettre a jour le prestataire.')
        });
      return;
    }

    const createPayload: CreatePrestatairePayload = {
      department_id: payloadBase.department_id,
      classification_id: payloadBase.classification_id,
      type: payloadBase.type,
      denomination: payloadBase.denomination,
      adresse: payloadBase.adresse,
      telephone: payloadBase.telephone,
      email: payloadBase.email,
      contact_personne: payloadBase.contact_personne,
      tel_contact_personne: payloadBase.tel_contact_personne,
      date_agreement: payloadBase.date_agreement,
      public_prive: payloadBase.public_prive,
      url_mpas: payloadBase.url_mpas,
      desactive: payloadBase.desactive
    };

    this.prestataireService
      .create(createPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.formSubmitting.set(false);
          this.insertPrestataire(created);
          this.feedback.set({ kind: 'success', text: 'Prestataire cree.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de creer le prestataire.')
      });
  }

  deletePrestataire(prestataire: Prestataire): void {
    if (this.deleteInProgress()) {
      return;
    }

    const confirmed = window.confirm(
      `Supprimer le prestataire "${prestataire.denomination}" ? Cette action est definitive.`
    );

    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(prestataire.id);
    this.prestataireService
      .delete(prestataire.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteInProgress.set(null);
          this.prestataires.update((items) => items.filter((item) => item.id !== prestataire.id));
          this.feedback.set({ kind: 'success', text: 'Prestataire supprime.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer le prestataire.');
        }
      });
  }

  togglePrestataireStatus(prestataire: Prestataire): void {
    if (this.mutationInProgress()) {
      return;
    }

    this.mutationInProgress.set(prestataire.id);
    this.prestataireService
      .update(prestataire.id, { desactive: !prestataire.desactive })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.mutationInProgress.set(null);
          this.applyUpdatedPrestataire(updated);
          this.feedback.set({
            kind: 'success',
            text: updated.desactive ? 'Prestataire desactive.' : 'Prestataire active.'
          });
        },
        error: (error) => {
          this.mutationInProgress.set(null);
          this.handleHttpError(error, 'Impossible de mettre a jour le statut.');
        }
      });
  }

  openMaps(prestataire: Prestataire): void {
    if (!prestataire.url_mpas) {
      return;
    }
    window.open(prestataire.url_mpas, '_blank', 'noopener,noreferrer');
  }

  trackByPrestataireId(_index: number, prestataire: Prestataire): number {
    return prestataire.id;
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

  private loadPrestataires(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.prestataireService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (prestataires) => {
          this.listLoading.set(false);
          this.setPrestataires(prestataires);
          this.resetPagination();
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les prestataires.', true);
        }
      });
  }

  private loadDepartments(): void {
    this.departmentsLoading.set(true);

    this.departmentService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (departments) => {
          this.departmentsLoading.set(false);
          this.departments.set(
            [...departments].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
          );
        },
        error: (error) => {
          this.departmentsLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les departements.', true);
        }
      });
  }

  private loadClassifications(): void {
    this.classificationsLoading.set(true);

    this.classificationService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (classifications) => {
          this.classificationsLoading.set(false);
          this.classifications.set(
            [...classifications].sort((a, b) =>
              a.classif.localeCompare(b.classif, 'fr', { sensitivity: 'base' })
            )
          );
        },
        error: (error) => {
          this.classificationsLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les classifications.', true);
        }
      });
  }

  private setPrestataires(prestataires: Prestataire[]): void {
    this.prestataires.set(
      [...prestataires].sort((a, b) =>
        a.denomination.localeCompare(b.denomination, 'fr', { sensitivity: 'base' })
      )
    );
  }

  private insertPrestataire(prestataire: Prestataire): void {
    this.prestataires.update((items) =>
      [...items, prestataire].sort((a, b) =>
        a.denomination.localeCompare(b.denomination, 'fr', { sensitivity: 'base' })
      )
    );
  }

  private applyUpdatedPrestataire(updated: Prestataire): void {
    this.prestataires.update((items) =>
      items
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) =>
          a.denomination.localeCompare(b.denomination, 'fr', { sensitivity: 'base' })
        )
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
