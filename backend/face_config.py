# Face Recognition Configuration
# Adjust these parameters to improve accuracy

class FaceConfig:
    # Model Selection (in order of preference)
    DEEPFACE_MODELS = ['ArcFace', 'Facenet512', 'VGG-Face']
    
    # Confidence Thresholds
    HIGH_SECURITY_THRESHOLD = 0.90  # Very strict
    NORMAL_THRESHOLD = 0.85         # Recommended
    LOW_THRESHOLD = 0.75            # More permissive
    
    # Image Processing
    FACE_SIZE = (128, 128)          # Face crop size
    ENABLE_HISTOGRAM_EQ = True      # Enhance contrast
    ENABLE_DENOISING = True         # Reduce noise
    
    # Training Parameters
    MIN_SAMPLES_PER_USER = 3        # Minimum training samples
    SVM_KERNEL = 'rbf'              # SVM kernel type
    SVM_C = 10.0                    # SVM regularization
    
    # Detection Parameters
    ENFORCE_DETECTION = True        # Strict face detection
    DETECTOR_BACKEND = 'opencv'     # Face detector
    
    # Quality Checks
    MIN_FACE_SIZE = 50              # Minimum face size in pixels
    MAX_BLUR_THRESHOLD = 100        # Blur detection threshold
    
    @classmethod
    def get_threshold_by_security_level(cls, level='normal'):
        """Get threshold based on security level"""
        thresholds = {
            'high': cls.HIGH_SECURITY_THRESHOLD,
            'normal': cls.NORMAL_THRESHOLD,
            'low': cls.LOW_THRESHOLD
        }
        return thresholds.get(level, cls.NORMAL_THRESHOLD)