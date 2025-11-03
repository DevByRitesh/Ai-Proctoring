import { Component, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { LucideAngularModule, Plus, X, Trash2 } from 'lucide-angular';

@Component({
  selector: 'app-exam-creator',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, LucideAngularModule],
  template: `
    <div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-lg w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div class="p-6 border-b flex items-center justify-between">
          <h2 class="text-xl font-semibold">Create New Exam</h2>
          <button (click)="close.emit()" class="p-2 hover:bg-gray-100 rounded">
            <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
          </button>
        </div>
        <div class="p-6">
          <form [formGroup]="examForm" (ngSubmit)="onSubmit()" class="space-y-6">
            <div class="space-y-4">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Exam Title</label>
                <input
                  formControlName="title"
                  placeholder="e.g., Mathematics Final Exam"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea
                  formControlName="description"
                  placeholder="Brief description of the exam"
                  rows="3"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                ></textarea>
              </div>

              <div class="grid grid-cols-3 gap-4">
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-1">Duration (minutes)</label>
                  <input
                    type="number"
                    formControlName="duration_minutes"
                    min="1"
                    class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-1">Start Time</label>
                  <input
                    type="datetime-local"
                    formControlName="start_time"
                    class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-1">End Time</label>
                  <input
                    type="datetime-local"
                    formControlName="end_time"
                    class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div class="border-t pt-6">
              <h3 class="font-semibold mb-4">Add Question</h3>
              <div class="space-y-3">
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-1">Question Text</label>
                  <textarea
                    [(ngModel)]="currentQuestion.text"
                    [ngModelOptions]="{standalone: true}"
                    placeholder="Enter your question"
                    rows="2"
                    class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  ></textarea>
                </div>
                <div class="space-y-2">
                  <label class="block text-sm font-medium text-gray-700">Answer Options</label>
                  <input
                    *ngFor="let option of currentQuestion.options; let i = index"
                    [(ngModel)]="currentQuestion.options[i]"
                    [ngModelOptions]="{standalone: true}"
                    [placeholder]="'Option ' + (i + 1)"
                    class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <button
                  type="button"
                  (click)="addQuestion()"
                  class="w-full px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50 flex items-center justify-center gap-2"
                >
                  <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                  Add Question
                </button>
              </div>
            </div>

            <div *ngIf="questions.length > 0" class="border-t pt-6">
              <h3 class="font-semibold mb-4">Questions Added ({{ questions.length }})</h3>
              <div class="space-y-3">
                <div *ngFor="let q of questions; let i = index" class="p-4 bg-gray-50 rounded-lg flex justify-between items-start">
                  <div class="flex-1">
                    <p class="font-medium">{{ i + 1 }}. {{ q.text }}</p>
                    <ul class="mt-2 space-y-1 text-sm text-gray-600">
                      <li *ngFor="let opt of q.options">• {{ opt }}</li>
                    </ul>
                  </div>
                  <button
                    type="button"
                    (click)="removeQuestion(i)"
                    class="p-2 hover:bg-gray-200 rounded"
                  >
                    <lucide-icon [img]="Trash2Icon" class="w-4 h-4 text-red-600"></lucide-icon>
                  </button>
                </div>
              </div>
            </div>

            <div class="flex gap-3 pt-6 border-t">
              <button type="button" (click)="close.emit()" class="flex-1 px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50">
                Cancel
              </button>
              <button 
                type="submit" 
                [disabled]="loading || examForm.invalid"
                class="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md disabled:opacity-50"
              >
                {{ loading ? 'Creating...' : 'Create Exam' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `
})
export class ExamCreatorComponent {
  @Output() close = new EventEmitter<void>();
  @Output() success = new EventEmitter<void>();

  examForm: FormGroup;
  loading = false;
  questions: any[] = [];
  currentQuestion = { text: '', options: ['', '', '', ''] };

  readonly XIcon = X;
  readonly PlusIcon = Plus;
  readonly Trash2Icon = Trash2;

  constructor(
    private fb: FormBuilder,
    private apiService: ApiService,
    private toastService: ToastService
  ) {
    this.examForm = this.fb.group({
      title: ['', Validators.required],
      description: ['', Validators.required],
      duration_minutes: [60, [Validators.required, Validators.min(1)]],
      start_time: ['', Validators.required],
      end_time: ['', Validators.required]
    });
  }

  addQuestion(): void {
    if (!this.currentQuestion.text || this.currentQuestion.options.some(opt => !opt)) {
      this.toastService.error('Please fill in all question fields');
      return;
    }
    this.questions.push({ ...this.currentQuestion });
    this.currentQuestion = { text: '', options: ['', '', '', ''] };
    this.toastService.success('Question added');
  }

  removeQuestion(index: number): void {
    this.questions.splice(index, 1);
  }

  onSubmit(): void {
    if (this.questions.length === 0) {
      this.toastService.error('Please add at least one question');
      return;
    }
    
    if (this.examForm.valid) {
      this.loading = true;
      const examData = { ...this.examForm.value, questions: this.questions };
      
      this.apiService.createExam(examData).subscribe({
        next: () => {
          this.success.emit();
        },
        error: (error) => {
          this.toastService.error('Failed to create exam');
          console.error('Failed to create exam:', error);
          this.loading = false;
        }
      });
    }
  }
}