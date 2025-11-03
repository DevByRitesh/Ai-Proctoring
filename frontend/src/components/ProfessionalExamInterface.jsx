import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { examAPI, sessionAPI, faceAPI } from '@/utils/api';
import { toast } from 'sonner';
import { 
  Camera, 
  CameraOff, 
  AlertTriangle, 
  Clock, 
  CheckCircle, 
  XCircle, 
  Shield, 
  Eye,
  Users,
  Phone,
  Volume2,
  Activity,
  Wifi,
  WifiOff
} from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
const WS_URL = BACKEND_URL.replace('http', 'ws');

const ProfessionalExamInterface = () => {
  const { examId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  
  // Refs
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const wsRef = useRef(null);
  const frameIntervalRef = useRef(null);
  
  // State
  const [exam, setExam] = useState(null);
  const [session, setSession] = useState(null);
  const [examState, setExamState] = useState('initializing'); // initializing, camera_setup, face_verification, active, completed
  const [cameraStatus, setCameraStatus] = useState('inactive');
  const [proctoringStatus, setProctoringStatus] = useState('inactive');
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  
  // Exam data
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [answers, setAnswers] = useState({});
  const [examProgress, setExamProgress] = useState(0);
  
  // Proctoring data
  const [violations, setViolations] = useState([]);
  const [violationStats, setViolationStats] = useState({
    total: 0,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0
  });
  const [annotatedFrame, setAnnotatedFrame] = useState(null);
  const [aiMetrics, setAiMetrics] = useState({
    framesAnalyzed: 0,
    averageConfidence: 0,
    lastAnalysis: null
  });
  
  // UI state
  const [verifyingFace, setVerifyingFace] = useState(false);
  const [showViolationDetails, setShowViolationDetails] = useState(false);

  // Initialize exam
  useEffect(() => {
    loadExam();
    return () => cleanup();
  }, [examId]);

  // Timer effect
  useEffect(() => {
    if (exam && session && timeRemaining > 0 && examState === 'active') {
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
  }, [exam, session, timeRemaining, examState]);

  // Update exam progress
  useEffect(() => {
    if (exam?.questions) {
      const answeredCount = Object.keys(answers).length;
      const progress = (answeredCount / exam.questions.length) * 100;
      setExamProgress(progress);
    }
  }, [answers, exam]);

  const loadExam = async () => {
    try {
      setExamState('initializing');
      
      const examRes = await examAPI.getById(examId);
      setExam(examRes.data);
      setTimeRemaining(examRes.data.duration_minutes * 60);
      
      const sessionRes = await sessionAPI.create({ 
        exam_id: examId, 
        student_id: user.id 
      });
      setSession(sessionRes.data);
      
      setExamState('camera_setup');
      toast.success('Exam loaded successfully');
    } catch (error) {
      toast.error('Failed to load exam');
      navigate('/student');
    }
  };

  const startCamera = async () => {
    try {
      setCameraStatus('initializing');
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 }
        },
        audio: false
      });
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        setCameraStatus('active');
        setExamState('face_verification');
        toast.success('Camera activated successfully');
      }
    } catch (error) {
      setCameraStatus('error');
      toast.error('Camera access denied. Please enable camera permissions.');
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
    
    setExamState('active');
    setProctoringStatus('active');
    
    // Connect to WebSocket
    const wsUrl = `${WS_URL}/ws/student/${session.id}`;
    wsRef.current = new WebSocket(wsUrl);
    
    wsRef.current.onopen = () => {
      setConnectionStatus('connected');
      toast.success('Proctoring started successfully!');
      
      // Send heartbeat every 30 seconds
      setInterval(() => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'heartbeat' }));
        }
      }, 30000);
    };
    
    wsRef.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleWebSocketMessage(data);
    };
    
    wsRef.current.onerror = (error) => {
      setConnectionStatus('error');
      toast.error('Proctoring connection failed');
      console.error('WebSocket error:', error);
    };
    
    wsRef.current.onclose = () => {
      setConnectionStatus('disconnected');
      toast.warning('Proctoring connection lost');
    };
    
    // Start frame analysis
    frameIntervalRef.current = setInterval(() => {
      captureAndAnalyzeFrame();
    }, 2000);
  };

  const handleWebSocketMessage = (data) => {
    switch (data.type) {
      case 'monitoring_status':
        // Update monitoring status and show person bounding box
        setAiMetrics(prev => ({
          ...prev,
          framesAnalyzed: prev.framesAnalyzed + 1,
          lastAnalysis: new Date().toISOString()
        }));
        
        if (data.annotated_frame) {
          setAnnotatedFrame(`data:image/jpeg;base64,${data.annotated_frame}`);
        }
        
        // No violation alerts shown to student - clean interface
        break;
        
      case 'analysis_result':
        // Legacy support - handle old message format
        setAiMetrics(prev => ({
          ...prev,
          framesAnalyzed: prev.framesAnalyzed + 1,
          lastAnalysis: new Date().toISOString()
        }));
        
        if (data.annotated_frame) {
          setAnnotatedFrame(`data:image/jpeg;base64,${data.annotated_frame}`);
        }
        break;
        
      case 'violation_detected':
        processViolations(data.violations);
        break;
        
      case 'system_message':
        toast(data.message, { 
          variant: data.severity === 'error' ? 'destructive' : 'default' 
        });
        break;
        
      case 'heartbeat_response':
        // Connection is healthy
        break;
        
      default:
        console.log('Unknown WebSocket message:', data);
    }
  };

  const processViolations = (newViolations) => {
    setViolations(prev => {
      const updated = [...newViolations, ...prev].slice(0, 20); // Keep last 20 violations
      
      // Update violation statistics
      const stats = { total: 0, critical: 0, high: 0, medium: 0, low: 0 };
      updated.forEach(v => {
        stats.total++;
        stats[v.severity] = (stats[v.severity] || 0) + 1;
      });
      setViolationStats(stats);
      
      // Show toast for high severity violations
      newViolations.forEach(violation => {
        if (violation.severity === 'critical' || violation.severity === 'high') {
          toast.error(`Violation: ${violation.description}`, {
            duration: 5000
          });
        }
      });
      
      return updated;
    });
  };

  const captureAndAnalyzeFrame = () => {
    if (!videoRef.current || !canvasRef.current || !session || !wsRef.current) return;
    
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    const frameData = canvas.toDataURL('image/jpeg', 0.7);
    
    if (wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'frame',
        frame_data: frameData
      }));
    }
  };

  const handleSubmitExam = async () => {
    try {
      // Submit answers
      await sessionAPI.submitAnswers(session.id, answers);
      await sessionAPI.end(session.id);
      
      cleanup();
      setExamState('completed');
      toast.success('Exam submitted successfully!');
      
      setTimeout(() => {
        navigate('/student');
      }, 3000);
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

  const getSeverityColor = (severity) => {
    const colors = {
      low: 'bg-blue-100 text-blue-800 border-blue-200',
      medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      high: 'bg-orange-100 text-orange-800 border-orange-200',
      critical: 'bg-red-100 text-red-800 border-red-200'
    };
    return colors[severity] || colors.medium;
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'active': return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'error': return <XCircle className="w-4 h-4 text-red-500" />;
      case 'initializing': return <Activity className="w-4 h-4 text-blue-500 animate-spin" />;
      default: return <AlertTriangle className="w-4 h-4 text-gray-400" />;
    }
  };

  if (!exam || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <Card className="w-96">
          <CardContent className="flex items-center justify-center p-8">
            <Activity className="w-8 h-8 animate-spin text-blue-600 mr-3" />
            <span className="text-lg font-medium">Loading exam...</span>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white shadow-lg border-b sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Shield className="w-8 h-8 text-blue-600" />
              <div>
                <h1 className="text-xl font-bold text-gray-900">{exam.title}</h1>
                <p className="text-sm text-gray-600">Student: {user?.full_name}</p>
              </div>
            </div>
            
            <div className="flex items-center space-x-6">
              {/* Connection Status */}
              <div className="flex items-center space-x-2">
                {connectionStatus === 'connected' ? (
                  <Wifi className="w-5 h-5 text-green-500" />
                ) : (
                  <WifiOff className="w-5 h-5 text-red-500" />
                )}
                <span className="text-sm font-medium capitalize">{connectionStatus}</span>
              </div>
              
              {/* Timer */}
              <div className="flex items-center space-x-2 px-4 py-2 bg-gray-100 rounded-lg">
                <Clock className="w-5 h-5 text-gray-600" />
                <span className="font-mono text-lg font-bold text-gray-900">
                  {formatTime(timeRemaining)}
                </span>
              </div>
              
              {/* Submit Button */}
              <Button
                onClick={handleSubmitExam}
                variant="destructive"
                disabled={examState !== 'active'}
                className="font-semibold"
              >
                Submit Exam
              </Button>
            </div>
          </div>
          
          {/* Progress Bar */}
          {examState === 'active' && (
            <div className="mt-4">
              <div className="flex justify-between text-sm text-gray-600 mb-2">
                <span>Progress: {Math.round(examProgress)}%</span>
                <span>{Object.keys(answers).length} of {exam.questions?.length || 0} answered</span>
              </div>
              <Progress value={examProgress} className="h-2" />
            </div>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Setup Phases */}
          {examState === 'camera_setup' && (
            <Card className="border-blue-200 bg-blue-50">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Camera className="w-5 h-5" />
                  <span>Camera Setup Required</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-700 mb-4">
                  Please enable your camera to start the proctored exam. Your camera will be used to monitor exam integrity.
                </p>
                <Button
                  onClick={startCamera}
                  disabled={cameraStatus === 'initializing'}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  {cameraStatus === 'initializing' ? (
                    <>
                      <Activity className="w-4 h-4 mr-2 animate-spin" />
                      Initializing Camera...
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4 mr-2" />
                      Enable Camera
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          )}

          {examState === 'face_verification' && (
            <Card className="border-green-200 bg-green-50">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Eye className="w-5 h-5" />
                  <span>Identity Verification</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-700 mb-4">
                  Please verify your identity before starting the exam. Look directly at the camera and click verify.
                </p>
                <Button
                  onClick={verifyFace}
                  disabled={verifyingFace}
                  className="bg-green-600 hover:bg-green-700"
                >
                  {verifyingFace ? (
                    <>
                      <Activity className="w-4 h-4 mr-2 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4 mr-2" />
                      Verify Identity
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Questions */}
          {examState === 'active' && exam.questions && exam.questions.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>
                    Question {currentQuestion + 1} of {exam.questions.length}
                  </CardTitle>
                  <Badge variant="outline">
                    {answers[currentQuestion] ? 'Answered' : 'Not Answered'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <h3 className="text-xl font-semibold mb-6 text-gray-900">
                  {exam.questions[currentQuestion]?.text || 'No question available'}
                </h3>
                
                <div className="space-y-4">
                  {exam.questions[currentQuestion]?.options?.map((option, idx) => (
                    <label
                      key={idx}
                      className="flex items-center p-4 border-2 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors"
                    >
                      <input
                        type="radio"
                        name={`question-${currentQuestion}`}
                        value={option}
                        checked={answers[currentQuestion] === option}
                        onChange={(e) => setAnswers({...answers, [currentQuestion]: e.target.value})}
                        className="w-4 h-4 text-blue-600 mr-4"
                      />
                      <span className="text-gray-900">{option}</span>
                    </label>
                  ))}
                </div>
                
                <div className="flex justify-between mt-8">
                  <Button
                    onClick={() => setCurrentQuestion(prev => Math.max(0, prev - 1))}
                    disabled={currentQuestion === 0}
                    variant="outline"
                  >
                    Previous
                  </Button>
                  <Button
                    onClick={() => setCurrentQuestion(prev => Math.min(exam.questions.length - 1, prev + 1))}
                    disabled={currentQuestion === exam.questions.length - 1}
                  >
                    Next
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Completion State */}
          {examState === 'completed' && (
            <Card className="border-green-200 bg-green-50">
              <CardContent className="text-center py-12">
                <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-green-800 mb-2">Exam Completed!</h2>
                <p className="text-green-700">Your exam has been submitted successfully.</p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Proctoring Panel */}
        <div className="space-y-6">
          {/* Camera Feed */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Camera className="w-5 h-5" />
                  <span>Proctoring Monitor</span>
                </div>
                {getStatusIcon(cameraStatus)}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="relative">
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
                
                {/* Status Overlay */}
                <div className="absolute top-2 left-2 flex items-center space-x-2 bg-black bg-opacity-75 text-white px-3 py-1 rounded-full text-sm">
                  <div className={`w-2 h-2 rounded-full ${
                    proctoringStatus === 'active' ? 'bg-green-400 animate-pulse' : 'bg-gray-400'
                  }`} />
                  <span className="capitalize">{proctoringStatus}</span>
                </div>
              </div>
              
              {/* AI Metrics */}
              {examState === 'active' && (
                <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                  <div className="text-center">
                    <div className="font-semibold text-gray-900">{aiMetrics.framesAnalyzed}</div>
                    <div className="text-gray-600">Frames Analyzed</div>
                  </div>
                  <div className="text-center">
                    <div className="font-semibold text-gray-900">{violationStats.total}</div>
                    <div className="text-gray-600">Total Violations</div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Violation Statistics */}
          {examState === 'active' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <AlertTriangle className="w-5 h-5" />
                  <span>Security Status</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  {Object.entries(violationStats).filter(([key]) => key !== 'total').map(([severity, count]) => (
                    <div key={severity} className={`p-3 rounded-lg border ${getSeverityColor(severity)}`}>
                      <div className="font-semibold">{count}</div>
                      <div className="text-sm capitalize">{severity}</div>
                    </div>
                  ))}
                </div>
                
                {violations.length === 0 ? (
                  <div className="text-center py-4">
                    <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-2" />
                    <p className="text-sm text-gray-600">No violations detected</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {violations.slice(0, 5).map((violation, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-lg border-l-4 ${
                          violation.severity === 'critical' ? 'bg-red-50 border-red-500' :
                          violation.severity === 'high' ? 'bg-orange-50 border-orange-500' :
                          violation.severity === 'medium' ? 'bg-yellow-50 border-yellow-500' :
                          'bg-blue-50 border-blue-500'
                        }`}
                      >
                        <div className="flex items-start space-x-2">
                          {violation.type === 'speaking' && <Volume2 className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                          {violation.type === 'multiple_persons' && <Users className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                          {violation.type === 'phone_detected' && <Phone className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                          {!['speaking', 'multiple_persons', 'phone_detected'].includes(violation.type) && 
                            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                          
                          <div className="flex-1">
                            <p className="text-sm font-medium">{violation.description}</p>
                            <div className="flex items-center justify-between mt-1">
                              <Badge variant="outline" className="text-xs">
                                {violation.severity}
                              </Badge>
                              <span className="text-xs text-gray-500">
                                {new Date(violation.timestamp * 1000).toLocaleTimeString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProfessionalExamInterface;