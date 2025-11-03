import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { Exam, Session, Violation } from '../../models/exam.model';
import { User } from '../../models/user.model';
import { LucideAngularModule, LogOut, BookOpen, Users, AlertTriangle, TrendingUp, LayoutDashboard, FileText, Activity, UserCheck, Plus, Trash2, Eye, Monitor } from 'lucide-angular';
import { ExamCreatorComponent } from '../exam-creator/exam-creator.component';
import { ViolationsViewerComponent } from '../violations-viewer/violations-viewer.component';
import { AdminMonitoringComponent } from '../admin-monitoring/admin-monitoring.component';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, LucideAngularModule, ExamCreatorComponent, ViolationsViewerComponent, AdminMonitoringComponent],
  template: `
    <div class="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <div class="flex">
        <!-- Sidebar -->
        <div class="w-64 bg-white shadow-lg min-h-screen">
          <div class="p-6 border-b">
            <h1 class="text-2xl font-bold gradient-text">ExamGuard</h1>
            <p class="text-sm text-gray-600 mt-1">{{ user?.full_name }}</p>
          </div>

          <nav class="p-4">
            <button *ngFor="let item of navItems" 
               (click)="setCurrentView(item.view)"
               [class]="'flex items-center gap-3 px-4 py-3 rounded-lg mb-2 transition-all w-full text-left ' + (currentView === item.view ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700 hover:bg-gray-100')">
              <lucide-icon [img]="item.icon" class="w-5 h-5"></lucide-icon>
              {{ item.label }}
            </button>

            <button
              (click)="logout()"
              class="flex items-center gap-3 px-4 py-3 rounded-lg mb-2 text-red-600 hover:bg-red-50 w-full mt-8 transition-all"
            >
              <lucide-icon [img]="LogOutIcon" class="w-5 h-5"></lucide-icon>
              Logout
            </button>
          </nav>
        </div>

        <!-- Main Content -->
        <div class="flex-1 p-8">
          <div [ngSwitch]="currentView">
            <!-- Overview -->
            <div *ngSwitchCase="'overview'">
              <div class="mb-8">
                <h2 class="text-3xl font-bold text-gray-900 mb-2">Admin Dashboard</h2>
                <p class="text-gray-600">Monitor and manage all proctoring activities</p>
              </div>

              <!-- Stats Cards -->
              <div class="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
                <div class="bg-white p-6 rounded-lg shadow card-hover">
                  <div class="flex items-center justify-between mb-2">
                    <h3 class="text-sm font-medium text-gray-700">Total Exams</h3>
                    <lucide-icon [img]="BookOpenIcon" class="h-4 w-4 text-blue-600"></lucide-icon>
                  </div>
                  <div class="text-3xl font-bold">{{ stats?.total_exams || 0 }}</div>
                  <p class="text-xs text-gray-600 mt-1">Created exams</p>
                </div>

                <div class="bg-white p-6 rounded-lg shadow card-hover">
                  <div class="flex items-center justify-between mb-2">
                    <h3 class="text-sm font-medium text-gray-700">Active Sessions</h3>
                    <lucide-icon [img]="ActivityIcon" class="h-4 w-4 text-green-600"></lucide-icon>
                  </div>
                  <div class="text-3xl font-bold">{{ stats?.active_sessions || 0 }}</div>
                  <p class="text-xs text-gray-600 mt-1">Ongoing exams</p>
                </div>

                <div class="bg-white p-6 rounded-lg shadow card-hover">
                  <div class="flex items-center justify-between mb-2">
                    <h3 class="text-sm font-medium text-gray-700">Total Violations</h3>
                    <lucide-icon [img]="AlertTriangleIcon" class="h-4 w-4 text-orange-600"></lucide-icon>
                  </div>
                  <div class="text-3xl font-bold">{{ stats?.total_violations || 0 }}</div>
                  <p class="text-xs text-gray-600 mt-1">Detected issues</p>
                </div>

                <div class="bg-white p-6 rounded-lg shadow card-hover">
                  <div class="flex items-center justify-between mb-2">
                    <h3 class="text-sm font-medium text-gray-700">Total Students</h3>
                    <lucide-icon [img]="UsersIcon" class="h-4 w-4 text-indigo-600"></lucide-icon>
                  </div>
                  <div class="text-3xl font-bold">{{ stats?.total_students || 0 }}</div>
                  <p class="text-xs text-gray-600 mt-1">Registered users</p>
                </div>
              </div>

              <!-- Recent Sessions -->
              <div class="bg-white p-6 rounded-lg shadow">
                <div class="border-b pb-4 mb-4">
                  <h3 class="text-lg font-semibold">Recent Sessions</h3>
                  <p class="text-gray-600 text-sm">Latest proctoring sessions</p>
                </div>
                <div *ngIf="sessions.length === 0" class="text-gray-500 text-center py-8">
                  No sessions yet
                </div>
                <div *ngIf="sessions.length > 0" class="space-y-3">
                  <div *ngFor="let session of sessions.slice(0, 5)" 
                       class="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <div>
                      <p class="font-medium">Session: {{ session.id.substring(0, 8) }}</p>
                      <p class="text-sm text-gray-600">Started: {{ formatDate(session.start_time) }}</p>
                    </div>
                    <div class="flex items-center gap-3">
                      <span [class]="'px-3 py-1 rounded-full text-xs font-medium ' + getStatusClass(session.status)">
                        {{ session.status }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Exams Management -->
            <div *ngSwitchCase="'exams'">
              <div class="flex items-center justify-between mb-6">
                <div>
                  <h2 class="text-3xl font-bold text-gray-900 mb-2">Exams Management</h2>
                  <p class="text-gray-600">Create and manage exam schedules</p>
                </div>
                <button 
                  (click)="showExamCreator = true"
                  class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md flex items-center gap-2"
                >
                  <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                  Create Exam
                </button>
              </div>

              <div class="grid grid-cols-1 gap-4">
                <div *ngFor="let exam of exams" class="bg-white p-6 rounded-lg shadow card-hover">
                  <div class="flex items-start justify-between">
                    <div class="flex-1">
                      <h3 class="text-xl font-semibold mb-2">{{ exam.title }}</h3>
                      <p class="text-gray-600 mb-3">{{ exam.description }}</p>
                      <div class="flex gap-4 text-sm text-gray-500">
                        <span>Duration: {{ exam.duration_minutes }} min</span>
                        <span>Questions: {{ exam.questions?.length || 0 }}</span>
                        <span>Start: {{ formatDate(exam.start_time) }}</span>
                      </div>
                    </div>
                    <div class="flex gap-2">
                      <button class="px-3 py-1 text-sm border border-gray-300 rounded hover:bg-gray-50 flex items-center gap-1">
                        <lucide-icon [img]="EyeIcon" class="w-4 h-4"></lucide-icon>
                      </button>
                      <button 
                        (click)="deleteExam(exam.id)"
                        class="px-3 py-1 text-sm bg-red-100 text-red-700 rounded hover:bg-red-200 flex items-center gap-1">
                        <lucide-icon [img]="Trash2Icon" class="w-4 h-4"></lucide-icon>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Violations -->
            <div *ngSwitchCase="'violations'">
              <div class="mb-8">
                <h2 class="text-3xl font-bold text-gray-900 mb-2">Proctoring Violations</h2>
                <p class="text-gray-600">Comprehensive violation analysis with evidence</p>
              </div>
              
              <!-- Filters -->
              <div class="bg-white p-4 rounded-lg shadow mb-6">
                <div class="flex gap-4 items-center">
                  <select [(ngModel)]="selectedSeverity" (change)="filterViolations()" class="border rounded px-3 py-2">
                    <option value="">All Severities</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <select [(ngModel)]="selectedType" (change)="filterViolations()" class="border rounded px-3 py-2">
                    <option value="">All Types</option>
                    <option value="speaking">Speaking</option>
                    <option value="multiple_persons">Multiple Persons</option>
                    <option value="phone_detected">Phone Detected</option>
                    <option value="head_movement">Head Movement</option>
                    <option value="looking_away">Looking Away</option>
                    <option value="hand_covering">Hand Covering</option>
                  </select>
                  <button (click)="loadViolations()" class="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
                    Refresh
                  </button>
                </div>
              </div>

              <!-- Violations by Student/Session -->
              <div class="space-y-6">
                <div *ngFor="let studentGroup of groupedViolations" class="bg-white rounded-lg shadow overflow-hidden">
                  <!-- Student Header -->
                  <div class="bg-gradient-to-r from-blue-600 to-blue-700 text-white p-4">
                    <div class="flex items-center justify-between">
                      <div>
                        <h3 class="text-lg font-semibold">{{ studentGroup.studentName }}</h3>
                        <p class="text-blue-100 text-sm">Student ID: {{ studentGroup.studentId }}</p>
                      </div>
                      <div class="text-right">
                        <p class="text-sm">Total Sessions: {{ studentGroup.sessions.length }}</p>
                        <p class="text-sm">Total Violations: {{ studentGroup.totalViolations }}</p>
                      </div>
                    </div>
                  </div>

                  <!-- Sessions -->
                  <div class="divide-y">
                    <div *ngFor="let session of studentGroup.sessions" class="p-4">
                      <!-- Session Header -->
                      <div class="bg-gray-50 p-3 rounded-lg mb-4">
                        <div class="flex items-center justify-between">
                          <div>
                            <h4 class="font-medium text-gray-900">{{ session.examTitle }}</h4>
                            <p class="text-sm text-gray-600">Session: {{ session.sessionId.substring(0, 8) }}...</p>
                          </div>
                          <div class="text-right text-sm text-gray-600">
                            <p>Started: {{ formatDateTime(session.startTime) }}</p>
                            <p>Violations: {{ session.violations.length }}</p>
                          </div>
                        </div>
                      </div>

                      <!-- Violations -->
                      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div *ngFor="let violation of session.violations" 
                             [class]="'border rounded-lg overflow-hidden ' + getViolationBorderClass(violation.severity)">
                          
                          <!-- Violation Header -->
                          <div [class]="'p-3 ' + getViolationHeaderClass(violation.severity)">
                            <div class="flex items-center justify-between">
                              <div>
                                <h5 class="font-medium">{{ getViolationTitle(violation.type) }}</h5>
                                <p class="text-sm opacity-90">{{ violation.description }}</p>
                              </div>
                              <span [class]="'px-2 py-1 rounded text-xs font-medium ' + getSeverityBadgeClass(violation.severity)">
                                {{ violation.severity.toUpperCase() }}
                              </span>
                            </div>
                            <p class="text-xs opacity-75 mt-1">{{ formatDateTime(violation.timestamp) }}</p>
                          </div>

                          <!-- Evidence Image -->
                          <div *ngIf="violation.evidence_url" class="p-3">
                            <img [src]="getEvidenceUrl(violation.evidence_url)" 
                                 alt="Violation Evidence"
                                 class="w-full h-48 object-cover rounded border">
                          </div>

                          <!-- Metrics -->
                          <div class="p-3 bg-gray-50">
                            <h6 class="text-xs font-medium text-gray-700 mb-2">DETECTION METRICS</h6>
                            
                            <!-- Speech Metrics -->
                            <div *ngIf="violation.speech_metrics" class="text-xs space-y-1">
                              <div class="flex justify-between">
                                <span>Confidence:</span>
                                <span class="font-mono">{{ violation.speech_metrics.confidence?.toFixed(3) }}</span>
                              </div>
                              <div class="flex justify-between">
                                <span>MAR Outer:</span>
                                <span class="font-mono">{{ violation.speech_metrics.mar_outer?.toFixed(3) }}</span>
                              </div>
                              <div class="flex justify-between">
                                <span>MAR Inner:</span>
                                <span class="font-mono">{{ violation.speech_metrics.mar_inner?.toFixed(3) }}</span>
                              </div>
                              <div class="flex justify-between">
                                <span>Lip Distance:</span>
                                <span class="font-mono">{{ violation.speech_metrics.lip_distance?.toFixed(1) }}px</span>
                              </div>
                            </div>

                            <!-- Head Metrics -->
                            <div *ngIf="violation.head_metrics" class="text-xs space-y-1">
                              <div class="flex justify-between">
                                <span>Yaw:</span>
                                <span class="font-mono">{{ violation.head_metrics.yaw?.toFixed(1) }}°</span>
                              </div>
                              <div class="flex justify-between">
                                <span>Pitch:</span>
                                <span class="font-mono">{{ violation.head_metrics.pitch?.toFixed(1) }}°</span>
                              </div>
                              <div class="flex justify-between">
                                <span>Movement Std:</span>
                                <span class="font-mono">{{ violation.head_metrics.movement_std?.toFixed(2) }}</span>
                              </div>
                            </div>

                            <!-- Gaze Metrics -->
                            <div *ngIf="violation.gaze_metrics" class="text-xs space-y-1">
                              <div class="flex justify-between">
                                <span>Left Offset X:</span>
                                <span class="font-mono">{{ violation.gaze_metrics.left_offset?.[0]?.toFixed(3) }}</span>
                              </div>
                              <div class="flex justify-between">
                                <span>Right Offset X:</span>
                                <span class="font-mono">{{ violation.gaze_metrics.right_offset?.[0]?.toFixed(3) }}</span>
                              </div>
                            </div>

                            <!-- Bounding Boxes -->
                            <div *ngIf="violation.bounding_boxes && violation.bounding_boxes.length > 0" class="text-xs">
                              <p class="font-medium mb-1">Detected Objects: {{ violation.bounding_boxes.length }}</p>
                              <div *ngFor="let box of violation.bounding_boxes" class="text-gray-600">
                                Box: ({{ box.x1 }}, {{ box.y1 }}) - ({{ box.x2 }}, {{ box.y2 }})
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- No Data -->
              <div *ngIf="groupedViolations.length === 0" class="bg-white p-8 rounded-lg shadow text-center">
                <lucide-icon [img]="AlertTriangleIcon" class="w-12 h-12 text-gray-400 mx-auto mb-4"></lucide-icon>
                <h3 class="text-lg font-medium text-gray-900 mb-2">No Violations Found</h3>
                <p class="text-gray-600">No proctoring violations have been detected yet.</p>
              </div>
            </div>

            <!-- Live Monitoring -->
            <div *ngSwitchCase="'monitoring'">
              <app-admin-monitoring></app-admin-monitoring>
            </div>

            <!-- Face Recognition -->
            <div *ngSwitchCase="'face-recognition'">
              <div class="mb-8">
                <h2 class="text-3xl font-bold text-gray-900 mb-2">Face Recognition Management</h2>
                <p class="text-gray-600">Train and manage the face recognition system</p>
              </div>

              <div class="bg-white p-6 rounded-lg shadow">
                <div class="border-b pb-4 mb-4">
                  <h3 class="text-lg font-semibold">Model Training</h3>
                  <p class="text-gray-600 text-sm">Train the face recognition model with collected student samples</p>
                </div>
                <div class="space-y-4">
                  <p class="text-sm text-gray-600">
                    Click the button below to train the face recognition model with all collected student face samples.
                    This process may take a few minutes depending on the number of samples.
                  </p>
                  <button
                    (click)="trainFaceModel()"
                    [disabled]="faceTraining"
                    class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md disabled:opacity-50"
                  >
                    {{ faceTraining ? 'Training Model...' : 'Train Face Recognition Model' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Exam Creator Modal -->
      <app-exam-creator 
        *ngIf="showExamCreator"
        (close)="showExamCreator = false"
        (success)="onExamCreated()">
      </app-exam-creator>
    </div>
  `
})
export class AdminDashboardComponent implements OnInit {
  user: User | null = null;
  exams: Exam[] = [];
  sessions: Session[] = [];
  violations: Violation[] = [];
  stats: any = null;
  loading = true;
  currentView = 'overview';
  showExamCreator = false;
  faceTraining = false;
  
