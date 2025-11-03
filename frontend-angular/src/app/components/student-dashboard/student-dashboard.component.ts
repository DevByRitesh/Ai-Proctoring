import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { Exam, Session } from '../../models/exam.model';
import { User } from '../../models/user.model';
import { LucideAngularModule, LogOut, BookOpen, Clock, Play, CheckCircle, User as UserIcon, Camera } from 'lucide-angular';
import { FaceRegistrationComponent } from '../face-registration/face-registration.component';

@Component({
  selector: 'app-student-dashboard',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, FaceRegistrationComponent],
  template: `
    <div class="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <!-- Header -->
      <div class="bg-white shadow-sm border-b">
        <div class="max-w-7xl mx-auto px-8 py-4 flex items-center justify-between">
          <div>
            <h1 class="text-2xl font-bold gradient-text">ExamGuard</h1>
            <p class="text-sm text-gray-600">Welcome, {{ user?.full_name }}</p>
          </div>
          <button 
            (click)="logout()" 
            class="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50"
          >
            <lucide-icon [img]="LogOutIcon" class="w-4 h-4"></lucide-icon>
            Logout
          </button>
        </div>
        
        <!-- Navigation Tabs -->
        <div class="max-w-7xl mx-auto px-8">
          <div class="flex space-x-8 border-b">
            <button
              (click)="activeTab = 'exams'"
              [class]="'py-4 px-1 border-b-2 font-medium text-sm ' + (activeTab === 'exams' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700')"
            >
              <lucide-icon [img]="BookOpenIcon" class="w-4 h-4 inline mr-2"></lucide-icon>
              My Exams
            </button>
            <button
              (click)="activeTab = 'profile'"
              [class]="'py-4 px-1 border-b-2 font-medium text-sm ' + (activeTab === 'profile' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700')"
            >
              <lucide-icon [img]="UserIcon" class="w-4 h-4 inline mr-2"></lucide-icon>
              Profile
            </button>
          </div>
        </div>
      </div>

      <!-- Main Content -->
      <div class="max-w-7xl mx-auto px-8 py-8">
        <div *ngIf="activeTab === 'exams'">
          <div class="mb-8">
            <h2 class="text-3xl font-bold text-gray-900 mb-2">My Exams</h2>
            <p class="text-gray-600">Available and completed examinations</p>
          </div>

          <!-- Stats Cards -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div class="bg-white p-6 rounded-lg shadow card-hover">
              <div class="flex items-center justify-between mb-2">
                <h3 class="text-sm font-medium text-gray-700">Available Exams</h3>
                <lucide-icon [img]="BookOpenIcon" class="h-4 w-4 text-blue-600"></lucide-icon>
              </div>
              <div class="text-3xl font-bold">{{ getAvailableExamsCount() }}</div>
              <p class="text-xs text-gray-600 mt-1">Ready to take</p>
            </div>

            <div class="bg-white p-6 rounded-lg shadow card-hover">
              <div class="flex items-center justify-between mb-2">
                <h3 class="text-sm font-medium text-gray-700">Completed</h3>
                <lucide-icon [img]="CheckCircleIcon" class="h-4 w-4 text-green-600"></lucide-icon>
              </div>
              <div class="text-3xl font-bold">{{ getCompletedExamsCount() }}</div>
              <p class="text-xs text-gray-600 mt-1">Exams finished</p>
            </div>

            <div class="bg-white p-6 rounded-lg shadow card-hover">
              <div class="flex items-center justify-between mb-2">
                <h3 class="text-sm font-medium text-gray-700">Total Exams</h3>
                <lucide-icon [img]="BookOpenIcon" class="h-4 w-4 text-indigo-600"></lucide-icon>
              </div>
              <div class="text-3xl font-bold">{{ exams.length }}</div>
              <p class="text-xs text-gray-600 mt-1">All available</p>
            </div>
          </div>

          <!-- Exams List -->
          <div class="space-y-4">
            <div *ngIf="exams.length === 0" class="bg-white p-12 rounded-lg shadow text-center">
              <lucide-icon [img]="BookOpenIcon" class="w-12 h-12 text-gray-400 mx-auto mb-4"></lucide-icon>
              <p class="text-gray-500">No exams available at the moment</p>
            </div>
            
            <div *ngFor="let exam of exams" class="bg-white p-6 rounded-lg shadow card-hover">
              <div class="flex items-start justify-between">
                <div class="flex-1">
                  <div class="flex items-center gap-3 mb-2">
                    <h3 class="text-xl font-semibold">{{ exam.title }}</h3>
                    <span *ngIf="hasCompletedExam(exam.id)" 
                          class="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium">
                      Completed
                    </span>
                    <span *ngIf="isExamAvailable(exam) && !hasCompletedExam(exam.id)" 
                          class="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium animate-pulse">
                      Available Now
                    </span>
                  </div>
                  <p class="text-gray-600 mb-3">{{ exam.description }}</p>
                  <div class="flex gap-4 text-sm text-gray-500">
                    <span class="flex items-center gap-1">
                      <lucide-icon [img]="ClockIcon" class="w-4 h-4"></lucide-icon>
                      {{ exam.duration_minutes }} minutes
                    </span>
                    <span>{{ exam.questions?.length || 0 }} questions</span>
                  </div>
                  <div class="mt-2 text-sm text-gray-500">
                    <p>Available: {{ formatDate(exam.start_time) }} - {{ formatDate(exam.end_time) }}</p>
                  </div>
                </div>
                <div>
                  <button *ngIf="isExamAvailable(exam) && !hasCompletedExam(exam.id)"
                          (click)="startExam(exam.id)"
                          class="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-4 py-2 rounded-md flex items-center gap-2">
                    <lucide-icon [img]="PlayIcon" class="w-4 h-4"></lucide-icon>
                    Start Exam
                  </button>
                  <button *ngIf="hasCompletedExam(exam.id)"
                          disabled
                          class="border border-gray-300 text-gray-500 px-4 py-2 rounded-md flex items-center gap-2 opacity-50 cursor-not-allowed">
                    <lucide-icon [img]="CheckCircleIcon" class="w-4 h-4"></lucide-icon>
                    Completed
                  </button>
                  <button *ngIf="!isExamAvailable(exam) && !hasCompletedExam(exam.id)"
                          disabled
                          class="border border-gray-300 text-gray-500 px-4 py-2 rounded-md opacity-50 cursor-not-allowed">
                    Not Available
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="activeTab === 'profile'">
          <div class="mb-8">
            <h2 class="text-3xl font-bold text-gray-900 mb-2">Profile Settings</h2>
            <p class="text-gray-600">Manage your account and face recognition settings</p>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <!-- Profile Info -->
            <div class="bg-white p-6 rounded-lg shadow">
              <div class="border-b pb-4 mb-4">
                <h3 class="text-lg font-semibold">Account Information</h3>
                <p class="text-gray-600 text-sm">Your basic account details</p>
              </div>
              <div class="space-y-4">
                <div>
                  <label class="text-sm font-medium text-gray-700">Full Name</label>
                  <p class="text-gray-900">{{ user?.full_name }}</p>
                </div>
                <div>
                  <label class="text-sm font-medium text-gray-700">Email</label>
                  <p class="text-gray-900">{{ user?.email }}</p>
                </div>
                <div>
                  <label class="text-sm font-medium text-gray-700">Role</label>
                  <p class="text-gray-900 capitalize">{{ user?.role }}</p>
                </div>
              </div>
            </div>

            <!-- Face Recognition -->
            <div class="bg-white p-6 rounded-lg shadow">
              <div class="border-b pb-4 mb-4">
                <h3 class="text-lg font-semibold">Face Recognition</h3>
                <p class="text-gray-600 text-sm">Update your face data for exam verification</p>
              </div>
              <div class="space-y-4">
                <div class="flex items-center justify-between">
                  <div>
                    <p class="font-medium">Face Samples</p>
                    <p class="text-sm text-gray-600">{{ user?.face_samples_count || 0 }} samples registered</p>
                  </div>
                  <div [class]="'px-3 py-1 rounded-full text-xs font-medium ' + (user?.face_verified ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700')">
                    {{ user?.face_verified ? 'Verified' : 'Pending' }}
                  </div>
                </div>
                <button
                  (click)="showFaceRegistration = true"
                  class="w-full bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md flex items-center justify-center gap-2"
                >
                  <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
                  Re-register Face
                </button>
                <p class="text-xs text-gray-500">
                  Re-register your face if you're having verification issues during exams
                </p>
              </div>
            </div>
          </div>
        </div>

        <!-- Face Registration Modal -->
        <div *ngIf="showFaceRegistration" class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div class="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div class="p-6">
              <div class="flex justify-between items-center mb-4">
                <h3 class="text-xl font-bold">Re-register Face</h3>
                <button
                  (click)="showFaceRegistration = false"
                  class="px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
              <app-face-registration (complete)="onFaceRegistrationComplete()"></app-face-registration>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class StudentDashboardComponent implements OnInit {
  user: User | null = null;
  exams: Exam[] = [];
  sessions: Session[] = [];
  loading = true;
  activeTab = 'exams';
  showFaceRegistration = false;

  readonly LogOutIcon = LogOut;
  readonly BookOpenIcon = BookOpen;
  readonly ClockIcon = Clock;
  readonly PlayIcon = Play;
  readonly CheckCircleIcon = CheckCircle;
  readonly UserIcon = UserIcon;
  readonly CameraIcon = Camera;

  constructor(
    private authService: AuthService,
    private apiService: ApiService,
    private toastService: ToastService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.authService.user$.subscribe(user => this.user = user);
    this.loadData();
  }

  loadData(): void {
    Promise.all([
      this.apiService.getExams().toPromise(),
      this.apiService.getSessions().toPromise()
    ]).then(([exams, sessions]) => {
      this.exams = exams || [];
      this.sessions = sessions || [];
      this.loading = false;
    }).catch(error => {
      this.toastService.error('Failed to load exams');
      console.error('Failed to load data:', error);
      this.loading = false;
    });
  }

  startExam(examId: string): void {
    if (this.user) {
      this.apiService.createSession({ exam_id: examId, student_id: this.user.id }).subscribe({
        next: () => this.router.navigate(['/exam', examId]),
        error: (error) => {
          this.toastService.error('Failed to start exam');
          console.error('Failed to start exam:', error);
        }
      });
    }
  }

  isExamAvailable(exam: Exam): boolean {
    const now = new Date();
    const startTime = new Date(exam.start_time);
    const endTime = new Date(exam.end_time);
    return now >= startTime && now <= endTime;
  }

  hasCompletedExam(examId: string): boolean {
    return this.sessions.some(s => s.exam_id === examId && s.status === 'completed');
  }

  getAvailableExamsCount(): number {
    return this.exams.filter(exam => this.isExamAvailable(exam)).length;
  }

  getCompletedExamsCount(): number {
    return this.sessions.filter(s => s.status === 'completed').length;
  }

  formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  onFaceRegistrationComplete(): void {
    this.showFaceRegistration = false;
    this.toastService.success('Face re-registration completed!');
  }
}