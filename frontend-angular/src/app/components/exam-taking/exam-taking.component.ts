import { Component, OnInit, OnDestroy, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { Exam, Session } from '../../models/exam.model';
import { User } from '../../models/user.model';
import { LucideAngularModule, Clock, AlertTriangle, Camera, Eye, CameraOff, CheckCircle, XCircle, Play } from 'lucide-angular';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-exam-taking',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  template: `
    <div class="min-h-screen bg-gray-50">
      <!-- Header -->
      <div class="bg-white shadow-sm border-b sticky top-0 z-10">
        <div class="max-w-7xl mx-auto px-8 py-4 flex items-center justify-between">
          <div>
            <h1 class="text-xl font-bold">{{ exam?.title }}</h1>
            <p class="text-sm text-gray-600">Student: {{ user?.full_name }}</p>
          </div>
          <div class="flex items-center gap-4">
            <div class="flex items-center gap-2 px-4 py-2 bg-gray-100 rounded-lg">
              <lucide-icon [img]="ClockIcon" class="w-5 h-5 text-gray-600"></lucide-icon>
              <span class="font-mono text-lg font-bold">{{ formatTime(timeRemaining) }}</span>
            </div>
            <button
              (click)="submitExam()"
              class="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-md"
            >
              Submit Exam
            </button>
          </div>
        </div>
      </div>

      <div *ngIf="reconnectBanner" class="fixed top-0 left-0 right-0 z-50 bg-red-600 text-white p-2 text-center">Reconnecting to backend...</div>
      <div *ngIf="backendDownBanner" class="fixed top-0 left-0 right-0 z-50 bg-black text-white p-2 text-center">Backend unreachable. Please check your network or contact support.</div>

      <div class="max-w-7xl mx-auto px-8 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Main Exam Area -->
        <div class="lg:col-span-2 space-y-6">
          <!-- Camera Setup -->
          <div *ngIf="!cameraEnabled" class="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="AlertTriangleIcon" class="h-4 w-4 text-yellow-600"></lucide-icon>
              <p class="text-yellow-800">Please enable your camera to start the proctored exam.</p>
              <button
                (click)="startCamera()"
                class="ml-4 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-sm flex items-center gap-1"
              >
                <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
                Enable Camera
              </button>
            </div>
          </div>

          <!-- Face Verification -->
          <div *ngIf="cameraEnabled && !faceVerified" class="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="AlertTriangleIcon" class="h-4 w-4 text-yellow-600"></lucide-icon>
              <p class="text-yellow-800">Please verify your identity before starting the exam.</p>
              <button
                (click)="verifyFace()"
                [disabled]="verifyingFace"
                class="ml-4 bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-sm disabled:opacity-50"
              >
                {{ verifyingFace ? 'Verifying...' : 'Verify Face' }}
              </button>
            </div>
          </div>

          <!-- Questions -->
          <div *ngIf="cameraEnabled && faceVerified && hasQuestions()" 
               class="bg-white p-6 rounded-lg shadow">
            <div class="mb-4">
              <span class="text-sm text-gray-600">
                Question {{ currentQuestion + 1 }} of {{ exam?.questions?.length || 0 }}
              </span>
            </div>
            <h3 class="text-xl font-semibold mb-4">
              {{ getCurrentQuestionText() }}
            </h3>
            <div class="space-y-3">
              <label *ngFor="let option of getCurrentQuestionOptions(); let i = index"
                     class="flex items-center p-4 border rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                <input
                  type="radio"
                  [name]="'question-' + currentQuestion"
                  [value]="option"
                  [checked]="answers[currentQuestion] === option"
                  (change)="setAnswer(currentQuestion, option)"
                  class="w-4 h-4 text-blue-600"
                />
                <span class="ml-3">{{ option }}</span>
              </label>
            </div>
            <div class="flex justify-between mt-6">
              <button
                (click)="previousQuestion()"
                [disabled]="currentQuestion === 0"
                class="px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                (click)="nextQuestion()"
                [disabled]="isLastQuestion()"
                class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        <!-- Proctoring Panel -->
        <div class="space-y-6">
          <!-- Video Feed -->
          <div class="bg-white p-4 rounded-lg shadow">
            <h3 class="font-semibold mb-3 flex items-center gap-2">
              <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
              Proctoring Camera
            </h3>
            <div class="mb-3 relative">
              <video
                #videoRef
                autoplay
                playsinline
                muted
                class="w-full rounded-lg bg-black"
              ></video>

              <img *ngIf="annotatedFrame"
                   [src]="annotatedFrame"
                   alt="Proctoring Analysis"
                   class="w-full rounded-lg bg-black mt-3" />

              <video *ngIf="annotatedFrame"
                     #pipVideoRef
                     autoplay
                     playsinline
                     muted
                     class="absolute bottom-2 right-2 w-32 h-24 rounded border-2 border-white shadow-lg bg-black">
              </video>

              <canvas #canvasRef style="display: none"></canvas>
            </div>
            <div class="flex items-center gap-2">
              <span [class]="'w-2 h-2 rounded-full ' + (proctoringStatus === 'active' ? 'bg-green-500 animate-pulse' : 'bg-gray-400')"></span>
              <span class="text-sm">
                {{ proctoringStatus === 'active' ? 'Proctoring Active' : 
                   faceVerified ? 'Ready to Start' : 
                   cameraEnabled ? 'Camera Ready' : 'Camera Inactive' }}
              </span>
            </div>
          </div>

          <!-- Monitoring Status -->
          <div class="bg-white p-4 rounded-lg shadow">
            <h3 class="font-semibold mb-3 flex items-center gap-2">
              <lucide-icon [img]="AlertTriangleIcon" class="w-4 h-4"></lucide-icon>
              Monitoring Status
            </h3>
            <div class="text-center py-4">
              <lucide-icon [img]="CheckCircleIcon" class="w-8 h-8 text-green-500 mx-auto mb-2"></lucide-icon>
              <p class="text-sm text-gray-600">Proctoring system is monitoring your exam</p>
              <p class="text-xs text-gray-500 mt-1">Please remain in view of the camera</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class ExamTakingComponent implements OnInit, OnDestroy {
  @ViewChild('videoRef') videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasRef') canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('pipVideoRef') pipVideoRef?: ElementRef<HTMLVideoElement>;

  exam: Exam | null = null;
  session: Session | null = null;
  user: User | null = null;
  examId: string = '';
  cameraEnabled = false;
  proctoringStatus = 'inactive';
  violations: any[] = [];
  timeRemaining = 0;
  currentQuestion = 0;
  answers: { [key: number]: string } = {};
  annotatedFrame: string | null = null;
  faceVerified = false;
  verifyingFace = false;
  disableFailsafe: boolean = true;
  
  private stream: MediaStream | null = null;
  private ws: WebSocket | null = null;
  private timer: any;
  private frameInterval: any;

  lastFrameSentTime = Date.now();
  lastFrameReceivedTime = Date.now();
  shouldSendFrames = true;

  reconnectDelayMs = 2000;
  maxReconnectDelayMs = 20000;
  minReconnectDelayMs = 2000;
  maxTotalReconnectTimeMs = 90000; // 90 seconds cap for user feedback
  heartbeatIntervalMs = 10000;
  heartbeatTimeoutMs = 15000;
  heartbeatTimer: any = null;
  reconnectBanner = false;
  backendDownBanner = false;
  lastWSMessageTs = Date.now();
  totalReconnectTime = 0;
  autoReconnect = false;

  clearHeartbeat() {
    if (this.heartbeatTimer) { clearTimeout(this.heartbeatTimer); this.heartbeatTimer = null; }
  }
  startHeartbeat() {
    // Disable heartbeat entirely when autoReconnect is false
    if (!this.autoReconnect) return;
    this.clearHeartbeat();
    this.heartbeatTimer = setTimeout(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try { this.ws.send(JSON.stringify({ type: 'heartbeat' })); } catch {}
      }
    }, this.heartbeatIntervalMs);
  }
  checkPongReply() {
    setTimeout(() => {
      if (Date.now() - (this.lastWSMessageTs||0) > this.heartbeatTimeoutMs) {
        // No reply from backend, reconnect
        this.reconnectBanner = true;
        this.shouldReconnect();
      } else {
        this.startHeartbeat();
      }
    }, this.heartbeatTimeoutMs);
  }
  shouldReconnect() {
    // Disable auto-reconnect entirely
    if (!this.autoReconnect) {
      this.reconnectBanner = false;
      this.backendDownBanner = false;
      return;
    }
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
    this.clearHeartbeat();
    if (this.totalReconnectTime >= this.maxTotalReconnectTimeMs) {
      this.backendDownBanner = true;
      this.reconnectBanner = false;
      console.error('Backend is unavailable, user notified.');
      return;
    }
    // Add jitter (+/- 20%)
    const jitter = Math.random() * 0.4 + 0.8; // 0.8 to 1.2
    let delay = Math.min(this.maxReconnectDelayMs, Math.max(this.minReconnectDelayMs, this.reconnectDelayMs * jitter));
    this.totalReconnectTime += delay;
    console.warn(`Attempting to reconnect WebSocket in ${(delay / 1000).toFixed(2)}s, total try time: ${(this.totalReconnectTime/1000).toFixed(2)}s`);
    setTimeout(() => {
      this.reconnectDelayMs = Math.min(this.maxReconnectDelayMs, this.reconnectDelayMs * 1.5); // exponential with cap
      this.startProctoring();
    }, delay);
  }
  frameLoop = () => {
    if (!this.shouldSendFrames) return;
    const now = Date.now();
    if (now - this.lastFrameSentTime > 333) { // ~3 FPS
      this.captureAndAnalyzeFrame();
      this.lastFrameSentTime = now;
    }
    requestAnimationFrame(this.frameLoop);
  }

  readonly ClockIcon = Clock;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly CameraIcon = Camera;
  readonly EyeIcon = Eye;
  readonly CheckCircleIcon = CheckCircle;
  readonly XCircleIcon = XCircle;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthService,
    private apiService: ApiService,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    this.examId = this.route.snapshot.params['examId'];
    this.authService.user$.subscribe(user => this.user = user);
    this.loadExam();
  }

  ngOnDestroy(): void {
    this.cleanup();
  }

  loadExam(): void {
    this.apiService.getExam(this.examId).subscribe({
      next: (exam) => {
        this.exam = exam;
        this.timeRemaining = exam.duration_minutes * 60;
        this.createSession();
      },
      error: (error) => {
        console.error('Failed to load exam:', error);
        this.router.navigate(['/student']);
      }
    });
  }

  createSession(): void {
    if (this.user) {
      this.apiService.createSession({ 
        exam_id: this.examId, 
        student_id: this.user.id 
      }).subscribe({
        next: (session) => {
          this.session = session;
          this.startTimer();
        },
        error: (error) => {
          console.error('Failed to create session:', error);
          this.router.navigate(['/student']);
        }
      });
    }
  }

  startTimer(): void {
    this.timer = setInterval(() => {
      this.timeRemaining--;
      if (this.timeRemaining <= 0) {
        this.submitExam();
      }
    }, 1000);
  }

  async startCamera(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user'
        },
        audio: false
      });
      
      if (this.videoRef?.nativeElement) {
        this.videoRef.nativeElement.srcObject = this.stream;
        this.cameraEnabled = true;
        const videoTrack = this.stream.getVideoTracks()[0];
        console.log('Camera label:', videoTrack.label, 'Settings:', videoTrack.getSettings());
      }
      this.attachStreamToPip();
    } catch (error) {
      this.toastService.error('Camera access denied or not available. Proctoring cannot start.');
      console.error('Camera access denied:', error);
    }
  }

  private attachStreamToPip(): void {
    if (this.stream && this.pipVideoRef?.nativeElement && !this.pipVideoRef.nativeElement.srcObject) {
      this.pipVideoRef.nativeElement.srcObject = this.stream;
    }
  }

  async verifyFace(): Promise<void> {
    if (!this.videoRef?.nativeElement || !this.canvasRef?.nativeElement) return;

    this.verifyingFace = true;
    try {
      const canvas = this.canvasRef.nativeElement;
      const video = this.videoRef.nativeElement;
      const context = canvas.getContext('2d');

      if (!context) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0);

      const imageData = canvas.toDataURL('image/jpeg', 0.8);

      const response = await this.apiService.verifyFace({ image_data: imageData }).toPromise();
      
      if (response?.verified) {
        this.faceVerified = true;
        this.toastService.success('Face verified successfully! Starting exam...');
        setTimeout(() => this.startProctoring(), 1000);
      } else {
        this.toastService.error(`Face verification failed: ${response?.message || 'Unknown error'}`);
      }
    } catch (error: any) {
      this.toastService.error('Face verification failed: ' + (error.error?.detail || error.message));
      console.error('Face verification failed:', error);
    } finally {
      this.verifyingFace = false;
    }
  }

  startProctoring(reconnectDelay?: number): void {
    if (!this.session) return;
    this.proctoringStatus = 'active';
    const wsBase = environment.backendUrl.replace(/^http/, 'ws');
    const wsUrl = `${wsBase}/ws/student/${this.session.id}`;
    if (this.ws) { this.ws.close(); this.ws = null; }
    // Reset backend down status on connect attempt
    this.backendDownBanner = false;
    // Create new socket
    this.ws = new WebSocket(wsUrl);
    this.ws.onopen = () => {
      this.proctoringStatus = 'active';
      console.log('WS connected, proctoring active.');
      this.reconnectBanner = false;
      this.backendDownBanner = false;
      this.startHeartbeat();
      // Start sending frames
      this.shouldSendFrames = true;
      requestAnimationFrame(this.frameLoop);
    };
    this.ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      this.lastWSMessageTs = Date.now();
      this.reconnectDelayMs = this.minReconnectDelayMs;
      this.totalReconnectTime = 0;
      if (data.type === 'pong' || data.type === 'heartbeat_response') { return; }
      if (data.type === 'monitoring_status') {
        if (data.annotated_frame) {
          this.annotatedFrame = `data:image/jpeg;base64,${data.annotated_frame}`;
          setTimeout(() => this.attachStreamToPip());
        }
      } else if (data.type === 'analysis_result') {
        if (data.annotated_frame) {
          this.annotatedFrame = `data:image/jpeg;base64,${data.annotated_frame}`;
          setTimeout(() => this.attachStreamToPip());
        }
      }
    };
    this.ws.onclose = () => {
      this.shouldSendFrames = false;
      // Do not schedule reconnects
      this.reconnectBanner = false;
      this.backendDownBanner = false;
      console.log('WS closed.');
      return;
    };
    this.ws.onerror = (error) => {
      this.shouldSendFrames = false;
      // Do not schedule reconnects
      this.reconnectBanner = false;
      this.backendDownBanner = false;
      console.error('WS error.', error);
      return;
    };
  }

  captureAndAnalyzeFrame(): void {
    if (!this.videoRef?.nativeElement || !this.canvasRef?.nativeElement || !this.session) return;
    
    const video = this.videoRef.nativeElement;
    const canvas = this.canvasRef.nativeElement;
    const context = canvas.getContext('2d');
    
    if (!context) return;
    
    // Downscale to stabilize throughput
    const targetW = 640;
    const targetH = 480;
    canvas.width = targetW;
    canvas.height = targetH;
    context.drawImage(video, 0, 0, targetW, targetH);
    
    // Balanced JPEG quality to prevent socket/back-end saturation
    const frameData = canvas.toDataURL('image/jpeg', 0.85);
    
    // Send frame via WebSocket for real-time analysis
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'frame',
        frame_data: frameData
      }));
    }
  }

  setAnswer(questionIndex: number, answer: string): void {
    this.answers[questionIndex] = answer;
  }

  previousQuestion(): void {
    if (this.currentQuestion > 0) {
      this.currentQuestion--;
    }
  }

  nextQuestion(): void {
    if (this.exam?.questions && this.currentQuestion < this.exam.questions.length - 1) {
      this.currentQuestion++;
    }
  }

  submitExam(): void {
    if (this.session && confirm('Are you sure you want to submit the exam?')) {
      this.apiService.endSession(this.session.id).subscribe({
        next: () => {
          this.cleanup();
          this.toastService.success('Exam submitted successfully!');
          this.router.navigate(['/student']);
        },
        error: (error) => {
          this.toastService.error('Failed to submit exam');
          console.error('Failed to submit exam:', error);
        }
      });
    }
  }

  cleanup(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.frameInterval) clearInterval(this.frameInterval);
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
    }
    if (this.ws) {
      this.ws.close();
    }
  }

  formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  getCurrentQuestionText(): string {
    return this.exam?.questions?.[this.currentQuestion]?.text || 'No question available';
  }

  getCurrentQuestionOptions(): string[] {
    return this.exam?.questions?.[this.currentQuestion]?.options || [];
  }

  isLastQuestion(): boolean {
    return this.currentQuestion === (this.exam?.questions?.length || 0) - 1;
  }

  hasQuestions(): boolean {
    return !!(this.exam?.questions && this.exam.questions.length > 0);
  }

  getSeverityClass(severity: string): string {
    switch (severity) {
      case 'critical': return 'bg-red-50 border-red-500';
      case 'high': return 'bg-orange-50 border-orange-500';
      case 'medium': return 'bg-yellow-50 border-yellow-500';
      default: return 'bg-blue-50 border-blue-500';
    }
  }

  // No-op failsafe monitor to avoid auto-resets
  private failsafeMonitor = () => {
    if (this.disableFailsafe) return;
    // original logic intentionally disabled
  };
}