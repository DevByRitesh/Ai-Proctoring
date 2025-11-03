import { Component, ElementRef, ViewChild, Output, EventEmitter, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { User } from '../../models/user.model';
import { LucideAngularModule, Camera, User as UserIcon, CheckCircle, AlertCircle } from 'lucide-angular';

@Component({
  selector: 'app-face-registration',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
      <div class="text-center mb-6">
        <lucide-icon [img]="UserIcon" class="mx-auto h-12 w-12 text-blue-600 mb-4"></lucide-icon>
        <h2 class="text-2xl font-bold text-gray-900">Face Registration</h2>
        <p class="text-gray-600 mt-2">
          Auto-capture 40 face samples for high-accuracy face verification
        </p>
      </div>

      <div class="space-y-6">
        <!-- Camera View -->
        <div class="relative bg-gray-100 rounded-lg overflow-hidden">
          <video
            #videoRef
            autoplay
            playsinline
            muted
            class="w-full h-64 object-cover"
          ></video>
          <canvas #canvasRef class="hidden"></canvas>
          
          <!-- Overlay for face detection guide -->
          <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div class="w-48 h-48 border-2 border-blue-500 border-dashed rounded-full opacity-50"></div>
          </div>
        </div>

        <!-- Progress -->
        <div class="bg-gray-50 p-4 rounded-lg">
          <div class="flex justify-between items-center mb-2">
            <span class="text-sm font-medium text-gray-700">
              Progress: {{ currentSample }}/{{ totalSamples }} samples
            </span>
            <span *ngIf="countdown > 0" class="text-lg font-bold text-blue-600">
              Starting in {{ countdown }}...
            </span>
          </div>
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div 
              class="bg-blue-600 h-2 rounded-full transition-all duration-300"
              [style.width.%]="(currentSample / totalSamples) * 100"
            ></div>
          </div>
        </div>

        <!-- Status -->
        <div *ngIf="currentSample > 0" class="bg-green-50 p-4 rounded-lg">
          <div class="flex items-center text-green-800">
            <lucide-icon [img]="CheckCircleIcon" class="w-5 h-5 mr-2"></lucide-icon>
            <span class="font-medium">
              {{ currentSample >= totalSamples ? 'All samples captured!' : 'Capturing samples: ' + currentSample + '/' + totalSamples }}
            </span>
          </div>
        </div>

        <!-- Instructions -->
        <div class="bg-blue-50 p-4 rounded-lg">
          <h3 class="font-medium text-blue-900 mb-2">Instructions:</h3>
          <ul class="text-sm text-blue-800 space-y-1">
            <li>• Position your face within the circle</li>
            <li>• Look directly at the camera</li>
            <li>• Ensure good lighting</li>
            <li>• Move your head slightly during capture for better accuracy</li>
            <li>• Auto-capture will take {{ totalSamples }} samples in ~10 seconds</li>
          </ul>
        </div>

        <!-- Action Buttons -->
        <div class="flex gap-4">
          <button *ngIf="currentSample < totalSamples"
                  (click)="startAutoCapture()"
                  [disabled]="isAutoCapturing"
                  class="flex-1 bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center">
            <lucide-icon [img]="CameraIcon" class="w-5 h-5 mr-2"></lucide-icon>
            {{ isAutoCapturing ? 'Auto-Capturing...' : 'Start Auto-Capture (' + totalSamples + ' samples)' }}
          </button>
          
          <button *ngIf="currentSample >= totalSamples"
                  (click)="completeRegistration()"
                  [disabled]="isTraining"
                  class="flex-1 bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center">
            {{ isTraining ? 'Completing...' : 'Complete Registration' }}
          </button>
        </div>

        <!-- Status Message -->
        <div *ngIf="message" 
             [class]="'p-4 rounded-lg flex items-center ' + (message.includes('Error') || message.includes('failed') ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800')">
          <lucide-icon [img]="message.includes('Error') || message.includes('failed') ? AlertCircleIcon : CheckCircleIcon" 
                       class="w-5 h-5 mr-2 flex-shrink-0"></lucide-icon>
          {{ message }}
        </div>
      </div>
    </div>
  `
})
export class FaceRegistrationComponent implements OnDestroy {
  @ViewChild('videoRef') videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasRef') canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() complete = new EventEmitter<void>();

  user: User | null = null;
  currentSample = 0;
  totalSamples = 40;
  isAutoCapturing = false;
  isTraining = false;
  message = '';
  stream: MediaStream | null = null;
  countdown = 0;

  readonly UserIcon = UserIcon;
  readonly CameraIcon = Camera;
  readonly CheckCircleIcon = CheckCircle;
  readonly AlertCircleIcon = AlertCircle;

  constructor(
    private authService: AuthService,
    private apiService: ApiService,
    private toastService: ToastService
  ) {
    this.authService.user$.subscribe(user => this.user = user);
  }

  ngAfterViewInit(): void {
    this.startCamera();
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  async startCamera(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 640, height: 480 } 
      });
      if (this.videoRef?.nativeElement) {
        this.videoRef.nativeElement.srcObject = this.stream;
      }
    } catch (error: any) {
      this.message = 'Error accessing camera: ' + error.message;
    }
  }

  stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  async startAutoCapture(): Promise<void> {
    try {
      this.isAutoCapturing = true;
      this.message = 'Starting auto-capture in 3 seconds...';
      
      // Countdown
      for (let i = 3; i > 0; i--) {
        this.countdown = i;
        await this.delay(1000);
      }
      this.countdown = 0;
      
      this.message = 'Capturing samples... Look at camera and move head slightly';
      
      // Auto capture samples
      for (let i = 1; i <= this.totalSamples; i++) {
        if (!this.videoRef?.nativeElement || !this.canvasRef?.nativeElement) break;
        
        const canvas = this.canvasRef.nativeElement;
        const video = this.videoRef.nativeElement;
        const context = canvas.getContext('2d');
        
        if (!context) break;
        
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0);
        
        const imageData = canvas.toDataURL('image/jpeg', 0.8);
        
        try {
          await this.apiService.addFaceSample({
            image_data: imageData,
            sample_number: i
          }).toPromise();
          
          this.currentSample = i;
          this.message = `Captured ${i}/${this.totalSamples} samples...`;
          
          // Wait between captures
          await this.delay(200);
        } catch (error: any) {
          this.message = `Error at sample ${i}: ${error.error?.detail || error.message}`;
          break;
        }
      }
      
      if (this.currentSample >= this.totalSamples) {
        this.message = `All ${this.totalSamples} samples captured successfully!`;
      }
    } catch (error: any) {
      this.message = 'Auto-capture failed: ' + error.message;
    } finally {
      this.isAutoCapturing = false;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async completeRegistration(): Promise<void> {
    try {
      this.isTraining = true;
      this.message = 'Completing face registration...';
      
      // Complete registration - admin will train model later
      this.message = 'Face samples saved successfully! An administrator will activate face recognition for your account.';
      this.toastService.success('Face registration completed! Waiting for admin approval.');
      
      setTimeout(() => {
        this.complete.emit();
      }, 2000);
    } catch (error: any) {
      this.message = 'Error completing registration: ' + (error.error?.detail || error.message);
    } finally {
      this.isTraining = false;
    }
  }
}