import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { examAPI, sessionAPI } from '@/utils/api';
import { toast } from 'sonner';
import { LogOut, BookOpen, Clock, Play, CheckCircle, User, Camera } from 'lucide-react';
import FaceRegistration from '@/components/FaceRegistration';

const StudentDashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [exams, setExams] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('exams');
  const [showFaceRegistration, setShowFaceRegistration] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [examsRes, sessionsRes] = await Promise.all([
        examAPI.getAll(),
        sessionAPI.getAll()
      ]);
      setExams(examsRes.data);
      setSessions(sessionsRes.data);
    } catch (error) {
      toast.error('Failed to load exams');
    } finally {
      setLoading(false);
    }
  };

  const handleStartExam = async (examId) => {
    try {
      await sessionAPI.create({ exam_id: examId, student_id: user.id });
      navigate(`/exam/${examId}`);
    } catch (error) {
      toast.error('Failed to start exam');
    }
  };

  const isExamAvailable = (exam) => {
    const now = new Date();
    const startTime = new Date(exam.start_time);
    const endTime = new Date(exam.end_time);
    return now >= startTime && now <= endTime;
  };

  const hasCompletedExam = (examId) => {
    return sessions.some(s => s.exam_id === examId && s.status === 'completed');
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
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold gradient-text">ExamGuard</h1>
            <p className="text-sm text-gray-600">Welcome, {user?.full_name}</p>
          </div>
          <Button 
            onClick={logout} 
            variant="outline"
            data-testid="logout-button"
            className="flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </Button>
        </div>
        
        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-8">
          <div className="flex space-x-8 border-b">
            <button
              onClick={() => setActiveTab('exams')}
              className={`py-4 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'exams'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <BookOpen className="w-4 h-4 inline mr-2" />
              My Exams
            </button>
            <button
              onClick={() => setActiveTab('profile')}
              className={`py-4 px-1 border-b-2 font-medium text-sm ${
                activeTab === 'profile'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <User className="w-4 h-4 inline mr-2" />
              Profile
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-8 py-8">
        {activeTab === 'exams' && (
          <div>
            <div className="mb-8">
              <h2 className="text-3xl font-bold text-gray-900 mb-2">My Exams</h2>
              <p className="text-gray-600">Available and completed examinations</p>
            </div>

            {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card className="card-hover">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Available Exams</CardTitle>
              <BookOpen className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold" data-testid="available-exams-count">
                {exams.filter(isExamAvailable).length}
              </div>
              <p className="text-xs text-gray-600 mt-1">Ready to take</p>
            </CardContent>
          </Card>

          <Card className="card-hover">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Completed</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold" data-testid="completed-exams-count">
                {sessions.filter(s => s.status === 'completed').length}
              </div>
              <p className="text-xs text-gray-600 mt-1">Exams finished</p>
            </CardContent>
          </Card>

          <Card className="card-hover">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Exams</CardTitle>
              <BookOpen className="h-4 w-4 text-indigo-600" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold" data-testid="total-exams-count">{exams.length}</div>
              <p className="text-xs text-gray-600 mt-1">All available</p>
            </CardContent>
          </Card>
        </div>

            {/* Exams List */}
        <div className="space-y-4" data-testid="exams-list">
          {exams.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12">
                <BookOpen className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-500" data-testid="no-exams-message">No exams available at the moment</p>
              </CardContent>
            </Card>
          ) : (
            exams.map((exam) => {
              const available = isExamAvailable(exam);
              const completed = hasCompletedExam(exam.id);
              
              return (
                <Card key={exam.id} className="card-hover">
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="text-xl font-semibold" data-testid={`exam-title-${exam.id}`}>{exam.title}</h3>
                          {completed && (
                            <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium" data-testid={`exam-completed-badge-${exam.id}`}>
                              Completed
                            </span>
                          )}
                          {available && !completed && (
                            <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium animate-pulse" data-testid={`exam-available-badge-${exam.id}`}>
                              Available Now
                            </span>
                          )}
                        </div>
                        <p className="text-gray-600 mb-3" data-testid={`exam-description-${exam.id}`}>{exam.description}</p>
                        <div className="flex gap-4 text-sm text-gray-500">
                          <span className="flex items-center gap-1" data-testid={`exam-duration-${exam.id}`}>
                            <Clock className="w-4 h-4" /> {exam.duration_minutes} minutes
                          </span>
                          <span data-testid={`exam-questions-${exam.id}`}>
                            {exam.questions?.length || 0} questions
                          </span>
                        </div>
                        <div className="mt-2 text-sm text-gray-500">
                          <p data-testid={`exam-schedule-${exam.id}`}>
                            Available: {new Date(exam.start_time).toLocaleString()} - {new Date(exam.end_time).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <div>
                        {available && !completed ? (
                          <Button
                            onClick={() => handleStartExam(exam.id)}
                            className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
                            data-testid={`start-exam-${exam.id}`}
                          >
                            <Play className="w-4 h-4 mr-2" />
                            Start Exam
                          </Button>
                        ) : completed ? (
                          <Button disabled variant="outline" data-testid={`exam-completed-button-${exam.id}`}>
                            <CheckCircle className="w-4 h-4 mr-2" />
                            Completed
                          </Button>
                        ) : (
                          <Button disabled variant="outline" data-testid={`exam-not-available-button-${exam.id}`}>
                            Not Available
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
          </div>
        )}

        {activeTab === 'profile' && (
          <div>
            <div className="mb-8">
              <h2 className="text-3xl font-bold text-gray-900 mb-2">Profile Settings</h2>
              <p className="text-gray-600">Manage your account and face recognition settings</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Profile Info */}
              <Card>
                <CardHeader>
                  <CardTitle>Account Information</CardTitle>
                  <CardDescription>Your basic account details</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-gray-700">Full Name</label>
                    <p className="text-gray-900">{user?.full_name}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700">Email</label>
                    <p className="text-gray-900">{user?.email}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700">Role</label>
                    <p className="text-gray-900 capitalize">{user?.role}</p>
                  </div>
                </CardContent>
              </Card>

              {/* Face Recognition */}
              <Card>
                <CardHeader>
                  <CardTitle>Face Recognition</CardTitle>
                  <CardDescription>Update your face data for exam verification</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">Face Samples</p>
                      <p className="text-sm text-gray-600">{user?.face_samples_count || 0} samples registered</p>
                    </div>
                    <div className={`px-3 py-1 rounded-full text-xs font-medium ${
                      user?.face_verified 
                        ? 'bg-green-100 text-green-700' 
                        : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {user?.face_verified ? 'Verified' : 'Pending'}
                    </div>
                  </div>
                  <Button
                    onClick={() => setShowFaceRegistration(true)}
                    className="w-full bg-blue-600 hover:bg-blue-700"
                  >
                    <Camera className="w-4 h-4 mr-2" />
                    Re-register Face
                  </Button>
                  <p className="text-xs text-gray-500">
                    Re-register your face if you're having verification issues during exams
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Face Registration Modal */}
        {showFaceRegistration && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <div className="p-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-xl font-bold">Re-register Face</h3>
                  <Button
                    variant="outline"
                    onClick={() => setShowFaceRegistration(false)}
                  >
                    Cancel
                  </Button>
                </div>
                <FaceRegistration 
                  onComplete={() => {
                    setShowFaceRegistration(false);
                    toast.success('Face re-registration completed!');
                  }} 
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StudentDashboard;