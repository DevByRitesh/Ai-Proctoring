import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { LucideAngularModule, Shield, Eye, EyeOff } from 'lucide-angular';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, LucideAngularModule],
  template: `
    <div class="min-h-screen flex items-center justify-center p-4">
      <div class="w-full max-w-md">
        <div class="text-center mb-8">
          <div class="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 mb-4">
            <lucide-icon [img]="ShieldIcon" class="w-8 h-8 text-white"></lucide-icon>
          </div>
          <h1 class="text-4xl font-bold gradient-text mb-2">ExamGuard</h1>
          <p class="text-gray-600">Professional Proctoring System</p>
        </div>

        <div class="bg-white shadow-xl rounded-lg">
          <div class="p-6 border-b">
            <h2 class="text-xl font-semibold">Welcome Back</h2>
            <p class="text-gray-600 text-sm">Sign in to your account to continue</p>
          </div>
          <div class="p-6">
            <form [formGroup]="loginForm" (ngSubmit)="onSubmit()" class="space-y-4">
              <div class="space-y-2">
                <label for="email" class="block text-sm font-medium text-gray-700">Email Address</label>
                <input
                  id="email"
                  type="email"
                  formControlName="email"
                  placeholder="you@example.com"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  [class.border-red-500]="loginForm.get('email')?.invalid && loginForm.get('email')?.touched"
                />
              </div>

              <div class="space-y-2">
                <label for="password" class="block text-sm font-medium text-gray-700">Password</label>
                <div class="relative">
                  <input
                    id="password"
                    [type]="showPassword ? 'text' : 'password'"
                    formControlName="password"
                    placeholder="Enter your password"
                    class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    [class.border-red-500]="loginForm.get('password')?.invalid && loginForm.get('password')?.touched"
                  />
                  <button
                    type="button"
                    (click)="togglePassword()"
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                  >
                    <lucide-icon [img]="showPassword ? EyeOffIcon : EyeIcon" class="w-4 h-4"></lucide-icon>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                [disabled]="loginForm.invalid || loading"
                class="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white py-2 px-4 rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {{ loading ? 'Signing in...' : 'Sign In' }}
              </button>
            </form>

            <div class="mt-6 text-center text-sm">
              <span class="text-gray-600">Don't have an account? </span>
              <a routerLink="/register" class="text-blue-600 hover:text-blue-700 font-medium">
                Sign up here
              </a>
            </div>
          </div>
        </div>

        <p class="text-center text-xs text-gray-500 mt-8">
          Secure AI-powered proctoring with YOLOv8n & MediaPipe
        </p>
      </div>
    </div>
  `
})
export class LoginComponent {
  loginForm: FormGroup;
  loading = false;
  showPassword = false;

  readonly ShieldIcon = Shield;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private router: Router
  ) {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required]]
    });
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  onSubmit(): void {
    if (this.loginForm.valid) {
      this.loading = true;
      this.authService.login(this.loginForm.value).subscribe({
        next: (response) => {
          if (response.user.role === 'admin') {
            this.router.navigate(['/admin']);
          } else {
            this.router.navigate(['/student']);
          }
        },
        error: (error) => {
          console.error('Login failed:', error);
          this.loading = false;
        }
      });
    }
  }
}