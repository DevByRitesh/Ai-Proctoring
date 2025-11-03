import React, { useState } from 'react';
import { User, Camera, BookOpen, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import FaceRegistration from './FaceRegistration';
import FaceVerification from './FaceVerification';

const StudentDashboard = () => {
  const { user } = useAuth();
  const [showFaceRegistration, setShowFaceRegistration] = useState(false);
  const [showFaceVerification, setShowFaceVerification] = useState(false);
  const [selectedExam, setSelectedExam] = useState(null);

  const handleStartExam = (examId) => {
    if (!user.face_verified) {
      alert('Please complete face registration first');
      setShowFaceRegistration(true);
      return;
    }
    
    setSelectedExam(examId);
    setShowFaceVerification(true);
  };

  const handleFaceVerified = (session) => {
    setShowFaceVerification(false);
    // Redirect to exam interface with session
    console.log('Face verified, starting exam with session:', session);
    // Here you would navigate to the actual exam component
  };

  const handleRegistrationComplete = () => {
    setShowFaceRegistration(false);
    // Refresh user data to get updated face_verified status
    window.location.reload();
  };

  if (showFaceRegistration) {
    return <FaceRegistration onComplete={handleRegistrationComplete} />;
  }

  if (showFaceVerification) {
    return (
      <FaceVerification 
        examId={selectedExam}
        onVerified={handleFaceVerified}
        onCancel={() => setShowFaceVerification(false)}
      />
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
        <div className="flex items-center mb-4">
          <User className="h-8 w-8 text-blue-600 mr-3" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Welcome, {user.full_name}</h1>
            <p className="text-gray-600">Student Dashboard</p>
          </div>
        </div>

        {/* Face Registration Status */}
        <div className={`p-4 rounded-lg mb-6 ${
          user.face_verified 
            ? 'bg-green-50 border border-green-200' 
            : 'bg-yellow-50 border border-yellow-200'
        }`}>
          <div className="flex items-center">
            {user.face_verified ? (
              <Shield className="h-5 w-5 text-green-600 mr-2" />
            ) : (
              <Camera className="h-5 w-5 text-yellow-600 mr-2" />
            )}
            <div className="flex-1">
              <h3 className={`font-medium ${
                user.face_verified ? 'text-green-800' : 'text-yellow-800'
              }`}>
                Face Recognition Status
              </h3>
              <p className={`text-sm ${
                user.face_verified ? 'text-green-700' : 'text-yellow-700'
              }`}>
                {user.face_verified 
                  ? 'Face verification is enabled. You can take exams.'
                  : `Face samples: ${user.face_samples_count}/5. Complete registration to take exams.`
                }
              </p>
            </div>
            {!user.face_verified && (
              <button
                onClick={() => setShowFaceRegistration(true)}
                className="bg-yellow-600 text-white px-4 py-2 rounded-lg hover:bg-yellow-700"
              >
                Complete Registration
              </button>
            )}
          </div>
        </div>

        {/* Available Exams */}
        <div>
          <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center">
            <BookOpen className="h-6 w-6 mr-2" />
            Available Exams
          </h2>
          
          <div className="grid gap-4">
            {/* Example exam cards */}
            <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="font-medium text-gray-900">Mathematics Final Exam</h3>
                  <p className="text-gray-600 text-sm mt-1">Duration: 120 minutes</p>
                  <p className="text-gray-600 text-sm">Questions: 50</p>
                </div>
                <button
                  onClick={() => handleStartExam('exam-1')}
                  disabled={!user.face_verified}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Start Exam
                </button>
              </div>
            </div>

            <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="font-medium text-gray-900">Science Quiz</h3>
                  <p className="text-gray-600 text-sm mt-1">Duration: 60 minutes</p>
                  <p className="text-gray-600 text-sm">Questions: 30</p>
                </div>
                <button
                  onClick={() => handleStartExam('exam-2')}
                  disabled={!user.face_verified}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Start Exam
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentDashboard;