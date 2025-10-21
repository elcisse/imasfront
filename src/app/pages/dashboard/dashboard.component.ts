import { Component, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

import { Region } from '../../core/models/region';
import { User } from '../../core/models/user';
import { AuthService } from '../../core/services/auth.service';
import { RegionService } from '../../core/services/region.service';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
  standalone: false
})
export class DashboardComponent implements OnInit {
  protected readonly user = signal<User | null>(null);
  protected readonly regions = signal<Region[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly logoutLoading = signal(false);
  protected readonly logoutError = signal<string | null>(null);
  protected readonly adminAccessAvailable = signal(false);

  constructor(
    private readonly regionService: RegionService,
    private readonly authService: AuthService,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    this.user.set(this.authService.getUser());
    this.adminAccessAvailable.set(this.authService.hasAnyRole(['super-admin']));
    this.fetchRegions();
  }

  protected onLogout(): void {
    if (this.logoutLoading()) {
      return;
    }

    this.logoutError.set(null);
    this.logoutLoading.set(true);

    this.authService
      .logout()
      .pipe(finalize(() => this.logoutLoading.set(false)))
      .subscribe({
        next: () => {
          this.router.navigate(['/login']);
        },
        error: () => {
          this.logoutError.set('Impossible de se deconnecter. Veuillez reessayer.');
        }
      });
  }

  private fetchRegions(): void {
    this.regionService.list().subscribe({
      next: (regions) => {
        this.regions.set(regions);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set('Impossible de recuperer les regions.');
        this.loading.set(false);
        console.error('Failed to load regions', err);
      }
    });
  }
}