  // Violation management
  allViolations: any[] = [];
  groupedViolations: any[] = [];
  selectedSeverity = '';
  selectedType = '';

  navItems = [
    { view: 'overview', label: 'Overview', icon: LayoutDashboard },
    { view: 'exams', label: 'Exams', icon: FileText },
    { view: 'sessions', label: 'Sessions', icon: Activity },
    { view: 'monitoring', label: 'Live Monitoring', icon: Monitor },
    { view: 'violations', label: 'Violations', icon: AlertTriangle },
    { view: 'face-recognition', label: 'Face Recognition', icon: UserCheck },
  ];

  readonly LogOutIcon = LogOut;
  readonly BookOpenIcon = BookOpen;
  readonly UsersIcon = Users;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly TrendingUpIcon = TrendingUp;
  readonly ActivityIcon = Activity;
  readonly PlusIcon = Plus;
  readonly EyeIcon = Eye;
  readonly Trash2Icon = Trash2;
  readonly MonitorIcon = Monitor;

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
      this.apiService.getStats().toPromise(),
      this.apiService.getExams().toPromise(),
      this.apiService.getSessions().toPromise(),
      this.apiService.getViolations().toPromise()
    ]).then(([stats, exams, sessions, violations]) => {
      this.stats = stats;
      this.exams = exams || [];
      this.sessions = sessions || [];
      this.allViolations = violations || [];
      this.groupViolations();
      this.loading = false;
    }).catch(error => {
      this.toastService.error('Failed to load dashboard data');
      console.error('Failed to load data:', error);
      this.loading = false;
    });
  }

  loadViolations(): void {
    this.apiService.getViolations().subscribe({
      next: (violations) => {
        this.allViolations = violations || [];
        this.groupViolations();
      },
      error: (error) => {
        this.toastService.error('Failed to load violations');
        console.error('Failed to load violations:', error);
      }
    });
  }

  groupViolations(): void {
    const filtered = this.allViolations.filter(v => {
      const severityMatch = !this.selectedSeverity || v.severity === this.selectedSeverity;
      const typeMatch = !this.selectedType || v.type === this.selectedType;
      return severityMatch && typeMatch;
    });

    const grouped = new Map();
    
    filtered.forEach(violation => {
      const sessionId = violation.session_id;
      if (!grouped.has(sessionId)) {
        grouped.set(sessionId, {
          sessionId,
          violations: [],
          studentId: 'Unknown',
          studentName: 'Unknown Student',
          examTitle: 'Unknown Exam',
          startTime: violation.timestamp
        });
      }
      grouped.get(sessionId).violations.push(violation);
    });

    // Group by student
    const studentGroups = new Map();
    Array.from(grouped.values()).forEach(session => {
      const studentId = session.studentId;
      if (!studentGroups.has(studentId)) {
        studentGroups.set(studentId, {
          studentId,
          studentName: session.studentName,
          sessions: [],
          totalViolations: 0
        });
      }
      studentGroups.get(studentId).sessions.push(session);
      studentGroups.get(studentId).totalViolations += session.violations.length;
    });

    this.groupedViolations = Array.from(studentGroups.values())
      .sort((a, b) => b.totalViolations - a.totalViolations);
  }

  filterViolations(): void {
    this.groupViolations();
  }

  getViolationTitle(type: string): string {
    const titles: { [key: string]: string } = {
      'speaking': 'Unauthorized Speaking',
      'multiple_persons': 'Multiple Persons Detected',
      'phone_detected': 'Mobile Device Detected',
      'head_movement': 'Excessive Head Movement',
      'looking_away': 'Looking Away from Screen',
      'hand_covering': 'Face/Mouth Covering'
    };
    return titles[type] || type.replace('_', ' ').toUpperCase();
  }

  getViolationBorderClass(severity: string): string {
    switch (severity) {
      case 'high': return 'border-red-300';
      case 'medium': return 'border-yellow-300';
      case 'low': return 'border-blue-300';
      default: return 'border-gray-300';
    }
  }

  getViolationHeaderClass(severity: string): string {
    switch (severity) {
      case 'high': return 'bg-red-50 text-red-900';
      case 'medium': return 'bg-yellow-50 text-yellow-900';
      case 'low': return 'bg-blue-50 text-blue-900';
      default: return 'bg-gray-50 text-gray-900';
    }
  }

  getSeverityBadgeClass(severity: string): string {
    switch (severity) {
      case 'high': return 'bg-red-100 text-red-800';
      case 'medium': return 'bg-yellow-100 text-yellow-800';
      case 'low': return 'bg-blue-100 text-blue-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  }

  getEvidenceUrl(evidenceUrl: string): string {
    return `http://localhost:8000${evidenceUrl}`;
  }

  formatDateTime(dateString: string): string {
    return new Date(dateString).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  setCurrentView(view: string): void {
    this.currentView = view;
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'active': return 'bg-green-100 text-green-700';
      case 'completed': return 'bg-blue-100 text-blue-700';
      case 'terminated': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  }

  formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  deleteExam(examId: string): void {
    if (confirm('Are you sure you want to delete this exam?')) {
      this.apiService.deleteExam(examId).subscribe({
        next: () => {
          this.exams = this.exams.filter(e => e.id !== examId);
          this.toastService.success('Exam deleted successfully');
        },
        error: (error) => {
          this.toastService.error('Failed to delete exam');
          console.error('Failed to delete exam:', error);
        }
      });
    }
  }

  onExamCreated(): void {
    this.showExamCreator = false;
    this.toastService.success('Exam created successfully!');
    this.loadData();
  }

  trainFaceModel(): void {
    this.faceTraining = true;
    this.apiService.trainFaceModel().subscribe({
      next: (response: any) => {
        if (response.success) {
          this.toastService.success('Face recognition model trained successfully!');
        } else {
          this.toastService.error('Training failed: ' + response.message);
        }
        this.faceTraining = false;
      },
      error: (error) => {
        this.toastService.error('Failed to train model: ' + (error.error?.detail || error.message));
        this.faceTraining = false;
      }
    });
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}