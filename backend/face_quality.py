import cv2
import numpy as np

class FaceQualityAssessment:
    """Assess face image quality for better recognition accuracy"""
    
    @staticmethod
    def calculate_blur(image):
        """Calculate image blur using Laplacian variance"""
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
        return cv2.Laplacian(gray, cv2.CV_64F).var()
    
    @staticmethod
    def calculate_brightness(image):
        """Calculate average brightness"""
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
        return np.mean(gray)
    
    @staticmethod
    def calculate_contrast(image):
        """Calculate image contrast using standard deviation"""
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
        return np.std(gray)
    
    @staticmethod
    def detect_face_size(image):
        """Detect face size in the image"""
        face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
        faces = face_cascade.detectMultiScale(gray, 1.1, 4)
        
        if len(faces) > 0:
            # Return the largest face size
            largest_face = max(faces, key=lambda f: f[2] * f[3])
            return largest_face[2] * largest_face[3]  # width * height
        return 0
    
    @classmethod
    def assess_quality(cls, image):
        """Comprehensive quality assessment"""
        blur_score = cls.calculate_blur(image)
        brightness = cls.calculate_brightness(image)
        contrast = cls.calculate_contrast(image)
        face_size = cls.detect_face_size(image)
        
        # Quality scoring (0-100)
        quality_score = 0
        issues = []
        
        # Blur assessment (higher is better)
        if blur_score > 100:
            quality_score += 30
        elif blur_score > 50:
            quality_score += 20
            issues.append("Slightly blurry")
        else:
            quality_score += 10
            issues.append("Too blurry")
        
        # Brightness assessment (optimal range: 80-180)
        if 80 <= brightness <= 180:
            quality_score += 25
        elif 50 <= brightness <= 220:
            quality_score += 15
            issues.append("Suboptimal lighting")
        else:
            quality_score += 5
            issues.append("Poor lighting")
        
        # Contrast assessment (higher is better)
        if contrast > 40:
            quality_score += 25
        elif contrast > 20:
            quality_score += 15
            issues.append("Low contrast")
        else:
            quality_score += 5
            issues.append("Very low contrast")
        
        # Face size assessment
        if face_size > 10000:  # Large face
            quality_score += 20
        elif face_size > 2500:  # Medium face
            quality_score += 15
        elif face_size > 0:     # Small face
            quality_score += 10
            issues.append("Face too small")
        else:
            quality_score += 0
            issues.append("No face detected")
        
        return {
            'quality_score': quality_score,
            'blur_score': blur_score,
            'brightness': brightness,
            'contrast': contrast,
            'face_size': face_size,
            'issues': issues,
            'is_good_quality': quality_score >= 70
        }
    
    @staticmethod
    def enhance_image(image):
        """Enhance image quality for better recognition"""
        enhanced = image.copy()
        
        # Apply CLAHE (Contrast Limited Adaptive Histogram Equalization)
        if len(enhanced.shape) == 3:
            lab = cv2.cvtColor(enhanced, cv2.COLOR_BGR2LAB)
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
            lab[:,:,0] = clahe.apply(lab[:,:,0])
            enhanced = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
        else:
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
            enhanced = clahe.apply(enhanced)
        
        # Noise reduction
        enhanced = cv2.bilateralFilter(enhanced, 9, 75, 75)
        
        # Sharpening
        kernel = np.array([[-1,-1,-1], [-1,9,-1], [-1,-1,-1]])
        enhanced = cv2.filter2D(enhanced, -1, kernel)
        
        return enhanced