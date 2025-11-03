import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { examAPI, sessionAPI, violationAPI } from '@/utils/api';
import { toast } from 'sonner';
import {
  Users,
  BookOpen,
  AlertTriangle,
  Activity,
  Eye,
  Shield,
  TrendingUp,
  Calendar,
  Clock,
  Camera,
  Phone,
  Volume2,
  UserX,
  CheckCircle,
  XCircle,
  Plus,
  Edit,
  Trash2,
  Download,
  RefreshCw
} from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
const WS_URL = BACKEND_URL.replace('http', 'ws');

const AdminDashboard = () => {
  const { user } = useAuth();
  const wsRef = useRef(null);
  
  // State
  const [stats, setStats] = useState({
    total_exams: 0,
    active_sessions: 0,
    total_violations: 0,
    total_students: 0
  });
  
  const [exams, setExams] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [violations, setViolations] = useState([]);
  const [liveMonitoring, setLiveMonitoring] = useState([]);
  
  // UI State
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [showCreateExam, setShowCreateExam] = useState(false);
  const [selectedSession, setSelectedSession] = useState(null);
  
  // Form state for exam creation
  const [examForm, setExamForm] = useState({
    title: '',
    description: '',
    duration_minutes: 60,
    start_time: '',
    end_time: '',
    questions: []
  });
  
  const [questionForm, setQuestionForm] = useState({
    text: '',
    options: ['', '', '', ''],
    correct_answer: 0
  });

  useEffect(() => {
    loadDashboardData();
    connectWebSocket();
    
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      
      const [statsRes, examsRes, sessionsRes, violationsRes] = await Promise.all([
        examAPI.getStats(),
        examAPI.getAll(),
        sessionAPI.getAll(),
        violationAPI.getAll()
      ]);
      
      setStats(statsRes.data);
      setExams(examsRes.data);
      setSessions(sessionsRes.data);
      setViolations(violationsRes.data);
      
    } catch (error) {
      toast.error('Failed to load dashboard data');
      console.error('Dashboard load error:', error);
    } finally {
      setLoading(false);
    }
  };

  const connectWebSocket = () => {
    const wsUrl = `${WS_URL}/ws/admin/${user.id}`;
    wsRef.current = new WebSocket(wsUrl);
    
    wsRef.current.onopen = () => {
      toast.success('Live monitoring connected');
    };
    
    wsRef.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleWebSocketMessage(data);
    };
    
    wsRef.current.onerror = (error) => {
      toast.error('Live monitoring connection failed');
      console.error('WebSocket error:', error);
    };
    
    wsRef.current.onclose = () => {
      toast.warning('Live monitoring disconnected');
      // Attempt to reconnect after 5 seconds
      setTimeout(connectWebSocket, 5000);
    };
  };

  const handleWebSocketMessage = (data) => {
    switch (data.type) {
      case 'student_connected':
        setLiveMonitoring(prev => [...prev, {
          session_id: data.session_id,
          user_id: data.user_id,
          status: 'connected',
          connected_at: data.timestamp,
          violations: []
        }]);
        toast.info(`Student connected: ${data.user_id}`);
        break;
        
      case 'student_disconnected':
        setLiveMonitoring(prev => prev.filter(s => s.session_id !== data.session_id));
        toast.info(`Student disconnected: ${data.user_id}`);
        break;
        
      case 'violation_detected':
        setLiveMonitoring(prev => prev.map(session => 
          session.session_id === data.session_id
            ? { ...session, violations: [...data.violations, ...session.violations].slice(0, 10) }
            : session
        ));
        
        // Show high-priority violation alerts
        data.violations.forEach(violation => {
          if (violation.severity === 'critical' || violation.severity === 'high') {
            toast.error(`🚨 ${violation.description} - Session: ${data.session_id}`);
          }
        });
        break;
        
      default:
        console.log('Unknown WebSocket message:', data);
    }
  };

  const createExam = async () => {
    try {
      if (!examForm.title || !examForm.description || examForm.questions.length === 0) {
        toast.error('Please fill all required fields and add at least one question');
        return;
      }
      
      await examAPI.create(examForm);
      toast.success('Exam created successfully');
      setShowCreateExam(false);
      setExamForm({
        title: '',
        description: '',
        duration_minutes: 60,
        start_time: '',
        end_time: '',
        questions: []
      });
      loadDashboardData();
    } catch (error) {
      toast.error('Failed to create exam');
      console.error('Create exam error:', error);
    }
  };

  const addQuestion = () => {
    if (!questionForm.text || questionForm.options.some(opt => !opt.trim())) {
      toast.error('Please fill all question fields');
      return;
    }
    
    setExamForm(prev => ({
      ...prev,
      questions: [...prev.questions, { ...questionForm }]
    }));
    
    setQuestionForm({
      text: '',
      options: ['', '', '', ''],
      correct_answer: 0
    });
    
    toast.success('Question added');
  };

  const deleteExam = async (examId) => {
    try {
      await examAPI.delete(examId);
      toast.success('Exam deleted successfully');
      loadDashboardData();
    } catch (error) {
      toast.error('Failed to delete exam');
    }
  };

  const exportViolations = () => {
    const csvContent = violations.map(v => 
      `${v.timestamp},${v.session_id},${v.type},${v.severity},${v.description}`
    ).join('\n');
    
    const blob = new Blob([`Timestamp,Session ID,Type,Severity,Description\n${csvContent}`], 
      { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `violations_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  const getViolationIcon = (type) => {
    const icons = {
      speaking: Volume2,
      multiple_persons: Users,
      phone_detected: Phone,
      looking_away: Eye,
      no_face: UserX,
      hand_covering: Shield
    };
    const Icon = icons[type] || AlertTriangle;
    return <Icon className="w-4 h-4" />;
  };

  const getSeverityColor = (severity) => {
    const colors = {
      low: 'bg-blue-100 text-blue-800',
      medium: 'bg-yellow-100 text-yellow-800',
      high: 'bg-orange-100 text-orange-800',
      critical: 'bg-red-100 text-red-800'
    };
    return colors[severity] || colors.medium;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Activity className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-lg font-medium">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white shadow-lg border-b">
        <div className="max-w-7xl mx-auto px-6 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Shield className="w-8 h-8 text-blue-600" />
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
                <p className="text-gray-600">AI Proctoring System Management</p>
              </div>
            </div>
            
            <div className="flex items-center space-x-4">
              <Button onClick={loadDashboardData} variant="outline" size="sm">
                <RefreshCw className="w-4 h-4 mr-2" />
                Refresh
              </Button>
              <Button onClick={() => setShowCreateExam(true)} className="bg-blue-600 hover:bg-blue-700">
                <Plus className="w-4 h-4 mr-2" />
                Create Exam
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {/* Stats Overview */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-600">Total Exams</p>
                  <p className="text-3xl font-bold text-gray-900">{stats.total_exams}</p>
                </div>
                <BookOpen className="w-8 h-8 text-blue-600" />
              </div>
            </CardContent>
          </Card>
          
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-600">Active Sessions</p>
                  <p className="text-3xl font-bold text-gray-900">{stats.active_sessions}</p>
                </div>
                <Activity className="w-8 h-8 text-green-600" />
              </div>
            </CardContent>
          </Card>
          
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-600">Total Violations</p>
                  <p className="text-3xl font-bold text-gray-900">{stats.total_violations}</p>
                </div>
                <AlertTriangle className="w-8 h-8 text-orange-600" />
              </div>
            </CardContent>
          </Card>
          
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-600">Total Students</p>
                  <p className="text-3xl font-bold text-gray-900">{stats.total_students}</p>
                </div>
                <Users className="w-8 h-8 text-purple-600" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Content */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="live">Live Monitoring</TabsTrigger>
            <TabsTrigger value="exams">Exams</TabsTrigger>
            <TabsTrigger value="sessions">Sessions</TabsTrigger>
            <TabsTrigger value="violations">Violations</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Recent Sessions */}
              <Card>
                <CardHeader>
                  <CardTitle>Recent Sessions</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {sessions.slice(0, 5).map((session) => (
                      <div key={session.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">{session.exam_title}</p>
                          <p className="text-sm text-gray-600">{session.student_name}</p>
                        </div>
                        <Badge className={session.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}>
                          {session.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Recent Violations */}
              <Card>
                <CardHeader>
                  <CardTitle>Recent Violations</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {violations.slice(0, 5).map((violation) => (
                      <div key={violation.id} className="flex items-center space-x-3 p-3 border rounded-lg">
                        {getViolationIcon(violation.type)}
                        <div className="flex-1">
                          <p className="font-medium">{violation.description}</p>
                          <p className="text-sm text-gray-600">{new Date(violation.timestamp).toLocaleString()}</p>
                        </div>
                        <Badge className={getSeverityColor(violation.severity)}>
                          {violation.severity}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Live Monitoring Tab */}
          <TabsContent value="live" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Activity className="w-5 h-5 text-green-500" />
                  <span>Live Proctoring Sessions</span>
                  <Badge variant="outline">{liveMonitoring.length} Active</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {liveMonitoring.length === 0 ? (
                  <div className="text-center py-8">
                    <Eye className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                    <p className="text-gray-600">No active proctoring sessions</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {liveMonitoring.map((session) => (
                      <Card key={session.session_id} className="border-2 border-green-200">
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center space-x-2">
                              <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" />
                              <span className="font-medium">Live</span>
                            </div>
                            <Badge variant="outline">{session.violations.length} violations</Badge>
                          </div>
                          
                          <div className="space-y-2">
                            <p className="text-sm"><strong>Session:</strong> {session.session_id.slice(0, 8)}...</p>
                            <p className="text-sm"><strong>Student:</strong> {session.user_id}</p>
                            <p className="text-sm"><strong>Connected:</strong> {new Date(session.connected_at).toLocaleTimeString()}</p>
                          </div>
                          
                          {session.violations.length > 0 && (
                            <div className="mt-3 space-y-1">
                              <p className="text-sm font-medium">Recent Violations:</p>
                              {session.violations.slice(0, 3).map((violation, idx) => (
                                <div key={idx} className="flex items-center space-x-2 text-xs">
                                  {getViolationIcon(violation.type)}
                                  <span className="truncate">{violation.description}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Exams Tab */}
          <TabsContent value="exams" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Exam Management</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {exams.map((exam) => (
                    <div key={exam.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div>
                        <h3 className="font-semibold">{exam.title}</h3>
                        <p className="text-sm text-gray-600">{exam.description}</p>
                        <div className="flex items-center space-x-4 mt-2 text-sm text-gray-500">
                          <span className="flex items-center space-x-1">
                            <Clock className="w-4 h-4" />
                            <span>{exam.duration_minutes} min</span>
                          </span>
                          <span className="flex items-center space-x-1">
                            <Calendar className="w-4 h-4" />
                            <span>{new Date(exam.start_time).toLocaleDateString()}</span>
                          </span>
                        </div>
                      </div>
                      
                      <div className="flex items-center space-x-2">
                        <Badge className={exam.is_published ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}>
                          {exam.is_published ? 'Published' : 'Draft'}
                        </Badge>
                        <Button variant="outline" size="sm">
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => deleteExam(exam.id)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Sessions Tab */}
          <TabsContent value="sessions" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Session History</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {sessions.map((session) => (
                    <div key={session.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div>
                        <h3 className="font-semibold">{session.exam_title}</h3>
                        <p className="text-sm text-gray-600">Student: {session.student_name}</p>
                        <div className="flex items-center space-x-4 mt-2 text-sm text-gray-500">
                          <span>Started: {new Date(session.started_at).toLocaleString()}</span>
                          {session.ended_at && (
                            <span>Ended: {new Date(session.ended_at).toLocaleString()}</span>
                          )}
                        </div>
                      </div>
                      
                      <div className="flex items-center space-x-3">
                        <Badge className={`${getSeverityColor(session.violations_count > 5 ? 'high' : session.violations_count > 0 ? 'medium' : 'low')}`}>
                          {session.violations_count} violations
                        </Badge>
                        <Badge className={session.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}>
                          {session.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Violations Tab */}
          <TabsContent value="violations" className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Violation Analysis</CardTitle>
                  <Button onClick={exportViolations} variant="outline" size="sm">
                    <Download className="w-4 h-4 mr-2" />
                    Export CSV
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {violations.map((violation) => (
                    <div key={violation.id} className="flex items-center space-x-4 p-4 border rounded-lg">
                      {getViolationIcon(violation.type)}
                      
                      <div className="flex-1">
                        <div className="flex items-center space-x-2 mb-1">
                          <h3 className="font-semibold capitalize">{violation.type.replace('_', ' ')}</h3>
                          <Badge className={getSeverityColor(violation.severity)}>
                            {violation.severity}
                          </Badge>
                        </div>
                        <p className="text-sm text-gray-600">{violation.description}</p>
                        <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                          <span>Session: {violation.session_id.slice(0, 8)}...</span>
                          <span>{new Date(violation.timestamp).toLocaleString()}</span>
                          {violation.confidence_score && (
                            <span>Confidence: {(violation.confidence_score * 100).toFixed(1)}%</span>
                          )}
                        </div>
                      </div>
                      
                      {violation.evidence_url && (
                        <Button variant="outline" size="sm">
                          <Eye className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Create Exam Modal */}
      {showCreateExam && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <CardTitle>Create New Exam</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="title">Exam Title</Label>
                  <Input
                    id="title"
                    value={examForm.title}
                    onChange={(e) => setExamForm({...examForm, title: e.target.value})}
                    placeholder="Enter exam title"
                  />
                </div>
                <div>
                  <Label htmlFor="duration">Duration (minutes)</Label>
                  <Input
                    id="duration"
                    type="number"
                    value={examForm.duration_minutes}
                    onChange={(e) => setExamForm({...examForm, duration_minutes: parseInt(e.target.value)})}
                  />
                </div>
              </div>
              
              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={examForm.description}
                  onChange={(e) => setExamForm({...examForm, description: e.target.value})}
                  placeholder="Enter exam description"
                />
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="start_time">Start Time</Label>
                  <Input
                    id="start_time"
                    type="datetime-local"
                    value={examForm.start_time}
                    onChange={(e) => setExamForm({...examForm, start_time: e.target.value})}
                  />
                </div>
                <div>
                  <Label htmlFor="end_time">End Time</Label>
                  <Input
                    id="end_time"
                    type="datetime-local"
                    value={examForm.end_time}
                    onChange={(e) => setExamForm({...examForm, end_time: e.target.value})}
                  />
                </div>
              </div>
              
              {/* Question Builder */}
              <div className="border-t pt-6">
                <h3 className="text-lg font-semibold mb-4">Add Questions</h3>
                
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="question_text">Question Text</Label>
                    <Textarea
                      id="question_text"
                      value={questionForm.text}
                      onChange={(e) => setQuestionForm({...questionForm, text: e.target.value})}
                      placeholder="Enter question text"
                    />
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    {questionForm.options.map((option, idx) => (
                      <div key={idx}>
                        <Label htmlFor={`option_${idx}`}>Option {idx + 1}</Label>
                        <Input
                          id={`option_${idx}`}
                          value={option}
                          onChange={(e) => {
                            const newOptions = [...questionForm.options];
                            newOptions[idx] = e.target.value;
                            setQuestionForm({...questionForm, options: newOptions});
                          }}
                          placeholder={`Enter option ${idx + 1}`}
                        />
                      </div>
                    ))}
                  </div>
                  
                  <div>
                    <Label htmlFor="correct_answer">Correct Answer</Label>
                    <Select
                      value={questionForm.correct_answer.toString()}
                      onValueChange={(value) => setQuestionForm({...questionForm, correct_answer: parseInt(value)})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select correct answer" />
                      </SelectTrigger>
                      <SelectContent>
                        {questionForm.options.map((option, idx) => (
                          <SelectItem key={idx} value={idx.toString()}>
                            Option {idx + 1}: {option.slice(0, 30)}...
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  <Button onClick={addQuestion} variant="outline" className="w-full">
                    <Plus className="w-4 h-4 mr-2" />
                    Add Question
                  </Button>
                </div>
                
                {/* Questions List */}
                {examForm.questions.length > 0 && (
                  <div className="mt-6">
                    <h4 className="font-medium mb-3">Added Questions ({examForm.questions.length})</h4>
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {examForm.questions.map((q, idx) => (
                        <div key={idx} className="p-3 border rounded-lg">
                          <p className="font-medium">Q{idx + 1}: {q.text}</p>
                          <p className="text-sm text-gray-600">Correct: {q.options[q.correct_answer]}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              
              <div className="flex justify-end space-x-4 pt-6 border-t">
                <Button variant="outline" onClick={() => setShowCreateExam(false)}>
                  Cancel
                </Button>
                <Button onClick={createExam} className="bg-blue-600 hover:bg-blue-700">
                  Create Exam
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;