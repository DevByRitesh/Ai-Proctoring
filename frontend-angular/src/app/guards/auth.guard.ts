import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { map, take, filter } from 'rxjs/operators';

export const authGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.loading$.pipe(
    filter(loading => !loading),
    take(1),
  ).pipe(
    // after loading finished, read user once
    // re-subscribe to user$ for final decision
    // using switchMap would be ideal, but keep minimal change
    // we can access current value via getter
    map(() => {
      const user = authService.currentUser;
      if (user) {
        const allowedRoles = route.data?.['allowedRoles'] as string[];
        if (allowedRoles && !allowedRoles.includes(user.role)) {
          router.navigate(['/']);
          return false;
        }
        return true;
      } else {
        router.navigate(['/login']);
        return false;
      }
    })
  );
};