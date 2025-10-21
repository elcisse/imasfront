import { Component, OnInit, signal } from '@angular/core';

import { User } from '../../core/models/user';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-admin-dashboard',
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.css',
  standalone: false
})
export class AdminDashboardComponent implements OnInit {
  protected readonly user = signal<User | null>(null);
  protected readonly roles = signal<string[]>([]);

  constructor(private readonly authService: AuthService) {}

  ngOnInit(): void {
    this.user.set(this.authService.getUser());
    this.roles.set(this.authService.getRoles());
  }
}
