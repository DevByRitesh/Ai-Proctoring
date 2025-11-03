import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./components/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: 'register',
    loadComponent: () => import('./components/register/register.component').then(m => m.RegisterComponent)
  },
  {
    path: 'admin',
    loadComponent: () => import('./components/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
    canActivate: [authGuard],
    data: { allowedRoles: ['admin'] }
  },
  {
    path: 'student',
    loadComponent: () => import('./components/student-dashboard/student-dashboard.component').then(m => m.StudentDashboardComponent),
    canActivate: [authGuard],
    data: { allowedRoles: ['student'] }
  },
  {
    path: 'exam/:examId',
    loadComponent: () => import('./components/exam-taking/exam-taking.component').then(m => m.ExamTakingComponent),
    canActivate: [authGuard],
    data: { allowedRoles: ['student'] }
  },
  {
    path: '',
    loadComponent: () => import('./components/login/login.component').then(m => m.LoginComponent)
  }
];