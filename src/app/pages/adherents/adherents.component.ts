import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs/operators';

import { Adherent } from '../../core/models/adherent';
import { Mutuelle } from '../../core/models/mutuelle';
import { Enterprise } from '../../core/models/enterprise';
import { Commune } from '../../core/models/commune';
import {
  AdherentService,
  CreateAdherentPayload,
  UpdateAdherentPayload
} from '../../core/services/adherent.service';
import { MutuelleService } from '../../core/services/mutuelle.service';
import { EnterpriseService } from '../../core/services/enterprise.service';
import { CommuneService } from '../../core/services/commune.service';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';

type StatusFilter = 'all' | 'actif' | 'suspendu' | 'radie';

interface FormFeedback {
  kind: 'success' | 'error';
  text: string;
}

const ADHERENT_STATUS_OPTIONS: Array<{ value: 'actif' | 'suspendu' | 'radie'; label: string }> = [
  { value: 'actif', label: 'Actif' },
  { value: 'suspendu', label: 'Suspendu' },
  { value: 'radie', label: 'Radie' }
];

const SEXE_OPTIONS = [
  { value: 'M', label: 'Masculin' },
  { value: 'F', label: 'Feminin' }
];

const MAX_PHOTO_SIZE_BYTES = 255 * 1024;

