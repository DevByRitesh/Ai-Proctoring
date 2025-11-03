import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { examAPI, sessionAPI, faceAPI } from '@/utils/api';
import { toast } from 'sonner';
import { Camera, CameraOff, AlertTriangle, Clock, CheckCircle, XCircle } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
// Remove trailing slash to prevent double slashes
const cleanBackendUrl = BACKEND_URL.replace(/\/$/, '');

const ExamTaking = () => {
  const { examId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const wsRef = useRef(null);
  const frameIntervalRef = useRef(null);
  
  const [exam, setExam] = useState(null);
  const [session, setSession] = useState(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [proctoringStatus, setProctoringStatus] = useState('inactive');
  const [violations, setViolations] = useState([]);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [answers, setAnswers] = useState({});
  const [annotatedFrame, setAnnotatedFrame] = useState(null);
  const [proctoringMetrics, setProctoringMetrics] = useState({});
  const [faceVerified, setFaceVerified] = useState(false);
  const [verifyingFace, setVerifyingFace] = useState(false);

  useEffect(() => {
    loadExam();
    return () => {
      cleanup();
    };
  }, [examId]);

  useEffect(() => {
    if (exam && session && timeRemaining > 0) {
      const timer = setInterval(() => {
        setTimeRemaining(prev => {
          if (prev <= 1) {
            handleSubmitExam();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [exam, session, timeRemaining]);

  const loadExam = async () => {
    try {
      const examRes = await examAPI.getById(examId);
      setExam(examRes.data);
      setTimeRemaining(examRes.data.duration_minutes * 60);
      
      const sessionRes = await sessionAPI.create({ 
        exam_id: examId, 
        student_id: user.id 
      });
      setSession(sessionRes.data);
    } catch (error) {
      toast.error('Failed to load exam');
      navigate('/student');
    }
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false
      });
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        setCameraEnabled(true);
      }
    } catch (error) {
      toast.error('Camera access denied. Proctoring cannot start.');
      console.error('Camera error:', error);
    }
  };

  const verifyFace = async () => {
    if (!videoRef.current || !canvasRef.current) return;

    setVerifyingFace(true);
    try {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const context = canvas.getContext('2d');

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0);

      const imageData = canvas.toDataURL('image/jpeg', 0.8);

      const response = await faceAPI.verify({ image_data: imageData });
      
      if (response.data.verified) {
        setFaceVerified(true);
        toast.success('Face verified successfully! Starting exam...');
        setTimeout(() => {
          startProctoring();
        }, 1000);
      } else {
        toast.error(`Face verification failed: ${response.data.message}`);
      }
    } catch (error) {
      toast.error('Face verification failed: ' + (error.response?.data?.detail || error.message));
    } finally {
      setVerifyingFace(false);
    }
  };

  const startProctoring = () => {
    if (!session) return;
    
    setProctoringStatus('active');
    console.log('Starting proctoring for session:', session.id);
    
    // Connect to WebSocket for real-time proctoring
    const wsUrl = `ws://localhost:8000/ws/${session.id}`;
    wsRef.current = new WebSocket(wsUrl);
    
    wsRef.current.onopen = () => {
      console.log('WebSocket connected for proctoring');
      toast.success('Proctoring started successfully!');
    };
    
    wsRef.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'monitoring_status') {
        // Show only person bounding box, no violation alerts
        if (data.annotated_frame) {
          setAnnotatedFrame(data.annotated_frame);
        }
        // Clean interface - no violation notifications to student
      } else if (data.type === 'analysis_result') {
        // Legacy support
        if (data.annotated_frame) {
          setAnnotatedFrame(data.annotated_frame);
        }
      } else if (data.type === 'status_update') {
        if (data.annotated_frame) {
          setAnnotatedFrame(data.annotated_frame);
        }
      }
    };
    
    wsRef.current.onerror = (error) => {
      console.error('WebSocket error:', error);
      toast.error('Proctoring connection failed');
    };
    
    // Start sending frames for analysis
    frameIntervalRef.current = setInterval(() => {
      captureAndSendFrame();
    }, 2000); // Send frame every 2 seconds
  };

  const captureAndSendFrame = () => {
    if (!videoRef.current || !canvasRef.current || !session || !wsRef.current) return;
    
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    const frameData = canvas.toDataURL('image/jpeg', 0.7);
    
    // Send frame via WebSocket for real-time analysis
    if (wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: "frame",
        frame_data: frameData
      }));
    }
  };

  const handleSubmitExam = async () => {
    try {
      await sessionAPI.end(session.id);
      cleanup();
      toast.success('Exam submitted successfully!');
      navigate('/student');
    } catch (error) {
      toast.error('Failed to submit exam');
    }
  };

  const cleanup = () => {
    if (frameIntervalRef.current) {
      clearInterval(frameIntervalRef.current);
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
    }
    if (wsRef.current) {
      wsRef.current.close();
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!exam || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold" data-testid="exam-title">{exam.title}</h1>
            <p className="text-sm text-gray-600">Student: {user?.full_name}</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-4 py-2 bg-gray-100 rounded-lg">
              <Clock className="w-5 h-5 text-gray-600" />
              <span className="font-mono text-lg font-bold" data-testid="timer">
                {formatTime(timeRemaining)}
              </span>
            </div>
            <Button
              onClick={handleSubmitExam}
              variant="destructive"
              data-testid="submit-exam-button"
            >
              Submit Exam
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-8 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Exam Area */}
        <div className="lg:col-span-2 space-y-6">
          {/* Camera Setup */}
          {!cameraEnabled && (
            <Alert data-testid="camera-setup-alert">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Please enable your camera to start the proctored exam.
                <Button
                  onClick={startCamera}
                  className="ml-4 bg-blue-600 hover:bg-blue-700"
                  size="sm"
                  data-testid="enable-camera-button"
                >
                  <Camera className="w-4 h-4 mr-2" /> Enable Camera
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* Face Verification */}
          {cameraEnabled && !faceVerified && (
            <Alert data-testid="face-verification-alert">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Please verify your identity before starting the exam.
                <Button
                  onClick={verifyFace}
                  disabled={verifyingFace}
                  className="ml-4 bg-green-600 hover:bg-green-700"
                  size="sm"
                  data-testid="verify-face-button"
                >
                  {verifyingFace ? 'Verifying...' : 'Verify Face'}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* Questions */}
          {cameraEnabled && faceVerified && exam.questions && exam.questions.length > 0 && (
            <Card data-testid="question-card">
              <CardContent className="p-6">
                <div className="mb-4">
                  <span className="text-sm text-gray-600" data-testid="question-number">
                    Question {currentQuestion + 1} of {exam.questions.length}
                  </span>
                </div>
                <h3 className="text-xl font-semibold mb-4" data-testid="question-text">
                  {exam.questions[currentQuestion]?.text || 'No question available'}
                </h3>
                <div className="space-y-3">
                  {exam.questions[currentQuestion]?.options?.map((option, idx) => (
                    <label
                      key={idx}
                      className="flex items-center p-4 border rounded-lg cursor-pointer hover:bg-gray-50 transition-colors"
                      data-testid={`option-${idx}`}
                    >
                      <input
                        type="radio"
                        name={`question-${currentQuestion}`}
                        value={option}
                        checked={answers[currentQuestion] === option}
                        onChange={(e) => setAnswers({...answers, [currentQuestion]: e.target.value})}
                        className="w-4 h-4 text-blue-600"
                      />
                      <span className="ml-3">{option}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-between mt-6">
                  <Button
                    onClick={() => setCurrentQuestion(prev => Math.max(0, prev - 1))}
                    disabled={currentQuestion === 0}
                    variant="outline"
                    data-testid="previous-question-button"
                  >
                    Previous
                  </Button>
                  <Button
                    onClick={() => setCurrentQuestion(prev => Math.min(exam.questions.length - 1, prev + 1))}
                    disabled={currentQuestion === exam.questions.length - 1}
                    data-testid="next-question-button"
                  >
                    Next
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Proctoring Panel */}
        <div className="space-y-6">
          {/* Video Feed */}
          <Card>
            <CardContent className="p-4">
              <h3 className="font-semibold mb-3 flex items-center gap-2">
                <Camera className="w-4 h-4" />
                Proctoring Camera
              </h3>
              <div className="video-container mb-3" data-testid="video-feed">
                {annotatedFrame ? (
                  <img
                    src={annotatedFrame}
                    alt="Proctoring Analysis"
                    className="w-full rounded-lg bg-black"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full rounded-lg bg-black"
                  />
                )}
                <canvas ref={canvasRef} style={{ display: 'none' }} />
              </div>
              <div className="flex items-center gap-2">
                <span className={`status-dot ${proctoringStatus === 'active' ? 'status-active' : 'bg-gray-400'}`}></span>
                <span className="text-sm" data-testid="proctoring-status">
                  {proctoringStatus === 'active' ? 'Proctoring Active' : 
                   faceVerified ? 'Ready to Start' : 
                   cameraEnabled ? 'Camera Ready' : 'Camera Inactive'}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Violations */}
          <Card>
            <CardContent className="p-4">
              <h3 className="font-semibold mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Violations Log
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto" data-testid="violations-list">
                {violations.length === 0 ? (
                  <div className="text-center py-4">
                    <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-2" />
                    <p className="text-sm text-gray-600" data-testid="no-violations-message">No violations detected</p>
                  </div>
                ) : (
                  violations.map((violation, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg border-l-4 ${
                        violation.severity === 'critical' ? 'bg-red-50 border-red-500' :
                        violation.severity === 'high' ? 'bg-orange-50 border-orange-500' :
                        violation.severity === 'medium' ? 'bg-yellow-50 border-yellow-500' :
                        'bg-blue-50 border-blue-500'
                      }`}
                      data-testid={`violation-${idx}`}
                    >
                      <div className="flex items-start gap-2">
                        <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                        <div className="flex-1">
                          <p className="text-sm font-medium" data-testid={`violation-description-${idx}`}>
                            {violation.description}
                          </p>
                          <p className="text-xs text-gray-600 mt-1" data-testid={`violation-severity-${idx}`}>
                            Severity: {violation.severity}
                          </p>
                          {violation.speech_metrics && Object.keys(violation.speech_metrics).length > 0 && (
                            <div className="text-xs text-gray-500 mt-1">
                              <p>MAR Outer: {violation.speech_metrics.mar_outer?.toFixed(3)}</p>
                              <p>MAR Inner: {violation.speech_metrics.mar_inner?.toFixed(3)}</p>
                              <p>Lip Distance: {violation.speech_metrics.lip_distance?.toFixed(1)}px</p>
                            </div>
                          )}
                          {violation.gaze_metrics && Object.keys(violation.gaze_metrics).length > 0 && (
                            <div className="text-xs text-gray-500 mt-1">
                              <p>Gaze Offset: L:{violation.gaze_metrics.left_offset?.[0]?.toFixed(2)} R:{violation.gaze_metrics.right_offset?.[0]?.toFixed(2)}</p>
                            </div>
                          )}
                          {violation.head_metrics && Object.keys(violation.head_metrics).length > 0 && (
                            <div className="text-xs text-gray-500 mt-1">
                              <p>Head Movement Std: {violation.head_metrics.yaw_std?.toFixed(2)}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ExamTaking;