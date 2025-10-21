import { Injectable } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivate,
  Router,
  RouterStateSnapshot,
  UrlTree
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { AuthService } from '../services/auth.service';

@Injectable({
  providedIn: 'root'
})
export class AuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly router: Router
  ) {}

  canActivate(
    route: ActivatedRouteSnapshot,
    state: RouterStateSnapshot
  ): Observable<boolean | UrlTree> {
    const token = this.authService.getToken();
    const requiredRoles = (route.data?.['roles'] as string[]) || [];

    if (!token) {
      return of(this.router.createUrlTree(['/login'], { queryParams: { redirect: state.url } }));
    }

    if (this.authService.getUser()) {
      return of(this.evaluateRoles(requiredRoles, state.url));
    }

    return this.authService.me().pipe(
      map(() => this.evaluateRoles(requiredRoles, state.url)),
      catchError(() =>
        of(this.router.createUrlTree(['/login'], { queryParams: { redirect: state.url } }))
      )
    );
  }

  private evaluateRoles(requiredRoles: string[], redirectUrl: string): boolean | UrlTree {
    if (!requiredRoles.length) {
      return true;
    }

    if (this.authService.hasAnyRole(requiredRoles)) {
      return true;
    }

    return this.router.createUrlTree(['/'], { queryParams: { denied: redirectUrl } });
  }
}
