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

import { Department } from '../../core/models/department';
import { User } from '../../core/models/user';
import { AuthService } from '../../core/services/auth.service';
import { DepartmentService } from '../../core/services/department.service';
import {
  CreateUserPayload,
  UpdateUserPayload,
  UserService
} from '../../core/services/user.service';

type StatusFilter = 'all' | 'active' | 'inactive';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

@Component({
  selector: 'app-users',
  templateUrl: './users.component.html',
  styleUrl: './users.component.css',
  standalone: false
})
export class UsersComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userService = inject(UserService);
  private readonly departmentService = inject(DepartmentService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly rolesOptions = [
    { slug: 'super-admin', label: 'Super administrateur' },
    { slug: 'admin-mutuelle', label: 'Admin mutuelle' },
    { slug: 'gestionnaire-prestataire', label: 'Gestionnaire prestataire' },
    { slug: 'gestionnaire-cotisations', label: 'Gestionnaire cotisations' },
    { slug: 'gestionnaire-prestations', label: 'Gestionnaire prestations' },
    { slug: 'auditeur-interne', label: 'Auditeur interne' }
  ];

  protected readonly users = signal<User[]>([]);
  protected readonly departments = signal<Department[]>([]);
  protected readonly listLoading = signal(true);
  protected readonly departmentsLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly formSubmitting = signal(false);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly statusFilter = signal<StatusFilter>('all');
  protected readonly searchTerm = signal('');
  protected readonly selectedUser = signal<User | null>(null);
  protected readonly formVisible = signal(false);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly filteredUsers = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const status = this.statusFilter();
    return this.users().filter((user) => {
      const matchesTerm =
        !term ||
        [user.display_name, user.email, user.first_name, user.last_name]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(term));

      if (!matchesTerm) {
        return false;
      }

      if (status === 'active') {
        return !user.desactive;
      }

      if (status === 'inactive') {
        return user.desactive;
      }

      return true;
    });
  });

  protected readonly isEditMode = computed(() => !!this.selectedUser());
  protected readonly formTitle = computed(() =>
    this.isEditMode() ? 'Modifier un utilisateur' : 'Créer un utilisateur'
  );

  protected readonly form = this.fb.group({
    first_name: this.fb.nonNullable.control('', Validators.required),
    last_name: this.fb.nonNullable.control('', Validators.required),
    email: this.fb.nonNullable.control('', [Validators.required, Validators.email]),
    department_id: this.fb.control<number | null>(null, Validators.required),
    desactive: this.fb.nonNullable.control(false),
    password: this.fb.control<string | null>(null),
    roles: this.fb.nonNullable.control<string[]>([], Validators.required)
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
    this.loadUsers();
  }

  protected onStatusFilterChange(rawValue: string): void {
    const allowed: StatusFilter[] = ['all', 'active', 'inactive'];
    const value = allowed.includes(rawValue as StatusFilter)
      ? (rawValue as StatusFilter)
      : 'all';
    this.statusFilter.set(value);
  }

  protected onClearFilters(): void {
    this.searchControl.setValue('');
    this.statusFilter.set('all');
  }

  protected openCreateForm(): void {
    this.selectedUser.set(null);
    this.form.reset({
      first_name: '',
      last_name: '',
      email: '',
      department_id: null,
      desactive: false,
      password: null,
      roles: []
    });
    this.setPasswordValidators(false);
    this.formVisible.set(true);
    this.feedback.set(null);
    this.apiErrors.set({});
  }

  protected openEditForm(user: User): void {
    this.selectedUser.set(user);
    this.form.reset({
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      department_id: user.department?.id ?? null,
      desactive: user.desactive,
      password: null,
      roles: user.roles?.map((role) => role.slug) ?? []
    });
    this.setPasswordValidators(true);
    this.formVisible.set(true);
    this.feedback.set(null);
    this.apiErrors.set({});
  }

  protected closeForm(): void {
    if (this.formSubmitting()) {
      return;
    }
    this.formVisible.set(false);
    this.form.reset();
    this.selectedUser.set(null);
    this.apiErrors.set({});
  }

  protected isRoleSelected(role: string): boolean {
    return this.form.controls.roles.value.includes(role);
  }

  protected toggleRole(role: string): void {
    const current = new Set(this.form.controls.roles.value);
    if (current.has(role)) {
      current.delete(role);
    } else {
      current.add(role);
    }
    this.form.controls.roles.setValue(Array.from(current));
    this.form.controls.roles.markAsDirty();
  }

  protected submit(): void {
    this.feedback.set(null);
    this.apiErrors.set({});

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.formSubmitting.set(true);

    const values = this.form.getRawValue();
    const basePayload: Partial<CreateUserPayload & UpdateUserPayload> = {
      first_name: values.first_name?.trim(),
      last_name: values.last_name?.trim(),
      email: values.email?.trim(),
      department_id: values.department_id ?? undefined,
      desactive: values.desactive ?? false,
      roles: values.roles ?? []
    };

    if (!this.isEditMode()) {
      const password = values.password?.trim() ?? '';
      if (!password) {
        this.apiErrors.set({ password: ['Le mot de passe est requis.'] });
        this.formSubmitting.set(false);
        return;
      }

      const payload: CreateUserPayload = {
        ...(basePayload as Omit<CreateUserPayload, 'password'>),
        password
      };

      this.userService
        .create(payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (user) => {
            this.users.set([user, ...this.users()]);
            this.formSubmitting.set(false);
            this.feedback.set({ kind: 'success', text: 'Utilisateur créé avec succès.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de créer l’utilisateur.')
        });

      return;
    }

    const currentUser = this.selectedUser();
    if (!currentUser) {
      this.formSubmitting.set(false);
      return;
    }

    const payload: UpdateUserPayload = {
      ...(basePayload as UpdateUserPayload),
      password: values.password?.trim() ? values.password?.trim() : null
    };

    this.userService
      .update(currentUser.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updatedUser) => {
          this.users.set(
            this.users().map((user) => (user.id === updatedUser.id ? updatedUser : user))
          );
          this.formSubmitting.set(false);
          this.feedback.set({ kind: 'success', text: 'Utilisateur mis à jour.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de mettre à jour l’utilisateur.')
      });
  }

  protected toggleUserStatus(user: User): void {
    this.deleteInProgress.set(user.id);
    const payload: UpdateUserPayload = { desactive: !user.desactive };

    this.userService
      .update(user.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updatedUser) => {
          this.users.set(
            this.users().map((item) => (item.id === updatedUser.id ? updatedUser : item))
          );
          this.deleteInProgress.set(null);
          this.feedback.set({
            kind: 'success',
            text: updatedUser.desactive
              ? 'Compte utilisateur désactivé.'
              : 'Compte utilisateur activé.'
          });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de changer le statut de l’utilisateur.');
        }
      });
  }

  protected deleteUser(user: User): void {
    const confirmed = window.confirm(
      `Confirmer la suppression de ${user.display_name || user.email} ?`
    );

    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(user.id);

    this.userService
      .delete(user.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.users.set(this.users().filter((item) => item.id !== user.id));
          this.deleteInProgress.set(null);
          this.feedback.set({ kind: 'success', text: 'Utilisateur supprimé.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer l’utilisateur.');
        }
      });
  }

  protected trackByUserId(_index: number, user: User): number {
    return user.id;
  }

  private observeSearchChanges(): void {
    this.searchControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.searchTerm.set(value));
  }

  private loadUsers(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.userService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (users) => {
          this.users.set(users);
          this.listLoading.set(false);
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les utilisateurs.', true);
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
          this.departments.set(departments);
          this.departmentsLoading.set(false);
        },
        error: (error) => {
          this.departmentsLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les départements.', true);
        }
      });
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
          text: "Votre compte est désactivé. Veuillez contacter l'administrateur."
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

  private handleHttpError(
    error: unknown,
    fallbackMessage: string,
    silent = false
  ): void {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.redirectToLogin();
        return;
      }

      if (error.status === 423) {
        if (!silent) {
          this.feedback.set({
            kind: 'error',
            text: "Votre compte est désactivé. Veuillez contacter l'administrateur."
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

  private setPasswordValidators(isEditMode: boolean): void {
    const control = this.form.controls.password;
    if (isEditMode) {
      control.clearValidators();
    } else {
      control.setValidators([Validators.required, Validators.minLength(8)]);
    }
    control.updateValueAndValidity();
  }
}
