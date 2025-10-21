import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthResponse, LoginRequest } from '../models/auth';
import { User } from '../models/user';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly tokenKey = 'imasfront.token';
  private readonly rolesKey = 'imasfront.roles';
  private readonly userKey = 'imasfront.user';

  constructor(
    private readonly http: HttpClient,
    private readonly router: Router
  ) {}

  login(credentials: LoginRequest): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${environment.apiBaseUrl}/auth/login`, credentials)
      .pipe(tap((response) => this.persistSession(response)));
  }

  me(): Observable<User> {
    return this.http.get<User>(`${environment.apiBaseUrl}/auth/me`).pipe(
      tap((user) => {
        sessionStorage.setItem(this.userKey, JSON.stringify(user));
        const roleSlugs = Array.isArray(user.roles)
          ? user.roles.map((role) => role.slug)
          : [];
        sessionStorage.setItem(this.rolesKey, JSON.stringify(roleSlugs));
      })
    );
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${environment.apiBaseUrl}/auth/logout`, {}).pipe(
      tap(() => this.clearSession())
    );
  }

  getToken(): string | null {
    return sessionStorage.getItem(this.tokenKey);
  }

  getRoles(): string[] {
    const roles = sessionStorage.getItem(this.rolesKey);
    return roles ? JSON.parse(roles) : [];
  }

  hasRole(role: string): boolean {
    return this.hasAnyRole([role]);
  }

  hasAnyRole(roles: string[]): boolean {
    if (!roles.length) {
      return true;
    }

    const currentRoles = new Set(this.getRoles());
    const user = this.getUser();

    if (user?.roles?.length) {
      for (const role of user.roles) {
        if (role?.slug) {
          currentRoles.add(role.slug);
        }
      }
    }

    return roles.some((role) => currentRoles.has(role));
  }

  getUser(): User | null {
    const user = sessionStorage.getItem(this.userKey);
    return user ? (JSON.parse(user) as User) : null;
  }

  persistSession(response: AuthResponse): void {
    sessionStorage.setItem(this.tokenKey, response.token);
    sessionStorage.setItem(this.rolesKey, JSON.stringify(response.roles));
    sessionStorage.setItem(this.userKey, JSON.stringify(response.user));
  }

  clearSession(): void {
    sessionStorage.removeItem(this.tokenKey);
    sessionStorage.removeItem(this.rolesKey);
    sessionStorage.removeItem(this.userKey);
  }

  async requireLogin(): Promise<boolean> {
    if (this.getToken()) {
      return true;
    }

    this.clearSession();
    await this.router.navigate(['/login']);
    return false;
  }
}
