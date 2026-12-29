import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const hostGuard: CanActivateFn = (_route, state) =>
  inject(AuthService).isHost() ||
  inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

/** Goes with hostGuard, which has already sent signed-out visitors to the sign-in page. */
export const adminGuard: CanActivateFn = () =>
  inject(AuthService).isAdmin() || inject(Router).createUrlTree(['/quizzes']);

/** Sends anyone without a session to the join form, with the room code already filled in. */
export const playerGuard: CanActivateFn = (route) =>
  inject(AuthService).user() !== null ||
  inject(Router).createUrlTree(['/join', route.paramMap.get('roomCode')]);
