import React, { useState, useRef, useCallback } from 'react';
import { Camera, User, CheckCircle, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import api, { faceAPI } from '../utils/api';

const FaceRegistration = ({ onComplete }) => {
  const { user } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [currentSample, setCurrentSample] = useState(0);
  const [totalSamples] = useState(40);
  const [isAutoCapturing, setIsAutoCapturing] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [message, setMessage] = useState('');
  const [stream, setStream] = useState(null);
  const [countdown, setCountdown] = useState(0);

  const startCamera = async () => {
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
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
  };

  const startAutoCapture = async () => {
    try {
      setIsAutoCapturing(true);
      setMessage('Starting auto-capture in 3 seconds...');
      
      // Countdown
      for (let i = 3; i > 0; i--) {
        setCountdown(i);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      setCountdown(0);
      
      setMessage('Capturing samples... Look at camera and move head slightly');
      
      // Auto capture samples
      for (let i = 1; i <= totalSamples; i++) {
        if (!videoRef.current || !canvasRef.current) break;
        
        const canvas = canvasRef.current;
        const video = videoRef.current;
        const context = canvas.getContext('2d');
        
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0);
        
        const imageData = canvas.toDataURL('image/jpeg', 0.8);
        
        try {
          await faceAPI.addSample({
            image_data: imageData,
            sample_number: i
          });
          
          setCurrentSample(i);
          setMessage(`Captured ${i}/${totalSamples} samples...`);
          
          // Wait between captures (every 5 frames = ~200ms)
          await new Promise(resolve => setTimeout(resolve, 200));
        } catch (error) {
          setMessage(`Error at sample ${i}: ${error.response?.data?.detail || error.message}`);
          break;
        }
      }
      
      if (currentSample >= totalSamples) {
        setMessage(`All ${totalSamples} samples captured successfully!`);
      }
    } catch (error) {
      setMessage('Auto-capture failed: ' + error.message);
    } finally {
      setIsAutoCapturing(false);
    }
  };

  const completeRegistration = async () => {
    try {
      setIsTraining(true);
      setMessage('Training face recognition model...');
      
      // Train the model with the captured samples
      const trainResponse = await faceAPI.trainModel();
      
      if (trainResponse.data.success) {
        setMessage('Face registration completed successfully! You can now use face verification.');
      } else {
        setMessage('Registration completed but model training failed. Contact administrator.');
      }
      
      setTimeout(() => {
        onComplete && onComplete();
      }, 2000);
    } catch (error) {
      setMessage('Error completing registration: ' + (error.response?.data?.detail || error.message));
    } finally {
      setIsTraining(false);
    }
  };

  React.useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, []);

  return (
    <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg">
      <div className="text-center mb-6">
        <User className="mx-auto h-12 w-12 text-blue-600 mb-4" />
        <h2 className="text-2xl font-bold text-gray-900">Face Registration</h2>
        <p className="text-gray-600 mt-2">
          Auto-capture {totalSamples} face samples for high-accuracy face verification
        </p>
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
            <div className="w-48 h-48 border-2 border-blue-500 border-dashed rounded-full opacity-50"></div>
          </div>
        </div>

        {/* Progress */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700">
              Progress: {currentSample}/{totalSamples} samples
            </span>
            {countdown > 0 && (
              <span className="text-lg font-bold text-blue-600">
                Starting in {countdown}...
              </span>
            )}
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div 
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${(currentSample / totalSamples) * 100}%` }}
            ></div>
          </div>
        </div>

        {/* Status */}
        {currentSample > 0 && (
          <div className="bg-green-50 p-4 rounded-lg">
            <div className="flex items-center text-green-800">
              <CheckCircle className="w-5 h-5 mr-2" />
              <span className="font-medium">
                {currentSample >= totalSamples ? 'All samples captured!' : `Capturing samples: ${currentSample}/${totalSamples}`}
              </span>
            </div>
          </div>
        )}

        {/* Instructions */}
        <div className="bg-blue-50 p-4 rounded-lg">
          <h3 className="font-medium text-blue-900 mb-2">Instructions:</h3>
          <ul className="text-sm text-blue-800 space-y-1">
            <li>• Position your face within the circle</li>
            <li>• Look directly at the camera</li>
            <li>• Ensure good lighting</li>
            <li>• Move your head slightly during capture for better accuracy</li>
            <li>• Auto-capture will take {totalSamples} samples in ~10 seconds</li>
          </ul>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-4">
          {currentSample < totalSamples ? (
            <button
              onClick={startAutoCapture}
              disabled={isAutoCapturing}
              className="flex-1 bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
            >
              <Camera className="w-5 h-5 mr-2" />
              {isAutoCapturing ? 'Auto-Capturing...' : `Start Auto-Capture (${totalSamples} samples)`}
            </button>
          ) : (
            <button
              onClick={completeRegistration}
              disabled={isTraining}
              className="flex-1 bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
            >
              {isTraining ? 'Completing...' : 'Complete Registration'}
            </button>
          )}
        </div>

        {/* Status Message */}
        {message && (
          <div className={`p-4 rounded-lg flex items-center ${
            message.includes('Error') || message.includes('failed') 
              ? 'bg-red-50 text-red-800' 
              : 'bg-green-50 text-green-800'
          }`}>
            {message.includes('Error') || message.includes('failed') ? (
              <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0" />
            ) : (
              <CheckCircle className="w-5 h-5 mr-2 flex-shrink-0" />
            )}
            {message}
          </div>
        )}
      </div>
    </div>
  );
};

export default FaceRegistration;