@Component({
  selector: 'app-adherents',
  templateUrl: './adherents.component.html',
  standalone: false
})
export class AdherentsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly adherentService = inject(AdherentService);
  private readonly mutuelleService = inject(MutuelleService);
  private readonly enterpriseService = inject(EnterpriseService);
  private readonly communeService = inject(CommuneService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private remainingReferentials = 3;

  protected readonly adherents = signal<Adherent[]>([]);
  protected readonly mutuelles = signal<Mutuelle[]>([]);
  protected readonly entreprises = signal<Enterprise[]>([]);
  protected readonly communes = signal<Commune[]>([]);

  protected readonly listLoading = signal(true);
  protected readonly listError = signal<string | null>(null);
  protected readonly referentialsLoading = signal(true);
  protected readonly referentialError = signal<string | null>(null);

  protected readonly formVisible = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly deleteInProgress = signal<number | null>(null);
  protected readonly selectedAdherent = signal<Adherent | null>(null);
  protected readonly feedback = signal<FormFeedback | null>(null);
  protected readonly apiErrors = signal<Record<string, string[]>>({});
  protected readonly photoPreview = signal<string | null>(null);
  private photoFile: File | null = null;
  private existingPhotoPath: string | null = null;
  private generatedPhotoPath: string | null = null;
  private currentPhotoObjectUrl: string | null = null;
  private readonly filesBaseUrl = environment.filesBaseUrl?.replace(/\/$/, '') ?? '';

  @ViewChild('photoFileInput') private photoFileInput?: ElementRef<HTMLInputElement>;

  protected readonly searchTerm = signal('');
  protected readonly mutuelleFilter = signal<number | 'all'>('all');
  protected readonly entrepriseFilter = signal<number | 'all'>('all');
  protected readonly statutFilter = signal<StatusFilter>('all');

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly pageSizeOptions = [10, 20, 50, 100];
  protected readonly pageSize = signal<number>(20);
  protected readonly currentPage = signal<number>(1);

  protected readonly filteredAdherents = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const mutuelle = this.mutuelleFilter();
    const entreprise = this.entrepriseFilter();
    const statut = this.statutFilter();

    return this.adherents().filter((adherent) => {
      if (mutuelle !== 'all' && adherent.mutuelle_id !== mutuelle) {
        return false;
      }

      if (entreprise !== 'all' && adherent.entreprise_id !== entreprise) {
        return false;
      }

      if (statut !== 'all') {
        if ((adherent.statut ?? 'actif') !== statut) {
          return false;
        }
      }

      if (!term) {
        return true;
      }

      const values = [
        adherent.matricule,
        adherent.nom,
        adherent.prenom,
        adherent.mutuelle?.denomination,
        adherent.entreprise?.raison_sociale
      ]
        .filter(Boolean)
        .map((value) => value!.toLowerCase());

      return values.some((value) => value.includes(term));
    });
  });

  protected readonly totalItems = computed(() => this.filteredAdherents().length);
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
  protected readonly paginatedAdherents = computed(() => {
    const items = this.filteredAdherents();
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

  protected readonly statutOptions = ADHERENT_STATUS_OPTIONS;
  protected readonly sexeOptions = SEXE_OPTIONS;

  protected readonly form = this.fb.group({
    matricule: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    prenom: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    nom: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    sexe: this.fb.control<string | null>(null, Validators.maxLength(10)),
    date_naissance: this.fb.control<string | null>(null),
    lieu_naissance: this.fb.control<string | null>(null, Validators.maxLength(255)),
    numero_cni: this.fb.control<string | null>(null, Validators.maxLength(255)),
    etat_civil: this.fb.control<string | null>(null, Validators.maxLength(20)),
    situation_matrimoniale: this.fb.control<string | null>(null, Validators.maxLength(30)),
    telephone: this.fb.control<string | null>(null, Validators.maxLength(30)),
    email: this.fb.control<string | null>(null, [Validators.email, Validators.maxLength(255)]),
    photo: this.fb.control<string | null>(null, Validators.maxLength(255)),
    mutuelle_id: this.fb.control<number | null>(null, Validators.required),
    entreprise_id: this.fb.control<number | null>(null, Validators.required),
    commune_id: this.fb.control<number | null>(null),
    date_adhesion: this.fb.control<string | null>(null),
    statut: this.fb.control<'actif' | 'suspendu' | 'radie' | null>(null, Validators.required)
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
    this.loadAdherents();
  }

  openCreateForm(): void {
    this.selectedAdherent.set(null);
    this.form.reset({
      matricule: '',
      prenom: '',
      nom: '',
      sexe: null,
      date_naissance: null,
      lieu_naissance: null,
      numero_cni: null,
      etat_civil: null,
      situation_matrimoniale: null,
      telephone: null,
      email: null,
      photo: null,
      mutuelle_id: null,
      entreprise_id: null,
      commune_id: null,
      date_adhesion: null,
      statut: 'actif'
    });
    this.revokeCurrentPhotoPreview();
    this.photoPreview.set(null);
    this.photoFile = null;
    this.existingPhotoPath = null;
    this.generatedPhotoPath = null;
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  openEditForm(adherent: Adherent): void {
    this.selectedAdherent.set(adherent);
    this.form.reset({
      matricule: adherent.matricule ?? '',
      prenom: adherent.prenom ?? '',
      nom: adherent.nom ?? '',
      sexe: adherent.sexe ?? null,
      date_naissance: adherent.date_naissance ?? null,
      lieu_naissance: adherent.lieu_naissance ?? null,
      numero_cni: adherent.numero_cni ?? null,
      etat_civil: adherent.etat_civil ?? null,
      situation_matrimoniale: adherent.situation_matrimoniale ?? null,
      telephone: adherent.telephone ?? null,
      email: adherent.email ?? null,
      photo: adherent.photo ?? null,
      mutuelle_id: adherent.mutuelle_id ?? null,
      entreprise_id: adherent.entreprise_id ?? null,
      commune_id: adherent.commune_id ?? null,
      date_adhesion: adherent.date_adhesion ?? null,
      statut: (adherent.statut as 'actif' | 'suspendu' | 'radie') ?? 'actif'
    });
    this.revokeCurrentPhotoPreview();
    this.photoPreview.set(this.resolvePhotoPreview(adherent.photo ?? null));
    this.photoFile = null;
    this.existingPhotoPath = adherent.photo ?? null;
    this.generatedPhotoPath = null;
    this.feedback.set(null);
    this.formVisible.set(true);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formSubmitting.set(false);
    this.selectedAdherent.set(null);
    this.apiErrors.set({});
    this.form.reset({
      matricule: '',
      prenom: '',
      nom: '',
      sexe: null,
      date_naissance: null,
      lieu_naissance: null,
      numero_cni: null,
      etat_civil: null,
      situation_matrimoniale: null,
      telephone: null,
      email: null,
      photo: null,
      mutuelle_id: null,
      entreprise_id: null,
      commune_id: null,
      date_adhesion: null,
      statut: null
    });
    this.revokeCurrentPhotoPreview();
    this.photoPreview.set(null);
    this.photoFile = null;
    this.existingPhotoPath = null;
    this.photoFileInput?.nativeElement && (this.photoFileInput.nativeElement.value = '');
  }

  onMutuelleFilterChange(rawValue: string): void {
    if (rawValue === 'all') {
      this.mutuelleFilter.set('all');
      this.resetPagination();
      return;
    }
    const nextValue = Number(rawValue);
    if (Number.isFinite(nextValue)) {
      this.mutuelleFilter.set(nextValue);
      this.resetPagination();
    }
  }

  onPhotoFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      const currentErrors = this.apiErrors();
      this.apiErrors.set({
        ...currentErrors,
        photo: ['La photo doit etre inferieure a 255 Ko.']
      });
      input.value = '';
      this.revokeCurrentPhotoPreview();
      this.photoPreview.set(this.resolvePhotoPreview(this.existingPhotoPath));
      this.photoFile = null;
      this.generatedPhotoPath = null;
      return;
    }

    this.clearPhotoError();
    this.revokeCurrentPhotoPreview();

    const previewUrl = URL.createObjectURL(file);
    this.currentPhotoObjectUrl = previewUrl;
    this.photoPreview.set(previewUrl);
    this.photoFile = file;
    this.existingPhotoPath = null;
    const sanitizedName = file.name.replace(/\s+/g, '-').toLowerCase();
    const timestamp = Date.now().toString();
    const basePath = `uploads/adherents/${timestamp}-`;
    const maxFileSegmentLength = Math.max(0, 255 - basePath.length);
    const constrainedName =
      sanitizedName.length > maxFileSegmentLength
        ? sanitizedName.slice(sanitizedName.length - maxFileSegmentLength)
        : sanitizedName;
    const generatedPath = `${basePath}${constrainedName}`;
    this.generatedPhotoPath = generatedPath;
    this.form.controls.photo.setValue(generatedPath);
  }

  clearPhotoSelection(): void {
    const fallback = this.existingPhotoPath ?? null;
    this.form.controls.photo.setValue(fallback ?? '');
    this.revokeCurrentPhotoPreview();
    this.photoPreview.set(this.resolvePhotoPreview(fallback));
    this.photoFile = null;
    this.existingPhotoPath = fallback;
    this.generatedPhotoPath = null;
    if (this.photoFileInput) {
      this.photoFileInput.nativeElement.value = '';
    }
  }

  onPhotoUrlBlur(): void {
    const value = this.form.controls.photo.value;
    const trimmed = value?.trim() ?? '';

    if (this.photoFile) {
      if (!trimmed) {
        return;
      }
      this.revokeCurrentPhotoPreview();
      this.photoPreview.set(this.resolvePhotoPreview(trimmed));
      this.existingPhotoPath = trimmed;
      this.photoFile = null;
      this.generatedPhotoPath = null;
      if (this.photoFileInput) {
        this.photoFileInput.nativeElement.value = '';
      }
      return;
    }

    const normalized = trimmed || null;
    this.photoPreview.set(this.resolvePhotoPreview(normalized));
    this.existingPhotoPath = normalized;
    this.generatedPhotoPath = null;
  }

  onEntrepriseFilterChange(rawValue: string): void {
    if (rawValue === 'all') {
      this.entrepriseFilter.set('all');
      this.resetPagination();
      return;
    }
    const nextValue = Number(rawValue);
    if (Number.isFinite(nextValue)) {
      this.entrepriseFilter.set(nextValue);
      this.resetPagination();
    }
  }

  onStatutFilterChange(rawValue: string): void {
    const allowed: StatusFilter[] = ['all', 'actif', 'suspendu', 'radie'];
    this.statutFilter.set(allowed.includes(rawValue as StatusFilter) ? (rawValue as StatusFilter) : 'all');
    this.resetPagination();
  }

  onClearFilters(): void {
    this.mutuelleFilter.set('all');
    this.entrepriseFilter.set('all');
    this.statutFilter.set('all');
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

    const rawPhotoValue = values.photo ?? null;
    const trimmedPhoto = rawPhotoValue?.trim() ?? '';
    const shouldClearPhoto = !this.photoFile && rawPhotoValue !== null && rawPhotoValue !== undefined && !trimmedPhoto;

    const payloadBase: Partial<CreateAdherentPayload & UpdateAdherentPayload> = {
      matricule: values.matricule.trim(),
      prenom: values.prenom.trim(),
      nom: values.nom.trim(),
      sexe: normalize(values.sexe),
      date_naissance: values.date_naissance ?? null,
      lieu_naissance: normalize(values.lieu_naissance),
      numero_cni: normalize(values.numero_cni),
      etat_civil: normalize(values.etat_civil),
      situation_matrimoniale: normalize(values.situation_matrimoniale),
      telephone: normalize(values.telephone),
      email: normalize(values.email),
      photo: this.photoFile ? this.generatedPhotoPath : shouldClearPhoto ? '' : normalize(values.photo),
      mutuelle_id: values.mutuelle_id ?? undefined,
      entreprise_id: values.entreprise_id ?? undefined,
      commune_id: values.commune_id ?? null,
      date_adhesion: values.date_adhesion ?? null,
      statut: values.statut ?? undefined
    };

    if (!payloadBase.mutuelle_id || !payloadBase.entreprise_id || !payloadBase.statut) {
      if (!payloadBase.mutuelle_id) {
        this.form.controls.mutuelle_id.setErrors({ required: true });
      }
      if (!payloadBase.entreprise_id) {
        this.form.controls.entreprise_id.setErrors({ required: true });
      }
      if (!payloadBase.statut) {
        this.form.controls.statut.setErrors({ required: true });
      }
      return;
    }

    this.formSubmitting.set(true);
    this.apiErrors.set({});

    const selected = this.selectedAdherent();

    if (selected) {
      this.adherentService
        .update(selected.id, payloadBase, this.photoFile)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (updated) => {
            this.formSubmitting.set(false);
            this.applyUpdatedAdherent(updated);
            this.feedback.set({ kind: 'success', text: 'Adherent mis a jour.' });
            this.closeForm();
            this.photoFile = null;
          },
          error: (error) => this.handleFormError(error, 'Impossible de mettre a jour l\'adherent.')
        });
      return;
    }

    const createPayload: CreateAdherentPayload = {
      ...(payloadBase as CreateAdherentPayload)
    };

    this.adherentService
      .create(createPayload, this.photoFile)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.formSubmitting.set(false);
          this.insertAdherent(created);
          this.feedback.set({ kind: 'success', text: 'Adherent cree.' });
          this.closeForm();
          this.photoFile = null;
        },
        error: (error) => this.handleFormError(error, 'Impossible de creer l\'adherent.')
      });
  }

  deleteAdherent(adherent: Adherent): void {
    if (this.deleteInProgress()) {
      return;
    }

    const confirmed = window.confirm(
      `Supprimer l'adherent "${adherent.matricule} - ${adherent.prenom} ${adherent.nom}" ?`
    );

    if (!confirmed) {
      return;
    }

    this.deleteInProgress.set(adherent.id);
    this.adherentService
      .delete(adherent.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteInProgress.set(null);
          this.adherents.update((items) => items.filter((item) => item.id !== adherent.id));
          this.feedback.set({ kind: 'success', text: 'Adherent supprime.' });
        },
        error: (error) => {
          this.deleteInProgress.set(null);
          this.handleHttpError(error, 'Impossible de supprimer l\'adherent.');
        }
      });
  }

  trackByAdherentId(_index: number, adherent: Adherent): number {
    return adherent.id;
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

  private loadAdherents(): void {
    this.listLoading.set(true);
    this.listError.set(null);

    this.adherentService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (adherents) => {
          this.listLoading.set(false);
          this.setAdherents(adherents);
          this.resetPagination();
        },
        error: (error) => {
          this.listLoading.set(false);
          this.handleHttpError(error, 'Impossible de charger les adherents.', true);
        }
      });
  }

  private loadReferentials(): void {
    this.remainingReferentials = 3;
    this.referentialsLoading.set(true);
    this.referentialError.set(null);

    const mutuelles$ = this.mutuelleService.list();
    const entreprises$ = this.enterpriseService.list();
    const communes$ = this.communeService.list();

    mutuelles$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.markReferentialLoaded())
      )
      .subscribe({
      next: (mutuelles) => this.mutuelles.set(
        [...mutuelles].sort((a, b) => a.denomination.localeCompare(b.denomination, 'fr', { sensitivity: 'base' }))
      ),
      error: () => this.referentialError.set('Impossible de charger les mutuelles.')
    });

    entreprises$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.markReferentialLoaded())
      )
      .subscribe({
      next: (entreprises) => this.entreprises.set(
        [...entreprises].sort((a, b) => a.raison_sociale.localeCompare(b.raison_sociale, 'fr', { sensitivity: 'base' }))
      ),
      error: () => this.referentialError.set('Impossible de charger les entreprises.')
    });

    communes$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.markReferentialLoaded())
      )
      .subscribe({
      next: (communes) => this.communes.set(
        [...communes].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
      ),
      error: () => this.referentialError.set('Impossible de charger les communes.')
    });
  }

  private setAdherents(adherents: Adherent[]): void {
    this.adherents.set(
      [...adherents].sort((a, b) => {
        const nomA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
        const nomB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
        const nameCompare = nomA.localeCompare(nomB, 'fr', { sensitivity: 'base' });
        if (nameCompare !== 0) {
          return nameCompare;
        }
        return a.matricule.localeCompare(b.matricule, 'fr', { sensitivity: 'base' });
      })
    );
  }

  private insertAdherent(adherent: Adherent): void {
    this.adherents.update((items) =>
      [...items, adherent].sort((a, b) => {
        const nomA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
        const nomB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
        const nameCompare = nomA.localeCompare(nomB, 'fr', { sensitivity: 'base' });
        if (nameCompare !== 0) {
          return nameCompare;
        }
        return a.matricule.localeCompare(b.matricule, 'fr', { sensitivity: 'base' });
      })
    );
  }

  private applyUpdatedAdherent(updated: Adherent): void {
    this.adherents.update((items) =>
      items
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) => {
          const nomA = `${a.nom ?? ''} ${a.prenom ?? ''}`.trim();
          const nomB = `${b.nom ?? ''} ${b.prenom ?? ''}`.trim();
          const nameCompare = nomA.localeCompare(nomB, 'fr', { sensitivity: 'base' });
          if (nameCompare !== 0) {
            return nameCompare;
          }
          return a.matricule.localeCompare(b.matricule, 'fr', { sensitivity: 'base' });
        })
    );
  }

  private resetPagination(): void {
    this.currentPage.set(1);
  }

  private markReferentialLoaded(): void {
    this.remainingReferentials -= 1;
    if (this.remainingReferentials <= 0) {
      this.referentialsLoading.set(false);
    }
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

  private resolvePhotoPreview(path: string | null | undefined): string | null {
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
    if (!base) {
      return normalized.startsWith('/') ? normalized : `/${normalized}`;
    }

    const combined = `${base}/${normalized}`;
    const segments = combined.split('://');
    if (segments.length === 2) {
      const [protocol, pathPart] = segments;
      return `${protocol}://${pathPart.replace(/\/{2,}/g, '/')}`;
    }
    return combined.replace(/\/{2,}/g, '/');
  }

  private revokeCurrentPhotoPreview(): void {
    if (this.currentPhotoObjectUrl) {
      URL.revokeObjectURL(this.currentPhotoObjectUrl);
      this.currentPhotoObjectUrl = null;
    }
  }

  private clearPhotoError(): void {
    const { photo, ...rest } = this.apiErrors();
    if (photo) {
      this.apiErrors.set(rest);
    }
  }
}






