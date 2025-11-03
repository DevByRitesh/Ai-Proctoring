import cv2
import numpy as np
import mediapipe as mp
from ultralytics import YOLO
import os
from config import settings
import base64
from io import BytesIO
from PIL import Image
from collections import deque
import time
import logging
from typing import List, Dict, Any, Optional, Tuple
from dataclasses import dataclass
import json

logger = logging.getLogger(__name__)

@dataclass
class ViolationResult:
    type: str
    description: str
    severity: str
    confidence: float
    timestamp: float
    bounding_boxes: List[Dict] = None
    metrics: Dict[str, Any] = None

class AdvancedProctoringEngine:
    """
    Advanced AI-powered proctoring engine with multiple detection capabilities
    """
    
    def __init__(self):
        # Initialize AI models
        self._init_models()
        
        # Detection thresholds (configurable via env)
        self.thresholds = {
            'face_confidence': float(os.getenv('FACE_CONFIDENCE', '0.7')),
            'person_confidence': float(os.getenv('PERSON_CONFIDENCE', '0.55')),
            'phone_confidence': float(os.getenv('PHONE_CONFIDENCE', '0.35')),
            'speech_mar_outer': float(os.getenv('MAR_OUTER_ENTER', '0.28')),
            'speech_mar_inner': float(os.getenv('MAR_INNER_ENTER', '0.18')),
            'gaze_deviation': float(os.getenv('GAZE_ENTER', '0.33')),
            'gaze_deviation_exit': float(os.getenv('GAZE_EXIT', '0.25')),
            'head_movement_std': float(os.getenv('HEAD_STD_ENTER', '7.5')),
            'head_movement_std_exit': float(os.getenv('HEAD_STD_EXIT', '5.5')),
            'multiple_person_count': 2,
            'hand_face_distance': 80,
            'suspicious_object_confidence': float(os.getenv('OBJECT_CONFIDENCE', '0.4'))
        }
        
        # State tracking
        self.state = {
            'face_history': deque(maxlen=30),
            'gaze_history': deque(maxlen=20),
            'head_pose_history': deque(maxlen=25),
            'speech_history': deque(maxlen=15),
            'violation_cooldown': {},
            'baseline_established': False,
            'baseline_metrics': {},
            'gaze_active': False,
            'gaze_enter_time': 0.0,
            'head_active': False,
            'head_enter_time': 0.0,
            'speech_active': False,
            'speech_enter_time': 0.0,
            'phone_presence': deque(maxlen=3)
        }

        # Temporal parameters
        self.min_violation_ms = int(os.getenv('MIN_VIOLATION_MS', '1200'))
        
        # Violation cooldown periods (seconds)
        self.cooldown_periods = {
            'speaking': int(os.getenv('SPEAKING_COOLDOWN_SEC', '12')),
            'looking_away': 3,
            'multiple_persons': 10,
            'phone_detected': 15,
            'suspicious_object': 8,
            'head_movement': 4,
            'hand_covering': 3,
            'no_face': 2,
            'no_person': 3
        }
    
    def _init_models(self):
        """Initialize AI models"""
        try:
            # MediaPipe for face analysis
            self.mp_face_mesh = mp.solutions.face_mesh
            self.face_mesh = self.mp_face_mesh.FaceMesh(
                static_image_mode=False,
                max_num_faces=3,
                refine_landmarks=True,
                min_detection_confidence=0.6,
                min_tracking_confidence=0.8
            )
            
            self.mp_hands = mp.solutions.hands
            self.hands = self.mp_hands.Hands(
                static_image_mode=False,
                max_num_hands=4,
                min_detection_confidence=0.6,
                min_tracking_confidence=0.7
            )
            
            # YOLO for object detection (configurable model)
            model_name = os.getenv('YOLO_MODEL', 'yolov8m.pt')
            # If a local file yolov8n.pt exists and env not set, prefer it
            default_local = "yolov8n.pt"
            if model_name == 'yolov8m.pt' and os.path.exists(default_local):
                model_name = default_local
            self.yolo = YOLO(model_name)
            
            # Face landmark indices
            self._init_landmark_indices()
            
            # Camera calibration (default values)
            self.camera_matrix = np.array([
                [640, 0, 320],
                [0, 640, 240],
                [0, 0, 1]
            ], dtype=np.float64)
            
            self.dist_coeffs = np.zeros((4, 1))
            
            # 3D face model points
            self.model_points = np.array([
                (0.0, 0.0, 0.0),           # Nose tip
                (0.0, -63.6, -12.5),       # Chin
                (-43.3, 32.7, -26.0),      # Left eye corner
                (43.3, 32.7, -26.0),       # Right eye corner
                (-28.9, -28.9, -24.1),     # Left mouth corner
                (28.9, -28.9, -24.1)       # Right mouth corner
            ])
            
            logger.info("AI models initialized successfully")
            
        except Exception as e:
            logger.error(f"Failed to initialize AI models: {e}")
            raise
    
    def _init_landmark_indices(self):
        """Initialize MediaPipe landmark indices"""
        self.landmarks = {
            'nose_tip': 1,
            'chin': 152,
            'left_eye_outer': 33,
            'right_eye_outer': 263,
            'left_eye_inner': 133,
            'right_eye_inner': 362,
            'left_iris': 468,
            'right_iris': 473,
            'mouth_left': 61,
            'mouth_right': 291,
            'upper_lip': 13,
            'lower_lip': 14,
            'mouth_corners': [61, 291],
            'eye_corners': [33, 133, 362, 263],
            'mouth_outline': [61, 84, 17, 314, 405, 320, 375, 321, 308, 324, 318]
        }
    
    def decode_frame(self, base64_str: str) -> Optional[np.ndarray]:
        """Decode base64 image to numpy array"""
        try:
            if ',' in base64_str:
                base64_str = base64_str.split(',')[1]
            
            img_data = base64.b64decode(base64_str)
            img = Image.open(BytesIO(img_data)).convert('RGB')
            return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
        except Exception as e:
            logger.error(f"Frame decode error: {e}")
            return None
    
    def encode_frame(self, frame: np.ndarray) -> str:
        """Encode frame to base64"""
        try:
            _, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
            return base64.b64encode(buffer).decode('utf-8')
        except Exception as e:
            logger.error(f"Frame encode error: {e}")
            return ""
    
    async def analyze_frame(self, frame_data: str, user_id: str = None) -> List[ViolationResult]:
        """
        Main analysis function - processes frame and returns violations
        """
        frame = self.decode_frame(frame_data)
        if frame is None:
            return []
        
        violations = []
        current_time = time.time()
        
        try:
            # Convert to RGB for MediaPipe
            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            h, w = frame.shape[:2]
            
            # Object detection with YOLO
            yolo_violations = await self._detect_objects(frame, current_time)
            violations.extend(yolo_violations)
            
            # Face analysis
            face_results = self.face_mesh.process(rgb_frame)
            hand_results = self.hands.process(rgb_frame)
            
            if face_results.multi_face_landmarks:
                for face_landmarks in face_results.multi_face_landmarks:
                    # Convert landmarks to numpy array
                    landmarks_np = self._landmarks_to_numpy(face_landmarks.landmark, w, h)
                    
                    # Face-based violations
                    face_violations = await self._analyze_face(landmarks_np, current_time)
                    violations.extend(face_violations)
                    
                    # Hand analysis (if hands detected)
                    if hand_results.multi_hand_landmarks:
                        hand_violations = await self._analyze_hands(
                            hand_results.multi_hand_landmarks, landmarks_np, w, h, current_time
                        )
                        violations.extend(hand_violations)
            else:
                # No face detected
                no_face_violation = await self._handle_no_face(current_time)
                if no_face_violation:
                    violations.append(no_face_violation)
            
            # Filter violations based on cooldown
            filtered_violations = self._filter_violations(violations, current_time)
            
            return filtered_violations
            
        except Exception as e:
            logger.error(f"Frame analysis error: {e}")
            return []
    
    async def _detect_objects(self, frame: np.ndarray, timestamp: float) -> List[ViolationResult]:
        """Detect objects using YOLO"""
        violations = []
        
        try:
            results = self.yolo.predict(frame, conf=0.3, verbose=False)[0]
            
            persons = []
            phones = []
            suspicious_objects = []
            
            # Resolve class name mapping robustly across ultralytics versions
            names_map = getattr(results, 'names', None) or getattr(self.yolo, 'names', None) or getattr(self.yolo, 'model', None).names
            
            for box, conf, cls in zip(
                results.boxes.xyxy.tolist(),
                results.boxes.conf.tolist(),
                results.boxes.cls.tolist()
            ):
                class_index = int(cls)
                class_name = (
                    (names_map[class_index] if isinstance(names_map, dict) else names_map[class_index])
                    if names_map is not None and class_index in (names_map if isinstance(names_map, dict) else range(len(names_map)))
                    else 'unknown'
                )
                
                if class_name == 'person' and conf >= self.thresholds['person_confidence']:
                    persons.append({
                        'bbox': box,
                        'confidence': conf
                    })
                elif class_name in ['cell phone', 'phone'] and conf >= self.thresholds['phone_confidence']:
                    phones.append({
                        'bbox': box,
                        'confidence': conf
                    })
                elif class_name in ['book', 'laptop', 'tablet'] and conf >= self.thresholds['suspicious_object_confidence']:
                    suspicious_objects.append({
                        'bbox': box,
                        'confidence': conf,
                        'object': class_name
                    })
            
            # Multiple persons violation
            if len(persons) >= self.thresholds['multiple_person_count']:
                violations.append(ViolationResult(
                    type='multiple_persons',
                    description=f'Multiple people detected ({len(persons)} persons)',
                    severity='high',
                    confidence=max([p['confidence'] for p in persons]),
                    timestamp=timestamp,
                    bounding_boxes=[{
                        'x1': int(p['bbox'][0]), 'y1': int(p['bbox'][1]),
                        'x2': int(p['bbox'][2]), 'y2': int(p['bbox'][3])
                    } for p in persons]
                ))
            
            # Phone detection violation with temporal stability (≥2 of last 3 frames)
            self.state['phone_presence'].append(1 if len(phones) > 0 else 0)
            if sum(self.state['phone_presence']) >= 2 and phones:
                violations.append(ViolationResult(
                    type='phone_detected',
                    description='Mobile phone detected in frame',
                    severity='critical',
                    confidence=max([p['confidence'] for p in phones]),
                    timestamp=timestamp,
                    bounding_boxes=[{
                        'x1': int(p['bbox'][0]), 'y1': int(p['bbox'][1]),
                        'x2': int(p['bbox'][2]), 'y2': int(p['bbox'][3])
                    } for p in phones]
                ))

            # No person detected (empty chair) violation
            if not persons:
                violations.append(ViolationResult(
                    type='no_person',
                    description='No person detected in frame',
                    severity='high',
                    confidence=0.9,
                    timestamp=timestamp,
                    bounding_boxes=[]
                ))
            
            # Suspicious objects
            if suspicious_objects:
                for obj in suspicious_objects:
                    violations.append(ViolationResult(
                        type='suspicious_object',
                        description=f'Suspicious object detected: {obj["object"]}',
                        severity='medium',
                        confidence=obj['confidence'],
                        timestamp=timestamp,
                        bounding_boxes=[{
                            'x1': int(obj['bbox'][0]), 'y1': int(obj['bbox'][1]),
                            'x2': int(obj['bbox'][2]), 'y2': int(obj['bbox'][3])
                        }]
                    ))
            
        except Exception as e:
            logger.error(f"Object detection error: {e}")
        
        return violations
    
    async def _analyze_face(self, landmarks: np.ndarray, timestamp: float) -> List[ViolationResult]:
        """Analyze face for various violations"""
        violations = []
        
        try:
            # Speech detection
            speech_violation = await self._detect_speech(landmarks, timestamp)
            if speech_violation:
                violations.append(speech_violation)
            
            # Gaze detection
            gaze_violation = await self._detect_gaze_deviation(landmarks, timestamp)
            if gaze_violation:
                violations.append(gaze_violation)
            
            # Head pose analysis
            head_violation = await self._analyze_head_pose(landmarks, timestamp)
            if head_violation:
                violations.append(head_violation)
            
        except Exception as e:
            logger.error(f"Face analysis error: {e}")
        
        return violations
    
    async def _detect_speech(self, landmarks: np.ndarray, timestamp: float) -> Optional[ViolationResult]:
        """Advanced speech detection using mouth aspect ratios"""
        try:
            # Calculate mouth aspect ratios
            mar_outer = self._calculate_mar_outer(landmarks)
            mar_inner = self._calculate_mar_inner(landmarks)
            lip_distance = self._calculate_lip_distance(landmarks)
            
            # Store in history
            speech_data = {
                'mar_outer': mar_outer,
                'mar_inner': mar_inner,
                'lip_distance': lip_distance,
                'timestamp': timestamp
            }
            self.state['speech_history'].append(speech_data)
            
            # Analyze speech patterns with hysteresis and min-duration
            if len(self.state['speech_history']) >= 5:
                recent_data = list(self.state['speech_history'])[-5:]
                outer_violations = sum(1 for d in recent_data if d['mar_outer'] > self.thresholds['speech_mar_outer'])
                inner_violations = sum(1 for d in recent_data if d['mar_inner'] > self.thresholds['speech_mar_inner'])
                outer_variance = np.var([d['mar_outer'] for d in recent_data])

                enter = (outer_violations >= 3 or inner_violations >= 3) and outer_variance > 0.001
                exit_cond = (mar_outer < (float(os.getenv('MAR_EXIT', '0.22'))))

                if enter and not self.state['speech_active']:
                    self.state['speech_active'] = True
                    self.state['speech_enter_time'] = timestamp
                elif self.state['speech_active'] and exit_cond:
                    self.state['speech_active'] = False

                if self.state['speech_active'] and (timestamp - self.state['speech_enter_time']) * 1000 >= self.min_violation_ms:
                    confidence = min(0.95, (outer_violations + inner_violations) / 10.0 + outer_variance * 8)
                    return ViolationResult(
                        type='speaking',
                        description=f'Speaking detected (MAR: {mar_outer:.3f})',
                        severity='high',
                        confidence=confidence,
                        timestamp=timestamp,
                        metrics={
                            'mar_outer': mar_outer,
                            'mar_inner': mar_inner,
                            'lip_distance': lip_distance,
                            'movement_variance': outer_variance
                        }
                    )
            
        except Exception as e:
            logger.error(f"Speech detection error: {e}")
        
        return None
    
    async def _detect_gaze_deviation(self, landmarks: np.ndarray, timestamp: float) -> Optional[ViolationResult]:
        """Detect when student is looking away from screen"""
        try:
            # Calculate iris positions relative to eye corners
            left_iris = landmarks[self.landmarks['left_iris']][:2]
            right_iris = landmarks[self.landmarks['right_iris']][:2]
            
            left_outer = landmarks[self.landmarks['left_eye_outer']][:2]
            left_inner = landmarks[self.landmarks['left_eye_inner']][:2]
            right_outer = landmarks[self.landmarks['right_eye_outer']][:2]
            right_inner = landmarks[self.landmarks['right_eye_inner']][:2]
            
            # Calculate gaze deviation
            left_deviation = self._calculate_gaze_deviation(left_iris, left_outer, left_inner)
            right_deviation = self._calculate_gaze_deviation(right_iris, right_outer, right_inner)
            
            avg_deviation = (abs(left_deviation) + abs(right_deviation)) / 2
            
            # Store in history
            self.state['gaze_history'].append({
                'deviation': avg_deviation,
                'timestamp': timestamp
            })
            
            # Hysteresis + min-duration for gaze
            if len(self.state['gaze_history']) >= 5:
                recent_deviations = [g['deviation'] for g in list(self.state['gaze_history'])[-5:]]
                avg_recent_deviation = float(np.mean(recent_deviations))
                enter = avg_recent_deviation > self.thresholds['gaze_deviation']
                exit_cond = avg_recent_deviation < self.thresholds['gaze_deviation_exit']

                if enter and not self.state['gaze_active']:
                    self.state['gaze_active'] = True
                    self.state['gaze_enter_time'] = timestamp
                elif self.state['gaze_active'] and exit_cond:
                    self.state['gaze_active'] = False

                if self.state['gaze_active'] and (timestamp - self.state['gaze_enter_time']) * 1000 >= self.min_violation_ms:
                    return ViolationResult(
                        type='looking_away',
                        description=f'Looking away from screen (deviation: {avg_recent_deviation:.2f})',
                        severity='medium',
                        confidence=min(0.95, avg_recent_deviation / self.thresholds['gaze_deviation']),
                        timestamp=timestamp,
                        metrics={
                            'left_deviation': left_deviation,
                            'right_deviation': right_deviation,
                            'average_deviation': avg_deviation
                        }
                    )
            
        except Exception as e:
            logger.error(f"Gaze detection error: {e}")
        
        return None
    
    async def _analyze_head_pose(self, landmarks: np.ndarray, timestamp: float) -> Optional[ViolationResult]:
        """Analyze head pose for excessive movement"""
        try:
            # Get 2D points for pose estimation
            image_points = np.array([
                landmarks[self.landmarks['nose_tip']][:2],
                landmarks[self.landmarks['chin']][:2],
                landmarks[self.landmarks['left_eye_outer']][:2],
                landmarks[self.landmarks['right_eye_outer']][:2],
                landmarks[self.landmarks['mouth_left']][:2],
                landmarks[self.landmarks['mouth_right']][:2]
            ], dtype=np.float64)
            
            # Solve PnP
            success, rotation_vector, translation_vector = cv2.solvePnP(
                self.model_points,
                image_points,
                self.camera_matrix,
                self.dist_coeffs
            )
            
            if success:
                # Convert rotation vector to Euler angles
                rotation_matrix, _ = cv2.Rodrigues(rotation_vector)
                angles = self._rotation_matrix_to_euler_angles(rotation_matrix)
                yaw, pitch, roll = angles
                
                # Store in history
                self.state['head_pose_history'].append({
                    'yaw': yaw,
                    'pitch': pitch,
                    'roll': roll,
                    'timestamp': timestamp
                })
                
                # Analyze movement with hysteresis + min-duration
                if len(self.state['head_pose_history']) >= 12:
                    recent_poses = list(self.state['head_pose_history'])[-12:]
                    yaw_std = float(np.std([p['yaw'] for p in recent_poses]))
                    enter = yaw_std > self.thresholds['head_movement_std']
                    exit_cond = yaw_std < self.thresholds['head_movement_std_exit']

                    if enter and not self.state['head_active']:
                        self.state['head_active'] = True
                        self.state['head_enter_time'] = timestamp
                    elif self.state['head_active'] and exit_cond:
                        self.state['head_active'] = False

                    if self.state['head_active'] and (timestamp - self.state['head_enter_time']) * 1000 >= self.min_violation_ms:
                        return ViolationResult(
                            type='head_movement',
                            description=f'Excessive head movement detected (std: {yaw_std:.2f})',
                            severity='medium',
                            confidence=min(0.95, yaw_std / (self.thresholds['head_movement_std'] * 2)),
                            timestamp=timestamp,
                            metrics={
                                'yaw': yaw,
                                'pitch': pitch,
                                'roll': roll,
                                'movement_std': yaw_std
                            }
                        )
            
        except Exception as e:
            logger.error(f"Head pose analysis error: {e}")
        
        return None
    
    async def _analyze_hands(self, hand_landmarks, face_landmarks: np.ndarray, w: int, h: int, timestamp: float) -> List[ViolationResult]:
        """Analyze hand positions for covering face"""
        violations = []
        
        try:
            # Get face center and key points
            nose_pos = face_landmarks[self.landmarks['nose_tip']][:2]
            mouth_center = (
                face_landmarks[self.landmarks['mouth_left']][:2] + 
                face_landmarks[self.landmarks['mouth_right']][:2]
            ) / 2
            
            # Check each hand
            for hand in hand_landmarks:
                hand_points = []
                for landmark in hand.landmark:
                    x, y = int(landmark.x * w), int(landmark.y * h)
                    hand_points.append((x, y))
                
                # Check if hand is near face
                for hand_point in hand_points:
                    nose_distance = np.linalg.norm(np.array(hand_point) - nose_pos)
                    mouth_distance = np.linalg.norm(np.array(hand_point) - mouth_center)
                    
                    if (nose_distance < self.thresholds['hand_face_distance'] or 
                        mouth_distance < self.thresholds['hand_face_distance']):
                        
                        violations.append(ViolationResult(
                            type='hand_covering',
                            description='Hand covering face detected',
                            severity='medium',
                            confidence=0.8,
                            timestamp=timestamp,
                            metrics={
                                'nose_distance': nose_distance,
                                'mouth_distance': mouth_distance
                            }
                        ))
                        break
            
        except Exception as e:
            logger.error(f"Hand analysis error: {e}")
        
        return violations
    
    async def _handle_no_face(self, timestamp: float) -> Optional[ViolationResult]:
        """Handle case when no face is detected"""
        return ViolationResult(
            type='no_face',
            description='No face detected in frame',
            severity='high',
            confidence=0.9,
            timestamp=timestamp
        )
    
    def _filter_violations(self, violations: List[ViolationResult], current_time: float) -> List[ViolationResult]:
        """Filter violations based on cooldown periods"""
        filtered = []
        
        for violation in violations:
            violation_type = violation.type
            cooldown = self.cooldown_periods.get(violation_type, 5)
            
            last_time = self.state['violation_cooldown'].get(violation_type, 0)
            
            if current_time - last_time >= cooldown:
                filtered.append(violation)
                self.state['violation_cooldown'][violation_type] = current_time
        
        return filtered
    
    def _landmarks_to_numpy(self, landmarks, w: int, h: int) -> np.ndarray:
        """Convert MediaPipe landmarks to numpy array"""
        points = []
        for landmark in landmarks:
            x, y = int(landmark.x * w), int(landmark.y * h)
            points.append([x, y, landmark.z])
        return np.array(points)
    
    def _calculate_mar_outer(self, landmarks: np.ndarray) -> float:
        """Calculate outer mouth aspect ratio"""
        try:
            # Outer mouth points
            outer_points = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291]
            outer_lower = [146, 91, 181, 84, 17, 314, 405, 321, 375]
            
            # Calculate vertical distances
            vertical_dists = []
            for i in range(min(len(outer_points), len(outer_lower))):
                upper = landmarks[outer_points[i]][:2]
                lower = landmarks[outer_lower[i]][:2]
                dist = np.linalg.norm(upper - lower)
                vertical_dists.append(dist)
            
            # Calculate horizontal distance (mouth width)
            left_corner = landmarks[61][:2]
            right_corner = landmarks[291][:2]
            horizontal_dist = np.linalg.norm(left_corner - right_corner)
            
            if horizontal_dist > 0:
                return np.mean(vertical_dists) / horizontal_dist
            return 0.0
            
        except Exception:
            return 0.0
    
    def _calculate_mar_inner(self, landmarks: np.ndarray) -> float:
        """Calculate inner mouth aspect ratio"""
        try:
            # Inner mouth points
            inner_upper = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]
            inner_lower = [324, 318, 402, 317, 14, 87, 178, 88, 95]
            
            # Calculate vertical distances
            vertical_dists = []
            for i in range(min(len(inner_upper), len(inner_lower))):
                upper = landmarks[inner_upper[i]][:2]
                lower = landmarks[inner_lower[i]][:2]
                dist = np.linalg.norm(upper - lower)
                vertical_dists.append(dist)
            
            # Calculate inner width
            inner_left = landmarks[78][:2]
            inner_right = landmarks[308][:2]
            inner_width = np.linalg.norm(inner_left - inner_right)
            
            if inner_width > 0:
                return np.mean(vertical_dists) / inner_width
            return 0.0
            
        except Exception:
            return 0.0
    
    def _calculate_lip_distance(self, landmarks: np.ndarray) -> float:
        """Calculate distance between upper and lower lip centers"""
        try:
            upper_lip = landmarks[13][:2]  # Upper lip center
            lower_lip = landmarks[14][:2]  # Lower lip center
            return np.linalg.norm(upper_lip - lower_lip)
        except Exception:
            return 0.0
    
    def _calculate_gaze_deviation(self, iris_pos: np.ndarray, eye_outer: np.ndarray, eye_inner: np.ndarray) -> float:
        """Calculate gaze deviation from center"""
        try:
            eye_center = (eye_outer + eye_inner) / 2
            eye_width = np.linalg.norm(eye_outer - eye_inner)
            
            if eye_width > 0:
                deviation = (iris_pos[0] - eye_center[0]) / (eye_width / 2)
                return float(deviation)
            return 0.0
        except Exception:
            return 0.0
    
    def _rotation_matrix_to_euler_angles(self, R: np.ndarray) -> Tuple[float, float, float]:
        """Convert rotation matrix to Euler angles"""
        try:
            sy = np.sqrt(R[0, 0] * R[0, 0] + R[1, 0] * R[1, 0])
            
            singular = sy < 1e-6
            
            if not singular:
                x = np.arctan2(R[2, 1], R[2, 2])
                y = np.arctan2(-R[2, 0], sy)
                z = np.arctan2(R[1, 0], R[0, 0])
            else:
                x = np.arctan2(-R[1, 2], R[1, 1])
                y = np.arctan2(-R[2, 0], sy)
                z = 0
            
            return float(np.degrees(y)), float(np.degrees(x)), float(np.degrees(z))
        except Exception:
            return 0.0, 0.0, 0.0
    
    def create_person_bounding_box(self, frame: np.ndarray) -> tuple:
        """Create frame with person bounding box for student monitoring.
        Returns (annotated_frame, person_detected: bool)
        """
        annotated = frame.copy()
        person_detected = False
        
        try:
            # Detect person using YOLO
            results = self.yolo.predict(frame, conf=0.3, verbose=False)[0]
            
            for box, conf, cls in zip(
                results.boxes.xyxy.tolist(),
                results.boxes.conf.tolist(),
                results.boxes.cls.tolist()
            ):
                names_map = getattr(results, 'names', None) or getattr(self.yolo, 'names', None) or getattr(self.yolo, 'model', None).names
                class_index = int(cls)
                class_name = (
                    (names_map[class_index] if isinstance(names_map, dict) else names_map[class_index])
                    if names_map is not None and class_index in (names_map if isinstance(names_map, dict) else range(len(names_map)))
                    else 'unknown'
                )
                
                if class_name == 'person' and conf >= 0.5:
                    person_detected = True
                    x1, y1, x2, y2 = map(int, box)
                    
                    # Draw green bounding box for person
                    cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 255, 0), 2)
                    
                    # Add "MONITORING" label
                    cv2.putText(annotated, "MONITORING", (x1, y1 - 10),
                              cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)
                    break
            
            # Add monitoring status
            status_text = "PROCTORING ACTIVE" if person_detected else "NO PERSON DETECTED"
            status_color = (0, 255, 0) if person_detected else (0, 0, 255)
            cv2.putText(annotated, status_text, (10, 30),
                       cv2.FONT_HERSHEY_SIMPLEX, 0.7, status_color, 2)
            
            # Add timestamp
            timestamp_text = f"Live: {time.strftime('%H:%M:%S')}"
            cv2.putText(annotated, timestamp_text, (10, annotated.shape[0] - 10),
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
            
        except Exception as e:
            logger.error(f"Person bounding box error: {e}")
        
        return annotated, person_detected
    
    def create_annotated_frame(self, frame: np.ndarray, violations: List[ViolationResult]) -> np.ndarray:
        """Create annotated frame with violation overlays for admin"""
        annotated = frame.copy()
        
        try:
            # Draw bounding boxes for violations
            for violation in violations:
                if violation.bounding_boxes:
                    color = self._get_severity_color(violation.severity)
                    
                    for bbox in violation.bounding_boxes:
                        x1, y1, x2, y2 = bbox['x1'], bbox['y1'], bbox['x2'], bbox['y2']
                        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
                        
                        # Add label
                        label = f"{violation.type.upper()}"
                        cv2.putText(annotated, label, (x1, y1 - 10),
                                  cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
            
            # Add violation summary
            if violations:
                y_offset = 30
                for i, violation in enumerate(violations[:5]):  # Show max 5 violations
                    color = self._get_severity_color(violation.severity)
                    text = f"{violation.type}: {violation.description[:50]}..."
                    cv2.putText(annotated, text, (10, y_offset),
                              cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1)
                    y_offset += 25
            
            # Add timestamp
            timestamp_text = f"VIOLATION: {time.strftime('%H:%M:%S')}"
            cv2.putText(annotated, timestamp_text, (10, annotated.shape[0] - 10),
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 2)
            
        except Exception as e:
            logger.error(f"Frame annotation error: {e}")
        
        return annotated
    
    def _get_severity_color(self, severity: str) -> Tuple[int, int, int]:
        """Get color based on violation severity"""
        colors = {
            'low': (0, 255, 0),      # Green
            'medium': (0, 255, 255),  # Yellow
            'high': (0, 165, 255),    # Orange
            'critical': (0, 0, 255)   # Red
        }
        return colors.get(severity, (128, 128, 128))  # Gray for unknown

# Global instance
proctoring_engine = AdvancedProctoringEngine()