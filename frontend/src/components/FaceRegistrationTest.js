import React from 'react';
import FaceRegistration from './FaceRegistration';

const FaceRegistrationTest = () => {
  const handleComplete = () => {
    console.log('Face registration completed!');
    alert('Face registration completed successfully!');
  };

  return (
    <div className="min-h-screen bg-gray-100 py-8">
      <div className="container mx-auto px-4">
        <h1 className="text-3xl font-bold text-center mb-8">Face Registration Test</h1>
        <FaceRegistration onComplete={handleComplete} />
      </div>
    </div>
  );
};

export default FaceRegistrationTest;