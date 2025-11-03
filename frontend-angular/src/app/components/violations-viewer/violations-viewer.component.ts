import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { Violation, Session } from '../../models/exam.model';
import { LucideAngularModule, AlertTriangle, Clock, XCircle } from 'lucide-angular';
import { DomSanitizer } from '@angular/platform-browser';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-violations-viewer',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  template: `
    <div>
      <div class="mb-8">
        <h2 class="text-3xl font-bold text-gray-900 mb-2">Violations Monitor</h2>
        <p class="text-gray-600">Track detected proctoring violations, grouped by student</p>
      </div>

      <div class="mb-4 flex items-center gap-3">
        <label class="text-sm text-gray-700">Filter by student</label>
        <select
          class="border rounded px-2 py-1 text-sm"
          [(ngModel)]="selectedStudent"
          (ngModelChange)="onStudentChange()"
        >
          <option value="">All students</option>
          <option *ngFor="let s of students" [value]="s.student_id">
            {{ s.student_name || getSessionId(s.student_id) }}
          </option>
        </select>
      </div>

      <div class="bg-white rounded-lg shadow">
        <div class="p-6 border-b">
          <h3 class="text-lg font-semibold flex items-center gap-2">
            <lucide-icon [img]="AlertTriangleIcon" class="w-5 h-5"></lucide-icon>
            Violations
          </h3>
        </div>
        <div class="p-6">
          <div *ngIf="loading" class="flex items-center justify-center py-12">
            <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>

          <div *ngIf="!loading && getViolationsCount() === 0" class="text-center py-12">
            <lucide-icon [img]="XCircleIcon" class="w-12 h-12 text-gray-400 mx-auto mb-4"></lucide-icon>
            <p class="text-gray-500">No violations detected</p>
          </div>

          <div *ngIf="!loading" class="space-y-8">
            <div *ngFor="let group of getStudentSessionGroups()" class="">
              <div class="flex items-center justify-between mb-2">
                <h3 class="text-md font-semibold">Session: {{ getSessionId(group.sessionId) }} ({{ group.violations.length }} records)</h3>
              </div>
              <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                  <thead>
                    <tr class="text-left text-gray-600 border-b">
                      <th class="py-2 pr-3">S.No</th>
                      <th class="py-2 pr-3">Description</th>
                      <th class="py-2 pr-3">Confidence</th>
                      <th class="py-2 pr-3">Time</th>
                      <th class="py-2 pr-3">Evidence</th>
                      <th class="py-2 pr-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr *ngFor="let v of group.violations; let i = index" class="border-b">
                      <td class="py-2 pr-3">{{ i + 1 }}</td>
                      <td class="py-2 pr-3">{{ v.description }}</td>
                      <td class="py-2 pr-3">{{ getConfidencePct(v) }}</td>
                      <td class="py-2 pr-3">{{ formatDate(v.timestamp) }}</td>
                      <td class="py-2 pr-3">
                        <img *ngIf="hasEvidence(v)"
                             [src]="getEvidenceUrl(v)"
                             alt="Evidence"
                             class="w-16 h-16 object-cover rounded cursor-pointer"
                             (click)="openImageModal(getEvidenceUrl(v))"/>
                      </td>
                      <td class="py-2 pr-3">
                        <button class="px-2 py-1 text-xs bg-red-600 text-white rounded"
                                (click)="onDeleteViolation(v)">Delete</button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Image modal -->
      <div *ngIf="showModal" class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center" (click)="closeModal()">
        <img [src]="modalImageUrl" class="max-h-[80vh] max-w-[90vw] rounded shadow-lg" (click)="$event.stopPropagation()" />
      </div>
    </div>
  `
})
export class ViolationsViewerComponent implements OnInit {
  students: { student_id: string; student_name: string }[] = [];
  violationsByStudent: { [key: string]: Violation[] } = {};
  selectedStudent: string = '';
  loading = true;
  showModal = false;
  modalImageUrl = '';

  readonly AlertTriangleIcon = AlertTriangle;
  readonly ClockIcon = Clock;
  readonly XCircleIcon = XCircle;

  constructor(private apiService: ApiService, private sanitizer: DomSanitizer) { }

  async ngOnInit(): Promise<void> {
    this.loading = true;
    try {
      const sessions = await this.apiService.getSessions().toPromise() || [];
      // Get list of unique students with names
      const studentMap: { [key: string]: { name: string; sessionIds: string[] } } = {};
      sessions.forEach((s: any) => {
        if (!s.student_id) return;
        if (!studentMap[s.student_id]) studentMap[s.student_id] = { name: s.student_name || s.student_id, sessionIds: [] };
        if (s.id) studentMap[s.student_id].sessionIds.push(s.id);
      });
      this.students = Object.entries(studentMap).map(([student_id, info]) => ({ student_id, student_name: info.name }));
      this.selectedStudent = this.students.length ? this.students[0].student_id : '';
      // Fetch all violations, grouped per student (aggregate across sessions)
      for (const [studentId, info] of Object.entries(studentMap)) {
        const aggregated: Violation[] = [] as any;
        for (const sid of info.sessionIds) {
          const v = await this.apiService.getViolations(sid).toPromise();
          if (v && v.length) aggregated.push(...v);
        }
        this.violationsByStudent[studentId] = aggregated;
      }
    } catch (e) { console.error(e); }
    this.loading = false;
  }

  selectStudent(student_id: string): void {
    this.selectedStudent = student_id;
  }

  getCurrentViolations(): Violation[] {
    return this.violationsByStudent[this.selectedStudent] || [];
  }

  openImageModal(url: string): void {
    this.modalImageUrl = url;
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
    this.modalImageUrl = '';
  }

  getEvidenceUrl(v: Violation): string {
    // Prefer evidence_url returned by backend; it is a path like /evidence/<id>.jpg
    if (v.evidence_url) return `${environment.backendUrl}${v.evidence_url}`;
    const anyV: any = v as any;
    if (anyV && anyV.evidence_path) return `${environment.backendUrl}${anyV.evidence_path}`;
    return '';
  }

  hasEvidence(v: Violation): boolean {
    return !!(v.evidence_url || (v as any)?.evidence_path);
  }

  getConfidencePct(v: Violation): string {
    const c = (v as any)?.confidence;
    if (typeof c === 'number') {
      return `${(c * 100).toFixed(1)}%`;
    }
    return '—';
  }

  onStudentChange(): void {
    // Filter is handled in template
  }

  getFilteredViolations(): { studentId: string; violations: Violation[] }[] {
    return Object.entries(this.violationsByStudent)
      .filter(([studentId]) => !this.selectedStudent || this.selectedStudent === studentId)
      .map(([studentId, violations]) => ({ studentId, violations }));
  }

  getSeverityClass(severity: string): string {
    switch (severity) {
      case 'critical': return 'bg-red-100 border-red-500 text-red-900';
      case 'high': return 'bg-orange-100 border-orange-500 text-orange-900';
      case 'medium': return 'bg-yellow-100 border-yellow-500 text-yellow-900';
      default: return 'bg-blue-100 border-blue-500 text-blue-900';
    }
  }

  // Group current student's violations by session
  getStudentSessionGroups(): { sessionId: string; violations: Violation[] }[] {
    const entries = this.getFilteredViolations();
    const map: { [sessionId: string]: Violation[] } = {};
    entries.forEach(entry => {
      entry.violations.forEach(v => {
        const sid = (v as any).session_id || 'unknown';
        if (!map[sid]) map[sid] = [];
        map[sid].push(v);
      });
    });
    return Object.entries(map).map(([sessionId, violations]) => ({ sessionId, violations }));
  }

  onDeleteViolation(v: Violation): void {
    if (!v?.id) return;
    const ok = confirm('Delete this violation?');
    if (!ok) return;
    this.apiService.deleteViolation(v.id).subscribe({
      next: () => {
        // Remove from local map
        const sid = (v as any).session_id;
        Object.keys(this.violationsByStudent).forEach(studentId => {
          this.violationsByStudent[studentId] = (this.violationsByStudent[studentId] || []).filter(x => x.id !== v.id);
        });
      }
    });
  }

  formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  hasMetrics(metrics: any): boolean {
    return metrics && Object.keys(metrics).length > 0;
  }

  getViolationsCount(): number {
    return Object.keys(this.violationsByStudent).length;
  }

  formatViolationType(type: string): string {
    return type.replace(/_/g, ' ').toUpperCase();
  }

  getSessionId(sessionId: string): string {
    return sessionId.substring(0, 8);
  }

  formatNumber(value: number, decimals: number): string {
    return value.toFixed(decimals);
  }

  formatGazeOffset(offset: number[]): string {
    if (!offset || offset.length < 2) return 'N/A';
    return `(${offset[0].toFixed(1)}, ${offset[1].toFixed(1)})`;
  }
}