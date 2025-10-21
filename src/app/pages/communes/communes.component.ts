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

import { Commune } from '../../core/models/commune';
import { Department } from '../../core/models/department';
import {
  CommuneService,
  CreateCommunePayload,
  UpdateCommunePayload
} from '../../core/services/commune.service';
import { DepartmentService } from '../../core/services/department.service';
import { AuthService } from '../../core/services/auth.service';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

@Component({
  selector: 'app-communes',
  templateUrl: './communes.component.html',
  styleUrl: './communes.component.css',
  standalone: false
})
export class CommunesComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly communeService = inject(CommuneService);
  private readonly departmentService = inject(DepartmentService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly communes = signal<Commune[]>([]);
  protected readonly departments = signal<Department[]>([]);
  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly departmentsLoading = signal(true);
  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly selectedCommune = signal<Commune | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});
  protected readonly searchTerm = signal('');

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly pageSizeOptions = [5, 10, 20, 50];
  protected readonly pageSize = signal<number>(10);
  protected readonly currentPage = signal<number>(1);

  protected readonly filteredCommunes = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const items = this.communes();
    if (!term) {
      return [...items];
    }

    return items.filter((commune) => {
      const departmentName = commune.department?.name?.toLowerCase() ?? '';
      const regionName = commune.department?.region?.name?.toLowerCase() ?? '';
      const name = commune.name.toLowerCase();
      return (
        name.includes(term) || departmentName.includes(term) || regionName.includes(term)
      );
    });
  });

  protected readonly totalItems = computed(() => this.filteredCommunes().length);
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
  protected readonly paginatedCommunes = computed(() => {
    const items = this.filteredCommunes();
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

  protected readonly isEditMode = computed(() => !!this.selectedCommune());
  protected readonly formTitle = computed(() =>
    this.isEditMode() ? 'Modifier une commune' : 'Creer une commune'
  );

  protected readonly form = this.fb.group({
    name: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    department_id: this.fb.control<number | null>(null, Validators.required)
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
    this.loadCommunes();
  }

  openCreateForm(): void {
    this.selectedCommune.set(null);
    this.form.reset({
      name: '',
      department_id: null
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  openEditForm(commune: Commune): void {
    this.selectedCommune.set(commune);
    this.form.reset({
      name: commune.name ?? '',
      department_id: commune.department_id ?? null
    });
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formSubmitting.set(false);
    this.selectedCommune.set(null);
    this.apiErrors.set({});
    this.form.reset({
      name: '',
      department_id: null
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const trimmedName = values.name.trim();

    if (!trimmedName) {
      this.form.controls.name.setErrors({ required: true });
      return;
    }

    this.formSubmitting.set(true);
    this.apiErrors.set({});

    const payloadBase: Partial<CreateCommunePayload & UpdateCommunePayload> = {
      name: trimmedName,
      department_id: values.department_id ?? undefined
    };

    const selected = this.selectedCommune();

    if (selected) {
      this.communeService
        .update(selected.id, payloadBase)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.formSubmitting.set(false);
            this.applyUpdatedCommune(updated);
            this.feedback.set({ kind: 'success', text: 'Commune mise a jour.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de mettre a jour la commune.')
        });
      return;
    }

    const createPayload: CreateCommunePayload = {
      name: payloadBase.name ?? '',
      department_id: payloadBase.department_id as number
    };

    this.communeService
      .create(createPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.formSubmitting.set(false);
          this.insertCommune(created);
          this.feedback.set({ kind: 'success', text: 'Commune creee.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de creer la commune.')
      });
  }

  deleteCommune(commune: Commune): void {
    if (this.deleteInProgress()) {
      return;
    }

    const confirmed = window.confirm(
      `Supprimer la commune "${commune.name}" ? Cette action est definitive.`
    );
    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(commune.id);
    this.communeService
      .delete(commune.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteInProgress.set(null);
          this.communes.update((items) => items.filter((item) => item.id !== commune.id));
          this.feedback.set({ kind: 'success', text: 'Commune supprimee.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer la commune.');
        }
      });
  }

  trackByCommuneId(_index: number, commune: Commune): number {
    return commune.id;
  }

  clearSearch(): void {
    this.searchControl.setValue('');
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

  goToPage(page: number): void {
    const total = this.totalPages();
    const next = Math.min(Math.max(page, 1), total);
    this.currentPage.set(next);
  }

  private observeSearchChanges(): void {
    this.searchControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        this.searchTerm.set(value);
        this.resetPagination();
      });
  }

  private loadCommunes(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.communeService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (communes) => {
          this.listLoading.set(false);
          this.setCommunes(communes);
          this.resetPagination();
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les communes.', true);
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
          this.handleHttpError(error, 'Impossible de charger les departements.');
        }
      });
  }

  private setCommunes(communes: Commune[]): void {
    this.communes.set(
      [...communes].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
    );
  }

  private insertCommune(commune: Commune): void {
    this.communes.update((items) =>
      [...items, commune].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
    );
  }

  private applyUpdatedCommune(updated: Commune): void {
    this.communes.update((items) =>
      items
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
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
