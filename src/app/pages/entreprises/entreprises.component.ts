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

import { Enterprise } from '../../core/models/enterprise';
import { Department } from '../../core/models/department';
import {
  CreateEnterprisePayload,
  EnterpriseService,
  UpdateEnterprisePayload
} from '../../core/services/enterprise.service';
import { DepartmentService } from '../../core/services/department.service';
import { AuthService } from '../../core/services/auth.service';

type StatusFilter = 'all' | 'active' | 'inactive';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

@Component({
  selector: 'app-entreprises',
  templateUrl: './entreprises.component.html',
  styleUrl: './entreprises.component.css',
  standalone: false
})
export class EntreprisesComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly enterpriseService = inject(EnterpriseService);
  private readonly departmentService = inject(DepartmentService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly enterprises = signal<Enterprise[]>([]);
  protected readonly departments = signal<Department[]>([]);
  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly departmentsLoading = signal(true);
  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly mutationInProgress = signal<number | null>(null);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly selectedEnterprise = signal<Enterprise | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});
  protected readonly searchTerm = signal('');
  protected readonly statusFilter = signal<StatusFilter>('all');

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly pageSizeOptions = [5, 10, 20, 50];
  protected readonly pageSize = signal<number>(10);
  protected readonly currentPage = signal<number>(1);

  protected readonly filteredEnterprises = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();
    const items = this.enterprises();

    return items.filter((enterprise) => {
      if (status === 'active' && enterprise.desactive) {
        return false;
      }

      if (status === 'inactive' && !enterprise.desactive) {
        return false;
      }

      if (!term) {
        return true;
      }

      const fields = [
        enterprise.raison_sociale,
        enterprise.adresse,
        enterprise.telephone,
        enterprise.email || '',
        enterprise.ninea,
        enterprise.department?.name || ''
      ];

      return fields.some((value) => value?.toLowerCase().includes(term));
    });
  });

  protected readonly totalItems = computed(() => this.filteredEnterprises().length);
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
  protected readonly paginatedEnterprises = computed(() => {
    const items = this.filteredEnterprises();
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

  protected readonly isEditMode = computed(() => !!this.selectedEnterprise());
  protected readonly formTitle = computed(() =>
    this.isEditMode() ? 'Modifier une entreprise' : 'Creer une entreprise'
  );

  protected readonly form = this.fb.group({
    raison_sociale: this.fb.nonNullable.control('', [
      Validators.required,
      Validators.maxLength(255)
    ]),
    department_id: this.fb.control<number | null>(null, Validators.required),
    adresse: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    telephone: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(50)]),
    email: this.fb.control<string | null>(null, [Validators.email, Validators.maxLength(255)]),
    ninea: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(50)]),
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
    this.loadEnterprises();
  }

  openCreateForm(): void {
    this.selectedEnterprise.set(null);
    this.form.reset({
      raison_sociale: '',
      department_id: null,
      adresse: '',
      telephone: '',
      email: null,
      ninea: '',
      desactive: false
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  openEditForm(enterprise: Enterprise): void {
    this.selectedEnterprise.set(enterprise);
    this.form.reset({
      raison_sociale: enterprise.raison_sociale ?? '',
      department_id: enterprise.department_id ?? null,
      adresse: enterprise.adresse ?? '',
      telephone: enterprise.telephone ?? '',
      email: enterprise.email ?? null,
      ninea: enterprise.ninea ?? '',
      desactive: enterprise.desactive ?? false
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formSubmitting.set(false);
    this.selectedEnterprise.set(null);
    this.apiErrors.set({});
    this.form.reset({
      raison_sociale: '',
      department_id: null,
      adresse: '',
      telephone: '',
      email: null,
      ninea: '',
      desactive: false
    });
  }

  onStatusFilterChange(rawValue: string): void {
    const allowed: StatusFilter[] = ['all', 'active', 'inactive'];
    this.statusFilter.set(allowed.includes(rawValue as StatusFilter) ? (rawValue as StatusFilter) : 'all');
    this.resetPagination();
  }

  onClearFilters(): void {
    this.statusFilter.set('all');
    this.searchControl.setValue('');
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const trim = (value: string | null | undefined) => value?.trim() ?? '';

    const payloadBase: Partial<CreateEnterprisePayload & UpdateEnterprisePayload> = {
      raison_sociale: trim(values.raison_sociale),
      department_id: values.department_id ?? undefined,
      adresse: trim(values.adresse),
      telephone: trim(values.telephone),
      email: values.email ? values.email.trim() : null,
      ninea: trim(values.ninea),
      desactive: values.desactive ?? false
    };

    if (!payloadBase.raison_sociale || !payloadBase.adresse || !payloadBase.telephone || !payloadBase.ninea) {
      if (!payloadBase.raison_sociale) {
        this.form.controls.raison_sociale.setErrors({ required: true });
      }
      if (!payloadBase.adresse) {
        this.form.controls.adresse.setErrors({ required: true });
      }
      if (!payloadBase.telephone) {
        this.form.controls.telephone.setErrors({ required: true });
      }
      if (!payloadBase.ninea) {
        this.form.controls.ninea.setErrors({ required: true });
      }
      return;
    }

    this.formSubmitting.set(true);
    this.apiErrors.set({});

    const selected = this.selectedEnterprise();

    if (selected) {
      this.enterpriseService
        .update(selected.id, payloadBase)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.formSubmitting.set(false);
            this.applyUpdatedEnterprise(updated);
            this.feedback.set({ kind: 'success', text: 'Entreprise mise a jour.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de mettre a jour l\'entreprise.')
        });
      return;
    }

    const createPayload: CreateEnterprisePayload = {
      department_id: payloadBase.department_id as number,
      raison_sociale: payloadBase.raison_sociale,
      adresse: payloadBase.adresse,
      telephone: payloadBase.telephone,
      email: payloadBase.email,
      ninea: payloadBase.ninea,
      desactive: payloadBase.desactive
    };

    this.enterpriseService
      .create(createPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.formSubmitting.set(false);
          this.insertEnterprise(created);
          this.feedback.set({ kind: 'success', text: 'Entreprise creee.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de creer l\'entreprise.')
      });
  }

  deleteEnterprise(enterprise: Enterprise): void {
    if (this.deleteInProgress()) {
      return;
    }

    const confirmed = window.confirm(
      `Supprimer l'entreprise "${enterprise.raison_sociale}" ? Cette action est definitive.`
    );

    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(enterprise.id);
    this.enterpriseService
      .delete(enterprise.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteInProgress.set(null);
          this.enterprises.update((items) => items.filter((item) => item.id !== enterprise.id));
          this.feedback.set({ kind: 'success', text: 'Entreprise supprimee.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer l\'entreprise.');
        }
      });
  }

  toggleEnterpriseStatus(enterprise: Enterprise): void {
    if (this.mutationInProgress()) {
      return;
    }

    this.mutationInProgress.set(enterprise.id);
    this.enterpriseService
      .update(enterprise.id, { desactive: !enterprise.desactive })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.mutationInProgress.set(null);
          this.applyUpdatedEnterprise(updated);
          this.feedback.set({
            kind: 'success',
            text: updated.desactive ? 'Entreprise desactivee.' : 'Entreprise reactivee.'
          });
        },
        error: (error) => {
          this.mutationInProgress.set(null);
          this.handleHttpError(error, 'Impossible de mettre a jour le statut.');
        }
      });
  }

  trackByEnterpriseId(_index: number, enterprise: Enterprise): number {
    return enterprise.id;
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

  private loadEnterprises(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.enterpriseService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (enterprises) => {
          this.listLoading.set(false);
          this.setEnterprises(enterprises);
          this.resetPagination();
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les entreprises.', true);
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

  private setEnterprises(enterprises: Enterprise[]): void {
    this.enterprises.set(
      [...enterprises].sort((a, b) =>
        a.raison_sociale.localeCompare(b.raison_sociale, 'fr', { sensitivity: 'base' })
      )
    );
  }

  private insertEnterprise(enterprise: Enterprise): void {
    this.enterprises.update((items) =>
      [...items, enterprise].sort((a, b) =>
        a.raison_sociale.localeCompare(b.raison_sociale, 'fr', { sensitivity: 'base' })
      )
    );
  }

  private applyUpdatedEnterprise(updated: Enterprise): void {
    this.enterprises.update((items) =>
      items
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) =>
          a.raison_sociale.localeCompare(b.raison_sociale, 'fr', { sensitivity: 'base' })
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
