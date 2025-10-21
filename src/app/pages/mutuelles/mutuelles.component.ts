import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';

import { Commune } from '../../core/models/commune';
import { Mutuelle } from '../../core/models/mutuelle';
import { AuthService } from '../../core/services/auth.service';
import { CommuneService } from '../../core/services/commune.service';
import {
  CreateMutuellePayload,
  MutuelleService,
  UpdateMutuellePayload
} from '../../core/services/mutuelle.service';
import { environment } from '../../../environments/environment';

type StatusFilter = 'all' | 'active' | 'inactive';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

@Component({
  selector: 'app-mutuelles',
  templateUrl: './mutuelles.component.html',
  styleUrl: './mutuelles.component.css',
  standalone: false
})
export class MutuellesComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly mutuelleService = inject(MutuelleService);
  private readonly communeService = inject(CommuneService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  private readonly apiRoot = environment.apiBaseUrl.replace(/\/api\/?$/, '');
  private readonly filesBaseUrl = (() => {
    const configured = (environment.filesBaseUrl || '').trim();
    if (configured) {
      return configured.replace(/\/$/, '');
    }
    const base = this.apiRoot.replace(/\/public$/, '').replace(/\/$/, '');
    return `${base}/storage/app/public`;
  })();

  protected readonly mutuelles = signal<Mutuelle[]>([]);
  protected readonly communes = signal<Commune[]>([]);
  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly statusFilter = signal<StatusFilter>('all');
  protected readonly searchTerm = signal('');
  protected readonly selectedMutuelle = signal<Mutuelle | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});
  protected readonly mutationInProgress = signal<number | null>(null);
  protected readonly logoPreview = signal<string | null>(null);
  private logoFile: File | null = null;

  protected readonly searchControl = this.fb.nonNullable.control('');

  protected readonly filteredMutuelles = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const status = this.statusFilter();

    return this.mutuelles().filter((mutuelle) => {
      const matchesTerm =
        !term ||
        [mutuelle.denomination, mutuelle.sigle, mutuelle.email, mutuelle.numero_agrement]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(term));

      if (!matchesTerm) {
        return false;
      }

      if (status === 'active') {
        return !mutuelle.desactive;
      }

      if (status === 'inactive') {
        return mutuelle.desactive;
      }

      return true;
    });
  });

  protected readonly isEditMode = computed(() => !!this.selectedMutuelle());
  protected readonly formTitle = computed(() =>
    this.isEditMode() ? 'Modifier une mutuelle' : 'Creer une mutuelle'
  );

  protected readonly form = this.fb.group({
    commune_id: this.fb.control<number | null>(null, Validators.required),
    denomination: this.fb.nonNullable.control('', Validators.required),
    sigle: this.fb.nonNullable.control('', Validators.required),
    adresse: this.fb.control<string | null>(null),
    telephone: this.fb.control<string | null>(null),
    email: this.fb.control<string | null>(null, Validators.email),
    numero_agrement: this.fb.control<string | null>(null),
    desactive: this.fb.nonNullable.control(false),
    logo_path: this.fb.control<string | null>(null)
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
    this.loadCommunes();
    this.loadMutuelles();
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
    this.form.reset({
      commune_id: null,
      denomination: '',
      sigle: '',
      adresse: null,
      telephone: null,
      email: null,
      numero_agrement: null,
      desactive: false,
      logo_path: null
    });
    this.selectedMutuelle.set(null);
    this.formVisible.set(true);
    this.feedback.set(null);
    this.apiErrors.set({});
    this.resetLogoSelection();
  }

  protected openEditForm(mutuelle: Mutuelle): void {
    this.selectedMutuelle.set(mutuelle);
    this.form.reset({
      commune_id: mutuelle.commune_id ?? null,
      denomination: mutuelle.denomination ?? '',
      sigle: mutuelle.sigle ?? '',
      adresse: mutuelle.adresse ?? null,
      telephone: mutuelle.telephone ?? null,
      email: mutuelle.email ?? null,
      numero_agrement: mutuelle.numero_agrement ?? null,
      desactive: mutuelle.desactive ?? false,
      logo_path: mutuelle.logo_path ?? null
    });
    this.formVisible.set(true);
    this.feedback.set(null);
    this.apiErrors.set({});
    this.resetLogoSelection();
  }

  protected closeForm(): void {
    if (this.formSubmitting()) {
      return;
    }
    this.formVisible.set(false);
    this.selectedMutuelle.set(null);
    this.form.reset();
    this.apiErrors.set({});
    this.resetLogoSelection();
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
    const logoPathValue = values.logo_path?.trim() || undefined;

    const hasLogoPathInput = values.logo_path !== null && values.logo_path !== undefined;
    const rawLogoPath = values.logo_path?.trim() ?? '';
    const normalizedLogoPath = rawLogoPath ? rawLogoPath : undefined;

    const payloadBase: Partial<CreateMutuellePayload & UpdateMutuellePayload> = {
      commune_id: values.commune_id ?? undefined,
      denomination: values.denomination?.trim() ?? '',
      sigle: values.sigle?.trim() ?? '',
      adresse: values.adresse?.trim() || undefined,
      telephone: values.telephone?.trim() || undefined,
      email: values.email?.trim() || undefined,
      numero_agrement: values.numero_agrement?.trim() || undefined,
      desactive: values.desactive ?? false,
      logo_path: this.logoFile ? undefined : normalizedLogoPath
    };

    if (!this.isEditMode()) {
      const payload: CreateMutuellePayload = {
        ...(payloadBase as CreateMutuellePayload)
      };

      this.mutuelleService
        .create(payload, this.logoFile)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (mutuelle) => {
            this.mutuelles.set([mutuelle, ...this.mutuelles()]);
            this.formSubmitting.set(false);
            this.feedback.set({ kind: 'success', text: 'Mutuelle creee avec succes.' });
            this.closeForm();
          },
          error: (error) => this.handleFormError(error, 'Impossible de creer la mutuelle.')
        });

      return;
    }

    const current = this.selectedMutuelle();
    if (!current) {
      this.formSubmitting.set(false);
      return;
    }

    const payload: UpdateMutuellePayload = {
      ...(payloadBase as UpdateMutuellePayload)
    };

    if (this.logoFile) {
      delete payload.logo_path;
    } else if (hasLogoPathInput && !rawLogoPath) {
      payload.logo_path = '';
    } else if (!this.logoFile && normalizedLogoPath !== undefined) {
      payload.logo_path = normalizedLogoPath;
    }

    this.mutuelleService
      .update(current.id, payload, this.logoFile)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.mutuelles.set(
            this.mutuelles().map((item) => (item.id === updated.id ? updated : item))
          );
          this.formSubmitting.set(false);
          this.feedback.set({ kind: 'success', text: 'Mutuelle mise a jour.' });
          this.closeForm();
        },
        error: (error) => this.handleFormError(error, 'Impossible de mettre a jour la mutuelle.')
      });
  }

  protected onLogoSelected(event: Event): void {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0] ?? null;

    if (this.logoPreview()) {
      URL.revokeObjectURL(this.logoPreview()!);
    }

    if (file) {
      this.logoFile = file;
      this.logoPreview.set(URL.createObjectURL(file));
    } else {
      this.logoFile = null;
      this.logoPreview.set(null);
    }
  }

  protected toggleMutuelleStatus(mutuelle: Mutuelle): void {
    this.mutationInProgress.set(mutuelle.id);

    this.mutuelleService
      .update(mutuelle.id, { desactive: !mutuelle.desactive })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.mutuelles.set(
            this.mutuelles().map((item) => (item.id === updated.id ? updated : item))
          );
          this.mutationInProgress.set(null);
          this.feedback.set({
            kind: 'success',
            text: updated.desactive ? 'Mutuelle desactivee.' : 'Mutuelle reactivee.'
          });
        },
        error: (error) => {
          this.mutationInProgress.set(null);
          this.handleHttpError(error, 'Impossible de mettre a jour le statut.');
        }
      });
  }

  protected deleteMutuelle(mutuelle: Mutuelle): void {
    const confirmed = window.confirm(
      `Confirmer la suppression de ${mutuelle.denomination || mutuelle.sigle}?`
    );

    if (!confirmed) {
      return;
    }

    this.mutationInProgress.set(mutuelle.id);

    this.mutuelleService
      .delete(mutuelle.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.mutuelles.set(this.mutuelles().filter((item) => item.id !== mutuelle.id));
          this.mutationInProgress.set(null);
          this.feedback.set({ kind: 'success', text: 'Mutuelle supprimee.' });
        },
        error: (error) => {
          this.mutationInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer la mutuelle.');
        }
      });
  }

  protected resolveLogoUrl(path: string | null | undefined): string | null {
    if (!path) {
      return null;
    }

    let normalized = path.trim();
    if (!normalized) {
      return null;
    }

    normalized = normalized.replace(/\\/g, '/');

    if (/^data:/i.test(normalized) || /^https?:\/\//i.test(normalized)) {
      return normalized;
    }

    normalized = normalized.replace(/^\.\/+/, '');
    normalized = normalized.replace(/^\/+/, '');
    normalized = normalized.replace(/^public\//i, '');
    normalized = normalized.replace(/^storage\/(?:app\/)?public\//i, '');
    normalized = normalized.replace(/^app\/public\//i, '');
    normalized = normalized.replace(/^storage\//i, '');

    const base = this.filesBaseUrl.replace(/\/$/, '');
    if (!normalized) {
      return base;
    }

    return `${base}/${normalized}`.replace(/([^:]\/)\/+/g, '$1');
  }

  protected trackByMutuelleId(_index: number, mutuelle: Mutuelle): number {
    return mutuelle.id;
  }

  private resetLogoSelection(): void {
    if (this.logoPreview()) {
      URL.revokeObjectURL(this.logoPreview()!);
    }
    this.logoPreview.set(null);
    this.logoFile = null;
  }

  private observeSearchChanges(): void {
    this.searchControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.searchTerm.set(value.trim()));
  }

  private loadMutuelles(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.mutuelleService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (mutuelles) => {
          this.mutuelles.set(mutuelles);
          this.listLoading.set(false);
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les mutuelles.', true);
        }
      });
  }

  private loadCommunes(): void {
    this.communeService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (communes) => this.communes.set(communes),
        error: (error) => this.handleHttpError(error, 'Impossible de charger les communes.', true)
      });
  }

  private handleFormError(error: unknown, fallbackMessage: string): void {
    this.formSubmitting.set(false);

    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.redirectToLogin();
        return;
      }

      if (error.status === 404) {
        this.feedback.set({
          kind: 'error',
          text: "L'API mutuelles est indisponible (404). Verifiez l'URL ou activez la route cote back-end."
        });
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

      if (error.status === 404) {
        const message =
          "L'API mutuelles est indisponible (404). Verifiez l'URL ou activez la route cote back-end.";

        if (silent) {
          this.listError.set(message);
        } else {
          this.feedback.set({ kind: 'error', text: message });
        }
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
