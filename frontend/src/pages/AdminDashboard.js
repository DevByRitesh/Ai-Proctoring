import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { examAPI, sessionAPI, violationAPI, statsAPI, faceAPI } from '@/utils/api';
import { toast } from 'sonner';
import { 
  LayoutDashboard, 
  FileText, 
  AlertTriangle, 
  Users, 
  LogOut,
  Plus,
  Trash2,
  Eye,
  Activity,
  UserCheck
} from 'lucide-react';
import ExamCreator from '@/components/ExamCreator';
import ViolationsViewer from '@/components/ViolationsViewer';

const AdminDashboard = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [stats, setStats] = useState(null);
  const [exams, setExams] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showExamCreator, setShowExamCreator] = useState(false);
  const [faceTraining, setFaceTraining] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [statsRes, examsRes, sessionsRes] = await Promise.all([
        statsAPI.get(),
        examAPI.getAll(),
        sessionAPI.getAll()
      ]);
      setStats(statsRes.data);
      setExams(examsRes.data);
      setSessions(sessionsRes.data);
    } catch (error) {
      toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteExam = async (examId) => {
    if (window.confirm('Are you sure you want to delete this exam?')) {
      try {
        await examAPI.delete(examId);
        toast.success('Exam deleted successfully');
        loadData();
      } catch (error) {
        toast.error('Failed to delete exam');
      }
    }
  };

  const navItems = [
    { path: '/admin', label: 'Overview', icon: LayoutDashboard },
    { path: '/admin/exams', label: 'Exams', icon: FileText },
    { path: '/admin/sessions', label: 'Sessions', icon: Activity },
    { path: '/admin/violations', label: 'Violations', icon: AlertTriangle },
    { path: '/admin/face-recognition', label: 'Face Recognition', icon: UserCheck },
  ];

  const OverviewContent = () => (
    <div>
      <div className="mb-8">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Admin Dashboard</h2>
        <p className="text-gray-600">Monitor and manage all proctoring activities</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <Card className="card-hover">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Exams</CardTitle>
            <FileText className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold" data-testid="stat-total-exams">{stats?.total_exams || 0}</div>
            <p className="text-xs text-gray-600 mt-1">Created exams</p>
          </CardContent>
        </Card>

        <Card className="card-hover">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Sessions</CardTitle>
            <Activity className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold" data-testid="stat-active-sessions">{stats?.active_sessions || 0}</div>
            <p className="text-xs text-gray-600 mt-1">Ongoing exams</p>
          </CardContent>
        </Card>

        <Card className="card-hover">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Violations</CardTitle>
            <AlertTriangle className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold" data-testid="stat-total-violations">{stats?.total_violations || 0}</div>
            <p className="text-xs text-gray-600 mt-1">Detected issues</p>
          </CardContent>
        </Card>

        <Card className="card-hover">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Students</CardTitle>
            <Users className="h-4 w-4 text-indigo-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold" data-testid="stat-total-students">{stats?.total_students || 0}</div>
            <p className="text-xs text-gray-600 mt-1">Registered users</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Sessions</CardTitle>
          <CardDescription>Latest proctoring sessions</CardDescription>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-gray-500 text-center py-8" data-testid="no-sessions-message">No sessions yet</p>
          ) : (
            <div className="space-y-3" data-testid="sessions-list">
              {sessions.slice(0, 5).map((session) => (
                <div key={session.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <p className="font-medium" data-testid={`session-id-${session.id}`}>Session: {session.id.substring(0, 8)}</p>
                    <p className="text-sm text-gray-600">Started: {new Date(session.started_at).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                      session.status === 'active' ? 'bg-green-100 text-green-700' :
                      session.status === 'completed' ? 'bg-blue-100 text-blue-700' :
                      'bg-red-100 text-red-700'
                    }`} data-testid={`session-status-${session.id}`}>
                      {session.status}
                    </span>
                    <span className="text-sm font-medium" data-testid={`session-violations-${session.id}`}>
                      {session.violations_count} violations
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );

  const ExamsContent = () => (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Exams Management</h2>
          <p className="text-gray-600">Create and manage exam schedules</p>
        </div>
        <Button 
          onClick={() => setShowExamCreator(true)}
          className="bg-blue-600 hover:bg-blue-700"
          data-testid="create-exam-button"
        >
          <Plus className="w-4 h-4 mr-2" /> Create Exam
        </Button>
      </div>

      {showExamCreator && (
        <ExamCreator 
          onClose={() => setShowExamCreator(false)} 
          onSuccess={() => {
            setShowExamCreator(false);
            loadData();
          }} 
        />
      )}

      <div className="grid grid-cols-1 gap-4" data-testid="exams-list">
        {exams.map((exam) => (
          <Card key={exam.id} className="card-hover">
            <CardContent className="p-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h3 className="text-xl font-semibold mb-2" data-testid={`exam-title-${exam.id}`}>{exam.title}</h3>
                  <p className="text-gray-600 mb-3" data-testid={`exam-description-${exam.id}`}>{exam.description}</p>
                  <div className="flex gap-4 text-sm text-gray-500">
                    <span data-testid={`exam-duration-${exam.id}`}>Duration: {exam.duration_minutes} min</span>
                    <span data-testid={`exam-questions-${exam.id}`}>Questions: {exam.questions?.length || 0}</span>
                    <span data-testid={`exam-start-${exam.id}`}>Start: {new Date(exam.start_time).toLocaleString()}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button 
                    variant="outline" 
                    size="sm"
                    data-testid={`view-exam-${exam.id}`}
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                  <Button 
                    variant="destructive" 
                    size="sm"
                    onClick={() => handleDeleteExam(exam.id)}
                    data-testid={`delete-exam-${exam.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );

  const FaceRecognitionContent = () => {
    const handleTrainModel = async () => {
      setFaceTraining(true);
      try {
        const response = await faceAPI.trainModel();
        if (response.data.success) {
          toast.success('Face recognition model trained successfully!');
        } else {
          toast.error('Training failed: ' + response.data.message);
        }
      } catch (error) {
        toast.error('Failed to train model: ' + (error.response?.data?.detail || error.message));
      } finally {
        setFaceTraining(false);
      }
    };

    return (
      <div>
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Face Recognition Management</h2>
          <p className="text-gray-600">Train and manage the face recognition system</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Model Training</CardTitle>
            <CardDescription>
              Train the face recognition model with collected student samples
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Click the button below to train the face recognition model with all collected student face samples.
                This process may take a few minutes depending on the number of samples.
              </p>
              <Button
                onClick={handleTrainModel}
                disabled={faceTraining}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {faceTraining ? 'Training Model...' : 'Train Face Recognition Model'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <div className="flex">
        {/* Sidebar */}
        <div className="w-64 bg-white shadow-lg min-h-screen">
          <div className="p-6 border-b">
            <h1 className="text-2xl font-bold gradient-text">ExamGuard</h1>
            <p className="text-sm text-gray-600 mt-1">{user?.full_name}</p>
          </div>

          <nav className="p-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  data-testid={`nav-${item.label.toLowerCase()}`}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg mb-2 transition-all ${
                    isActive
                      ? 'bg-blue-50 text-blue-600 font-medium'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </Link>
              );
            })}

            <button
              onClick={logout}
              data-testid="logout-button"
              className="flex items-center gap-3 px-4 py-3 rounded-lg mb-2 text-red-600 hover:bg-red-50 w-full mt-8 transition-all"
            >
              <LogOut className="w-5 h-5" />
              Logout
            </button>
          </nav>
        </div>

        {/* Main Content */}
        <div className="flex-1 p-8">
          <Routes>
            <Route path="/" element={<OverviewContent />} />
            <Route path="/exams" element={<ExamsContent />} />
            <Route path="/sessions" element={<OverviewContent />} />
            <Route path="/violations" element={<ViolationsViewer />} />
            <Route path="/face-recognition" element={<FaceRecognitionContent />} />
          </Routes>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;