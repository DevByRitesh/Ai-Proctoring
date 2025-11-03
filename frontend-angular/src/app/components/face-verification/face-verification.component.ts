import { Component, ElementRef, ViewChild, Output, EventEmitter, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { LucideAngularModule, Camera, Shield, CheckCircle, AlertCircle } from 'lucide-angular';

@Component({
  selector: 'app-face-verification',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
      <div class="text-center mb-6">
        <lucide-icon [img]="ShieldIcon" class="mx-auto h-12 w-12 text-blue-600 mb-4"></lucide-icon>
        <h2 class="text-2xl font-bold text-gray-900">Face Verification</h2>
        <p class="text-gray-600 mt-2">Complete liveness challenge to verify your identity</p>
      </div>

      <div class="space-y-6">
        <!-- Camera View -->
        <div class="relative bg-gray-100 rounded-lg overflow-hidden">
          <video #videoRef autoplay playsinline muted class="w-full h-64 object-cover"></video>
          <canvas #canvasRef class="hidden"></canvas>
          
          <!-- Challenge Instruction Overlay -->
          <div *ngIf="challengeInstruction" 
               class="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50">
            <div class="text-white text-center p-4">
              <h3 class="text-xl font-bold mb-2">{{ challengeInstruction }}</h3>
              <div *ngIf="challengeProgress > 0" class="w-48 bg-gray-200 rounded-full h-2 mx-auto">
                <div class="bg-blue-600 h-2 rounded-full transition-all duration-300"
                     [style.width.%]="challengeProgress * 100"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- Status -->
        <div *ngIf="message" 
             [class]="'p-4 rounded-lg flex items-center ' + (isError ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800')">
          <lucide-icon [img]="isError ? AlertCircleIcon : CheckCircleIcon" 
                       class="w-5 h-5 mr-2 flex-shrink-0"></lucide-icon>
          {{ message }}
        </div>

        <!-- Action Button -->
        <div class="flex gap-4">
          <button *ngIf="!challengeActive && !verified"
                  (click)="startVerification()"
                  [disabled]="isProcessing"
                  class="flex-1 bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center">
            <lucide-icon [img]="CameraIcon" class="w-5 h-5 mr-2"></lucide-icon>
            {{ isProcessing ? 'Starting...' : 'Start Verification' }}
          </button>
          
          <button *ngIf="verified"
                  (click)="complete.emit()"
                  class="flex-1 bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 flex items-center justify-center">
            <lucide-icon [img]="CheckCircleIcon" class="w-5 h-5 mr-2"></lucide-icon>
            Verification Complete
          </button>
        </div>
      </div>
    </div>
  `
})
export class FaceVerificationComponent implements OnDestroy {
  @ViewChild('videoRef') videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasRef') canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() complete = new EventEmitter<boolean>();

  challengeActive = false;
  challengeInstruction = '';
  challengeProgress = 0;
  isProcessing = false;
  verified = false;
  message = '';
  isError = false;
  stream: MediaStream | null = null;
  challengeInterval: any;

  readonly ShieldIcon = Shield;
  readonly CameraIcon = Camera;
  readonly CheckCircleIcon = CheckCircle;
  readonly AlertCircleIcon = AlertCircle;

  constructor(
    private apiService: ApiService,
    private toastService: ToastService
  ) {}

  ngAfterViewInit(): void {
    this.startCamera();
  }

  ngOnDestroy(): void {
    this.stopCamera();
    if (this.challengeInterval) {
      clearInterval(this.challengeInterval);
    }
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
      this.setError('Error accessing camera: ' + error.message);
    }
  }

  stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  async startVerification(): Promise<void> {
    try {
      this.isProcessing = true;
      this.setMessage('Starting liveness challenge...', false);

      const challengeResponse = await this.apiService.startLivenessChallenge().toPromise();
      
      this.challengeActive = true;
      this.challengeInstruction = challengeResponse.instruction;
      this.challengeProgress = 0;
      
      this.challengeInterval = setInterval(() => {
        this.processChallengeFrame();
      }, 200);

    } catch (error: any) {
      this.setError('Error starting challenge: ' + (error.error?.detail || error.message));
    } finally {
      this.isProcessing = false;
    }
  }

  async processChallengeFrame(): Promise<void> {
    if (!this.challengeActive || !this.videoRef?.nativeElement || !this.canvasRef?.nativeElement) {
      return;
    }

    const canvas = this.canvasRef.nativeElement;
    const video = this.videoRef.nativeElement;
    const context = canvas.getContext('2d');

    if (!context) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0);

    const imageData = canvas.toDataURL('image/jpeg', 0.8);

    try {
      const response = await this.apiService.processChallengeFrame({
        image_data: imageData
      }).toPromise();

      if (response.status === 'collecting') {
        this.challengeInstruction = response.instruction;
        this.challengeProgress = response.progress;
      } else if (response.status === 'passed') {
        this.challengeActive = false;
        clearInterval(this.challengeInterval);
        this.challengeInstruction = '';
        this.challengeProgress = 0;
        
        await this.verifyFace(imageData);
      } else if (response.status === 'failed') {
        this.challengeActive = false;
        clearInterval(this.challengeInterval);
        this.setError('Liveness challenge failed: ' + response.reason);
      }
    } catch (error: any) {
      this.setError('Challenge processing error: ' + (error.error?.detail || error.message));
    }
  }

  async verifyFace(imageData: string): Promise<void> {
    try {
      this.setMessage('Verifying face...', false);
      
      const response = await this.apiService.verifyFaceAfterChallenge({
        image_data: imageData
      }).toPromise();

      if (response.verified) {
        this.verified = true;
        this.setMessage('Face verification successful!', false);
        this.toastService.success('Face verification completed successfully!');
      } else {
        this.setError('Face verification failed: ' + response.message);
      }
    } catch (error: any) {
      this.setError('Verification error: ' + (error.error?.detail || error.message));
    }
  }

  private setMessage(message: string, isError: boolean): void {
    this.message = message;
    this.isError = isError;
  }

  private setError(message: string): void {
    this.setMessage(message, true);
    this.challengeActive = false;
    if (this.challengeInterval) {
      clearInterval(this.challengeInterval);
    }
  }
}