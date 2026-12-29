import { Routes } from '@angular/router';
import { adminGuard, hostGuard, playerGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/arena-join/arena-join.component').then((m) => m.ArenaJoinComponent),
  },
  {
    path: 'join/:roomCode',
    loadComponent: () => import('./features/arena-join/arena-join.component').then((m) => m.ArenaJoinComponent),
  },
  {
    path: 'play/:roomCode',
    canActivate: [playerGuard],
    loadComponent: () =>
      import('./features/player-arena/player-arena.component').then((m) => m.PlayerArenaComponent),
  },
  {
    path: 'host/:roomCode',
    canActivate: [hostGuard],
    loadComponent: () =>
      import('./features/host-dashboard/host-dashboard.component').then((m) => m.HostDashboardComponent),
  },
  {
    path: 'matches/:roomCode',
    canActivate: [hostGuard],
    loadComponent: () =>
      import('./features/match-report/match-report.component').then((m) => m.MatchReportComponent),
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./features/auth/register/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'verify-email',
    data: { purpose: 'verify' },
    loadComponent: () =>
      import('./features/auth/verify-email/verify-email.component').then((m) => m.VerifyEmailComponent),
  },
  {
    path: 'confirm-new-email',
    data: { purpose: 'change' },
    loadComponent: () =>
      import('./features/auth/verify-email/verify-email.component').then((m) => m.VerifyEmailComponent),
  },
  {
    path: 'account',
    canActivate: [hostGuard],
    loadComponent: () => import('./features/account/account.component').then((m) => m.AccountComponent),
  },
  {
    path: 'history',
    canActivate: [hostGuard],
    loadComponent: () =>
      import('./features/match-history/match-history.component').then((m) => m.MatchHistoryComponent),
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password.component').then((m) => m.ResetPasswordComponent),
  },
  {
    path: 'quizzes',
    canActivate: [hostGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/quiz-builder/quiz-list/quiz-list.component').then((m) => m.QuizListComponent),
      },
      {
        path: 'new',
        loadComponent: () =>
          import('./features/quiz-builder/quiz-editor/quiz-editor.component').then(
            (m) => m.QuizEditorComponent,
          ),
      },
      {
        path: ':id',
        loadComponent: () =>
          import('./features/quiz-builder/quiz-editor/quiz-editor.component').then(
            (m) => m.QuizEditorComponent,
          ),
      },
    ],
  },
  {
    path: 'admin',
    canActivate: [hostGuard, adminGuard],
    loadComponent: () =>
      import('./features/admin-console/admin-console.component').then((m) => m.AdminConsoleComponent),
  },
  { path: '**', redirectTo: '' },
];
