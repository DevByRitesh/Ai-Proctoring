import cv2
import numpy as np

class AntiSpoofingDetector:
    """Challenge-response anti-spoofing detector"""
    
    def __init__(self):
        self.challenge_active = False
        self.challenge_type = None
        self.challenge_frames = []
        self.required_frames = 10
        self.face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        
    def start_challenge(self):
        """Start liveness challenge"""
        import random
        challenges = ['turn_left', 'turn_right', 'nod_up', 'nod_down']
        self.challenge_type = random.choice(challenges)
        self.challenge_active = True
        self.challenge_frames = []
        return self.challenge_type
    
    def process_challenge_frame(self, frame):
        """Process frame during challenge"""
        if not self.challenge_active:
            return {'status': 'no_challenge', 'instruction': 'Call start_challenge first'}
        
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = self.face_cascade.detectMultiScale(gray, 1.1, 5)
        
        if len(faces) == 0:
            return {'status': 'no_face', 'instruction': f'Please {self.challenge_type.replace("_", " ")} - No face detected'}
        
        # Get largest face
        face = max(faces, key=lambda f: f[2] * f[3])
        x, y, w, h = face
        
        # Store face position and frame
        self.challenge_frames.append({
            'frame': gray,
            'face_center': (x + w//2, y + h//2),
            'face_size': w * h
        })
        
        frames_collected = len(self.challenge_frames)
        
        if frames_collected < self.required_frames:
            return {
                'status': 'collecting',
                'instruction': f'Please {self.challenge_type.replace("_", " ")} ({frames_collected}/{self.required_frames})',
                'progress': frames_collected / self.required_frames
            }
        
        # Analyze collected frames
        result = self._analyze_challenge()
        self.challenge_active = False
        return result
    
    def _analyze_challenge(self):
        """Analyze if user performed the requested action"""
        if len(self.challenge_frames) < self.required_frames:
            return {'status': 'failed', 'reason': 'Insufficient frames'}
        
        # Extract face centers
        centers = [frame['face_center'] for frame in self.challenge_frames]
        
        if self.challenge_type == 'turn_left':
            # Face should move right in image (user turns left)
            movement = centers[-1][0] - centers[0][0]
            success = movement > 20
        elif self.challenge_type == 'turn_right':
            # Face should move left in image (user turns right)
            movement = centers[0][0] - centers[-1][0]
            success = movement > 20
        elif self.challenge_type == 'nod_up':
            # Face should move down in image (user nods up)
            movement = centers[-1][1] - centers[0][1]
            success = movement > 15
        elif self.challenge_type == 'nod_down':
            # Face should move up in image (user nods down)
            movement = centers[0][1] - centers[-1][1]
            success = movement > 15
        else:
            success = False
        
        # Additional check: ensure smooth movement (not jumpy like video)
        smoothness = self._check_movement_smoothness(centers)
        
        if success and smoothness > 0.7:
            return {
                'status': 'passed',
                'is_live': True,
                'confidence': 0.9,
                'reason': 'Challenge completed successfully'
            }
        else:
            return {
                'status': 'failed',
                'is_live': False,
                'confidence': 0.1,
                'reason': 'Challenge failed - movement not detected or not smooth'
            }
    
    def _check_movement_smoothness(self, centers):
        """Check if movement is smooth (real person) vs jumpy (video)"""
        if len(centers) < 3:
            return 0
        
        # Calculate movement deltas
        deltas = []
        for i in range(1, len(centers)):
            dx = centers[i][0] - centers[i-1][0]
            dy = centers[i][1] - centers[i-1][1]
            delta = np.sqrt(dx*dx + dy*dy)
            deltas.append(delta)
        
        # Smooth movement has consistent deltas
        if len(deltas) == 0:
            return 0
        
        mean_delta = np.mean(deltas)
        std_delta = np.std(deltas)
        
        # Lower std relative to mean = smoother movement
        smoothness = 1.0 / (1.0 + std_delta / (mean_delta + 1))
        return smoothness
    
    def is_challenge_active(self):
        """Check if challenge is currently active"""
        return self.challenge_active
    
    def reset(self):
        """Reset detector state"""
        self.challenge_active = False
        self.challenge_frames = []
        self.challenge_type = None