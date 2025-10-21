import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';

import { LoginRequest } from '../../core/models/auth';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  standalone: false
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]]
  });

  private redirectTo = '/';

  ngOnInit(): void {
    this.redirectTo = this.route.snapshot.queryParamMap.get('redirect') || '/';

    if (this.authService.getToken()) {
      this.router.navigateByUrl(this.redirectTo);
    }
  }

  protected submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }

    this.error.set(null);
    this.loading.set(true);

    const credentials = this.form.getRawValue() as LoginRequest;

    this.authService
      .login(credentials)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.router.navigateByUrl(this.redirectTo);
        },
        error: (err) => {
          if (err.status === 422) {
            this.error.set('Email ou mot de passe incorrect.');
            return;
          }

          if (err.status === 423) {
            this.error.set('Votre compte est desactive. Contactez un administrateur.');
            return;
          }

          this.error.set('Erreur inattendue. Veuillez reessayer.');
        }
      });
  }

  protected controlInvalid(controlName: 'email' | 'password'): boolean {
    const control = this.form.get(controlName);
    return !!control && control.invalid && (control.dirty || control.touched);
  }
}
