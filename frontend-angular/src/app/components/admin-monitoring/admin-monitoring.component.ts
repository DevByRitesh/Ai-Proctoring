import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { Session } from '../../models/exam.model';
import { LucideAngularModule, Eye, EyeOff, AlertTriangle, Activity, Monitor, Zap, Camera } from 'lucide-angular';
import { environment } from '../../../environments/environment';

interface ViolationAlert {
  id: string;
  type: string;
  description: string;
  severity: string;
  confidence: number;
  timestamp: string;
  sessionId: string;
  userId: string;
  evidenceFrame?: string;
  boundingBoxes?: any[];
  metrics?: any;
}

@Component({
  selector: 'app-admin-monitoring',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  template: `
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-3xl font-bold text-gray-900 mb-2">Real-Time Monitoring</h2>
          <p class="text-gray-600">Monitor active exam sessions in real-time</p>
        </div>
        <!-- Manual Start/Stop removed: Proctoring now auto-starts! -->
        <!--
        <button
          (click)="toggleMonitoring()"
          [class]="monitoringEnabled ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'"
          class="text-white px-4 py-2 rounded-md flex items-center gap-2"
        >
          <lucide-icon [img]="monitoringEnabled ? EyeOffIcon : EyeIcon" class="w-4 h-4"></lucide-icon>
          {{ monitoringEnabled ? 'Stop Monitoring' : 'Start Monitoring' }}
        </button>
        -->
      </div>

      <!-- Stats Overview -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white p-4 rounded-lg shadow">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-gray-600">Active Sessions</p>
              <p class="text-2xl font-bold">{{ sessionStats.total || 0 }}</p>
            </div>
            <lucide-icon [img]="ActivityIcon" class="w-8 h-8 text-blue-600"></lucide-icon>
          </div>
        </div>
        <div class="bg-white p-4 rounded-lg shadow">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-gray-600">Sessions with Violations</p>
              <p class="text-2xl font-bold">{{ sessionStats.withViolations || 0 }}</p>
            </div>
            <lucide-icon [img]="AlertTriangleIcon" class="w-8 h-8 text-orange-600"></lucide-icon>
          </div>
        </div>
        <div class="bg-white p-4 rounded-lg shadow">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-gray-600">Critical Violations</p>
              <p class="text-2xl font-bold">{{ getCriticalViolationsCount() }}</p>
            </div>
            <lucide-icon [img]="ZapIcon" class="w-8 h-8 text-red-600"></lucide-icon>
          </div>
        </div>
      </div>

      <!-- Active Sessions -->
      <div class="bg-white rounded-lg shadow">
        <div class="p-6 border-b">
          <h3 class="text-lg font-semibold flex items-center gap-2">
            <lucide-icon [img]="MonitorIcon" class="w-5 h-5"></lucide-icon>
            Active Sessions ({{ activeSessions.length }})
          </h3>
        </div>
        <div class="p-6">
          <div *ngIf="activeSessions.length === 0" class="text-center py-8">
            <lucide-icon [img]="MonitorIcon" class="w-12 h-12 text-gray-400 mx-auto mb-4"></lucide-icon>
            <p class="text-gray-500">No active sessions</p>
          </div>
          <div *ngIf="activeSessions.length > 0" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div *ngFor="let session of activeSessions" class="border border-l-4 border-l-blue-500 rounded-lg p-4">
              <div class="flex items-center justify-between mb-2">
                <h3 class="font-medium">Session {{ getSessionId(session.id) }}</h3>
                <span [ngClass]="getViolationBadgeClass(session)">
                  {{ getViolationCount(session) }} violations
                </span>
              </div>
              <p class="text-sm text-gray-600 mb-3">
                Started: {{ formatDate(session.started_at || session.start_time) }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- Real-Time Violations -->
      <div *ngIf="monitoringEnabled" class="bg-white rounded-lg shadow">
        <div class="p-6 border-b">
          <h3 class="text-lg font-semibold flex items-center gap-2">
            <lucide-icon [img]="AlertTriangleIcon" class="w-5 h-5"></lucide-icon>
            Real-Time Violations ({{ realTimeViolations.length }})
          </h3>
        </div>
        <div class="p-6">
          <div *ngIf="realTimeViolations.length === 0" class="text-center py-8">
            <lucide-icon [img]="AlertTriangleIcon" class="w-12 h-12 text-green-400 mx-auto mb-4"></lucide-icon>
            <p class="text-gray-500">No violations detected</p>
          </div>
          <div *ngIf="realTimeViolations.length > 0" class="space-y-3 max-h-96 overflow-y-auto">
            <div *ngFor="let violation of realTimeViolations" 
                 [ngClass]="'border-l-4 rounded-lg p-4 ' + getSeverityClass(violation.severity)">
              <div class="flex items-start justify-between gap-4">
                <div class="flex-1">
                  <p class="font-medium">{{ violation.description }}</p>
                  <p class="text-sm text-gray-600">
                    Session: {{ getSessionId(violation.sessionId) }} | 
                    Confidence: {{ (violation.confidence * 100).toFixed(1) }}% |
                    {{ formatTime(violation.timestamp) }}
                  </p>
                  <div *ngIf="violation.boundingBoxes && violation.boundingBoxes.length > 0" class="text-xs text-gray-500 mt-1">
                    <p>Objects detected: {{ violation.boundingBoxes.length }}</p>
                  </div>
                  <div *ngIf="violation.metrics && hasMetrics(violation.metrics)" class="mt-2 text-xs text-gray-500">
                    <p *ngIf="violation.metrics.mar_outer">Speech MAR: {{ violation.metrics.mar_outer.toFixed(3) }}</p>
                    <p *ngIf="violation.metrics.average_deviation">Gaze deviation: {{ violation.metrics.average_deviation.toFixed(2) }}</p>
                  </div>
                </div>
                <div class="flex flex-col items-end gap-2">
                  <span [ngClass]="'px-2 py-1 rounded text-xs font-medium ' + getSeverityTextColor(violation.severity)">
                    {{ violation.severity.toUpperCase() }}
                  </span>
                  <img *ngIf="violation.evidenceFrame" 
                       [src]="getEvidenceImageSrc(violation.evidenceFrame)"
                       alt="Violation Evidence"
                       class="w-24 h-18 object-cover rounded border cursor-pointer"
                       title="Click to view full evidence"
                       (click)="viewEvidence(violation.evidenceFrame)" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class AdminMonitoringComponent implements OnInit, OnDestroy {
  activeSessions: Session[] = [];
  realTimeViolations: ViolationAlert[] = [];
  monitoringEnabled = false;
  sessionStats = { total: 0, withViolations: 0 };
  
  private ws: WebSocket | null = null;
  private refreshInterval: any;

  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly ActivityIcon = Activity;
  readonly MonitorIcon = Monitor;
  readonly ZapIcon = Zap;
  readonly CameraIcon = Camera;

  constructor(
    private apiService: ApiService,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    this.loadActiveSessions();
    this.refreshInterval = setInterval(() => this.loadActiveSessions(), 5000);
    // Do not auto-connect admin monitoring; admin can connect manually if needed
  }

  ngOnDestroy(): void {
    if (this.refreshInterval) clearInterval(this.refreshInterval);
    if (this.ws) this.ws.close();
  }

  loadActiveSessions(): void {
    this.apiService.getSessions().subscribe({
      next: (sessions) => {
        this.activeSessions = sessions.filter(s => s.status === 'active');
        this.sessionStats = {
          total: this.activeSessions.length,
          withViolations: this.activeSessions.filter(s => this.getViolationCount(s) > 0).length
        };
      },
      error: (error) => {
        console.error('Failed to load active sessions:', error);
      }
    });
  }

  toggleMonitoring(): void {
    if (this.monitoringEnabled) {
      this.stopMonitoring();
    } else {
      this.startMonitoring();
    }
  }

  startMonitoring(): void {
    const adminId = `admin_${Date.now()}`;
    const wsBase = environment.backendUrl.replace(/^http/, 'ws');
    this.ws = new WebSocket(`${wsBase}/ws/admin/${adminId}`);
    
    this.ws.onopen = () => {
      console.log('Connected to admin monitoring');
      this.monitoringEnabled = true;
      this.toastService.success('Monitoring started');
    };

    this.ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'violation_detected' && data.violations.length > 0) {
        const newViolations: ViolationAlert[] = data.violations.map((v: any) => ({
          id: `${data.session_id}_${Date.now()}_${Math.random()}`,
          type: v.type,
          description: v.description,
          severity: v.severity,
          confidence: v.confidence,
          timestamp: data.timestamp,
          sessionId: data.session_id,
          userId: data.user_id,
          evidenceFrame: data.evidence_frame,
          boundingBoxes: v.bounding_boxes || [],
          metrics: v.metrics || {}
        }));
        
        this.realTimeViolations = [...newViolations, ...this.realTimeViolations].slice(0, 50);
        
        // Show critical violations as toast
        newViolations.forEach(violation => {
          if (violation.severity === 'critical' || violation.severity === 'high') {
            this.toastService.error(
              `${violation.severity.toUpperCase()}: ${violation.description} (Session: ${this.getSessionId(violation.sessionId)})`
            );
          }
        });
      }
    };

    this.ws.onclose = () => {
      console.log('Disconnected from admin monitoring. Auto-reconnecting...');
      this.monitoringEnabled = false;
      setTimeout(() => this.startMonitoring(), 2000);
    };

    this.ws.onerror = (error) => {
      console.error('Admin WebSocket error:', error);
      this.toastService.error('Monitoring connection failed');
    };
  }

  stopMonitoring(): void {
    if (this.ws) {
      this.ws.close();
    }
    this.monitoringEnabled = false;
    this.realTimeViolations = [];
    this.toastService.info('Monitoring stopped');
  }

  getSeverityClass(severity: string): string {
    switch (severity) {
      case 'critical': return 'bg-red-50 border-red-500';
      case 'high': return 'bg-orange-50 border-orange-500';
      case 'medium': return 'bg-yellow-50 border-yellow-500';
      default: return 'bg-blue-50 border-blue-500';
    }
  }

  getSeverityTextColor(severity: string): string {
    switch (severity) {
      case 'critical': return 'bg-red-100 text-red-800';
      case 'high': return 'bg-orange-100 text-orange-800';
      case 'medium': return 'bg-yellow-100 text-yellow-800';
      default: return 'bg-blue-100 text-blue-800';
    }
  }

  hasMetrics(metrics: any): boolean {
    return metrics && Object.keys(metrics).length > 0;
  }

  getSessionId(sessionId: string): string {
    return sessionId.substring(0, 8);
  }

  formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  formatTime(timestamp: string): string {
    return new Date(timestamp).toLocaleTimeString();
  }

  getCriticalViolationsCount(): number {
    return this.realTimeViolations.filter(v => v.severity === 'critical').length;
  }

  getViolationCount(session: Session): number {
    return session.violations_count || 0;
  }

  getViolationBadgeClass(session: Session): string {
    const count = this.getViolationCount(session);
    return count > 0 ? 'bg-red-100 text-red-800 px-2 py-1 rounded text-xs' : 'bg-gray-100 text-gray-800 px-2 py-1 rounded text-xs';
  }

  getEvidenceImageSrc(evidenceFrame: string): string {
    return `data:image/jpeg;base64,${evidenceFrame}`;
  }

  viewEvidence(evidenceFrame: string): void {
    // Open evidence in new window or modal
    const newWindow = window.open();
    if (newWindow) {
      newWindow.document.write(`
        <html>
          <head><title>Violation Evidence</title></head>
          <body style="margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#000;">
            <img src="data:image/jpeg;base64,${evidenceFrame}" style="max-width:100%;max-height:100%;" />
          </body>
        </html>
      `);
    }
  }
}