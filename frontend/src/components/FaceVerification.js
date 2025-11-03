import React, { useState, useRef, useCallback } from 'react';
import { Camera, Shield, CheckCircle, AlertCircle, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

const FaceVerification = ({ onVerified, onCancel, examId }) => {
  const { user } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState(null);
  const [message, setMessage] = useState('');
  const [stream, setStream] = useState(null);

  const startCamera = useCallback(async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 640, height: 480 } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        setStream(mediaStream);
      }
    } catch (error) {
      setMessage('Error accessing camera: ' + error.message);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
  }, [stream]);

  const verifyFace = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const video = videoRef.current;
    const context = canvas.getContext('2d');

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0);

    const imageData = canvas.toDataURL('image/jpeg', 0.8);

    try {
      setIsVerifying(true);
      setMessage('Verifying your identity...');

      // If examId is provided, start session with verification
      if (examId) {
        const response = await api.post('/sessions/start-with-verification', {
          exam_id: examId,
          student_id: user.id
        }, {
          image_data: imageData
        });

        if (response.data.face_verification.verified) {
          setVerificationResult({
            verified: true,
            confidence: response.data.face_verification.confidence,
            session: response.data.session
          });
          setMessage(`Identity verified! Confidence: ${(response.data.face_verification.confidence * 100).toFixed(1)}%`);
          
          setTimeout(() => {
            onVerified && onVerified(response.data.session);
          }, 2000);
        } else {
          setVerificationResult({
            verified: false,
            confidence: response.data.face_verification.confidence
          });
          setMessage(`Verification failed: ${response.data.face_verification.message}`);
        }
      } else {
        // Just verify face without starting session
        const response = await api.post('/face/verify', {
          image_data: imageData
        });

        setVerificationResult({
          verified: response.data.verified,
          confidence: response.data.confidence
        });

        if (response.data.verified) {
          setMessage(`Identity verified! Confidence: ${(response.data.confidence * 100).toFixed(1)}%`);
          setTimeout(() => {
            onVerified && onVerified();
          }, 2000);
        } else {
          setMessage(`Verification failed: ${response.data.message}`);
        }
      }
    } catch (error) {
      setVerificationResult({ verified: false, confidence: 0 });
      setMessage('Error during verification: ' + (error.response?.data?.detail || error.message));
    } finally {
      setIsVerifying(false);
    }
  }, [examId, user.id, onVerified]);

  React.useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  return (
    <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
      <div className="text-center mb-6">
        <Shield className="mx-auto h-12 w-12 text-green-600 mb-4" />
        <h2 className="text-2xl font-bold text-gray-900">Face Verification</h2>
        <p className="text-gray-600 mt-2">
          Please look at the camera to verify your identity
        </p>
        <div className="mt-4 bg-blue-50 p-3 rounded-lg">
          <div className="flex items-center justify-center">
            <User className="w-5 h-5 text-blue-600 mr-2" />
            <span className="text-blue-800 font-medium">{user.full_name}</span>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* Camera View */}
        <div className="relative bg-gray-100 rounded-lg overflow-hidden">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-64 object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />
          
          {/* Overlay for face detection guide */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-48 h-48 border-2 border-green-500 border-dashed rounded-full opacity-50"></div>
          </div>

          {/* Verification Status Overlay */}
          {verificationResult && (
            <div className={`absolute top-4 left-4 right-4 p-3 rounded-lg ${
              verificationResult.verified 
                ? 'bg-green-500 text-white' 
                : 'bg-red-500 text-white'
            }`}>
              <div className="flex items-center justify-center">
                {verificationResult.verified ? (
                  <CheckCircle className="w-5 h-5 mr-2" />
                ) : (
                  <AlertCircle className="w-5 h-5 mr-2" />
                )}
                <span className="font-medium">
                  {verificationResult.verified ? 'Verified' : 'Failed'}
                </span>
                <span className="ml-2 text-sm">
                  ({(verificationResult.confidence * 100).toFixed(1)}%)
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Instructions */}
        <div className="bg-green-50 p-4 rounded-lg">
          <h3 className="font-medium text-green-900 mb-2">Verification Instructions:</h3>
          <ul className="text-sm text-green-800 space-y-1">
            <li>• Position your face within the circle</li>
            <li>• Look directly at the camera</li>
            <li>• Ensure your face is well-lit</li>
            <li>• Remove any face coverings</li>
            <li>• Stay still during verification</li>
          </ul>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-4">
          <button
            onClick={verifyFace}
            disabled={isVerifying || (verificationResult && verificationResult.verified)}
            className="flex-1 bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            <Camera className="w-5 h-5 mr-2" />
            {isVerifying ? 'Verifying...' : 'Verify Identity'}
          </button>
          
          {onCancel && (
            <button
              onClick={onCancel}
              disabled={isVerifying}
              className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          )}
        </div>

        {/* Status Message */}
        {message && (
          <div className={`p-4 rounded-lg flex items-center ${
            message.includes('Error') || message.includes('failed') 
              ? 'bg-red-50 text-red-800' 
              : verificationResult?.verified
              ? 'bg-green-50 text-green-800'
              : 'bg-blue-50 text-blue-800'
          }`}>
            {message.includes('Error') || message.includes('failed') ? (
              <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0" />
            ) : verificationResult?.verified ? (
              <CheckCircle className="w-5 h-5 mr-2 flex-shrink-0" />
            ) : (
              <Shield className="w-5 h-5 mr-2 flex-shrink-0" />
            )}
            {message}
          </div>
        )}

        {/* Retry Button */}
        {verificationResult && !verificationResult.verified && (
          <button
            onClick={() => {
              setVerificationResult(null);
              setMessage('');
            }}
            className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700"
          >
            Try Again
          </button>
        )}
      </div>
    </div>
  );
};

export default FaceVerification;