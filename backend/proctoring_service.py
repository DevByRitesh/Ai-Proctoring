import cv2
import numpy as np
import mediapipe as mp
from ultralytics import YOLO
import asyncio
from datetime import datetime
from collections import deque
import base64
from io import BytesIO
from PIL import Image
import os
import csv
import html
from face_recognition_service import face_service

class SpeechState:
    def __init__(self):
        self.mar_out_buf = deque(maxlen=20)
        self.mar_in_buf = deque(maxlen=20)
        self.speak_hist = deque(maxlen=10)
        self.mar_out_ema = None
        self.mar_in_ema = None
        self.width_baseline = None
        self.base_collect = []
        self.base_ready = False
        self.thr_out = 0.28
        self.thr_in = 0.18
        self.thr_dist = 8.0

    def update_baseline(self, m_out, m_in, vdist):
        if not True or self.base_ready:  # ENABLE_BASELINE
            return
        # collect only when motion is low (use inner buffer std as proxy)
        self.mar_in_buf.append(m_in)
        if len(self.mar_in_buf) >= 10:
            if np.std(list(self.mar_in_buf)[-10:]) < 0.010:  # BASELINE_MAX_MOTION_STD
                self.base_collect.append((m_out, m_in, vdist))
        if len(self.base_collect) >= 60:  # BASELINE_FRAMES
            data = np.array(self.base_collect)
            base_out = float(np.median(data[:,0]))
            base_in = float(np.median(data[:,1]))
            base_vd = float(np.median(data[:,2]))
            self.thr_out = max(0.28, base_out + 0.06)  # MAR_SPEAK_THRESHOLD_OUTER_BASE + BASELINE_OUTER_ADD
            self.thr_in = max(0.18, base_in + 0.04)    # MAR_SPEAK_THRESHOLD_INNER_BASE + BASELINE_INNER_ADD
            self.thr_dist = max(8.0, base_vd + 3.0)    # LIP_DISTANCE_THRESHOLD_BASE + BASELINE_VDIST_ADD
            self.base_ready = True

    def smooth(self, val, prev, alpha=0.3):
        return val if prev is None else (alpha*val + (1-alpha)*prev)

    def decide(self, pts, m_out, m_in, vdist):
        # EMA smoothing to reduce jitter
        self.mar_out_ema = self.smooth(m_out, self.mar_out_ema, alpha=0.3)
        self.mar_in_ema = self.smooth(m_in, self.mar_in_ema, alpha=0.3)
        mo = self.mar_out_ema if self.mar_out_ema is not None else m_out
        mi = self.mar_in_ema if self.mar_in_ema is not None else m_in

        self.mar_out_buf.append(mo)
        self.mar_in_buf.append(mi)

        # thresholds (adaptive if baseline ready)
        thr_out = self.thr_out
        thr_in = self.thr_in
        thr_dist = self.thr_dist

        # primary votes
        v_out = (mo > thr_out)
        v_in = (mi > thr_in)
        v_dist = (vdist > thr_dist)

        # movement votes
        v_mov_out = False
        v_mov_in = False
        if len(self.mar_out_buf) > 5:
            v_mov_out = np.std(list(self.mar_out_buf)[-10:]) > 0.015  # MAR_MOVEMENT_STD_OUTER
        if len(self.mar_in_buf) > 5:
            v_mov_in = np.std(list(self.mar_in_buf)[-10:]) > 0.010    # MAR_MOVEMENT_STD_INNER

        # confidence
        conf_parts = []
        if mo > 0: conf_parts.append(min(mo / thr_out, 2.0) * 0.30)
        if mi > 0: conf_parts.append(min(mi / thr_in, 2.0) * 0.40)
        if vdist > 0: conf_parts.append(min(vdist / thr_dist, 2.0) * 0.20)
        if v_mov_out: conf_parts.append(0.05)
        if v_mov_in: conf_parts.append(0.15)
        confidence = min(sum(conf_parts), 1.0)

        # smile-guard: if width expands but vertical is small, suppress
        width = self.mouth_width(pts)
        if self.width_baseline is None:
            self.width_baseline = width
        width_gain = (width / max(self.width_baseline, 1e-6)) if self.width_baseline else 1.0
        if width_gain > 1.08 and vdist < 7.0:  # SMILE_WIDTH_GAIN, SMILE_MAX_VDIST
            v_out = False
            v_in = False
            v_dist = False

        votes = [v_out, v_in, v_dist, v_mov_out, v_mov_in]
        if True:  # REQUIRE_TWO_VOTES
            speaking = (sum(votes) >= 2) and (confidence > 0.45)  # CONFIDENCE_MIN
        else:
            speaking = (sum(votes) >= 1) and (confidence > 0.45)

        # temporal persistence
        self.speak_hist.append(1 if speaking else 0)
        speaking_persist = (sum(self.speak_hist) >= 6)  # SPEAK_MIN_COUNT

        metrics = {
            "mar_outer": mo,
            "mar_inner": mi,
            "lip_distance": vdist,
            "outer_speaking": v_out,
            "inner_speaking": v_in,
            "distance_speaking": v_dist,
            "movement_speaking": v_mov_out or v_mov_in,
            "votes": int(sum(votes)),
            "width_gain": width_gain,
            "thr_out": thr_out, "thr_in": thr_in, "thr_dist": thr_dist,
        }
        return speaking_persist, confidence, metrics

    def mouth_width(self, pts):
        left_corner = pts[61][:2]  # IDX['mouth_left']
        right_corner = pts[291][:2]  # IDX['mouth_right']
        return float(np.linalg.norm(np.array(left_corner) - np.array(right_corner)))

class ProctoringService:
    def __init__(self):
        # Initialize YOLO
        try:
            self.yolo = YOLO('yolov8n.pt')
        except:
            # Download if not exists
            import subprocess
            subprocess.run(['yolo', 'download', 'model=yolov8n.pt'])
            self.yolo = YOLO('yolov8n.pt')
        
        # Initialize MediaPipe with enhanced settings
        self.mp_face_mesh = mp.solutions.face_mesh
        self.mp_hands = mp.solutions.hands
        self.face_mesh = self.mp_face_mesh.FaceMesh(
            static_image_mode=False,
            max_num_faces=2,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.7  # Higher tracking confidence to reduce jitter
        )
        self.hands = self.mp_hands.Hands(
            static_image_mode=False,
            max_num_hands=2,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )
        
        # Enhanced Configuration - False-Positive Resistant
        self.PERSON_CONF = 0.35
        self.PHONE_CONF = 0.35
        self.OTHER_CONF = 0.35
        self.IOU_EMPTY_CHAIR = 0.25
        self.MULTI_PERSON_COUNT = 2
        
        # Head movement thresholds
        self.HEAD_MOVE_YAW_THRESHOLD = 25.0
        self.HEAD_MOVEMENT_VARIANCE_WINDOW = 20
        self.HEAD_MOVEMENT_STD_THRESHOLD = 8.0
        
        # Speech detection thresholds (tuned to reduce false positives)
        self.MAR_SPEAK_THRESHOLD_OUTER_BASE = 0.28   # was 0.25
        self.MAR_SPEAK_THRESHOLD_INNER_BASE = 0.18   # was 0.15
        self.LIP_DISTANCE_THRESHOLD_BASE = 8.0       # was 6.0 (pixels)
        
        # Temporal smoothing and persistence
        self.MAR_MOVEMENT_WINDOW = 20                # was 15
        self.MAR_MOVEMENT_STD_OUTER = 0.015          # was 0.012
        self.MAR_MOVEMENT_STD_INNER = 0.010          # was 0.008
        self.SPEAK_HIST_LEN = 10                      # frames
        self.SPEAK_MIN_COUNT = 6                      # require >=6 positives in last 10
        
        # Decision rule tightening
        self.CONFIDENCE_MIN = 0.45                    # require combined conf > 0.45
        self.REQUIRE_TWO_VOTES = True                 # require 2+ votes
        
        # Smile-guard (mouth width big, vertical small => likely smile)
        self.SMILE_WIDTH_GAIN = 1.08                  # width increase threshold vs baseline
        self.SMILE_MAX_VDIST = 7.0                    # px maximum vertical to still be considered smile
        
        # Baseline collection (adaptive thresholds)
        self.ENABLE_BASELINE = True
        self.BASELINE_FRAMES = 60                     # initial stable frames to collect baseline
        self.BASELINE_MAX_MOTION_STD = 0.010          # only collect when inner MAR std small
        self.BASELINE_OUTER_ADD = 0.06                # add on top of baseline
        self.BASELINE_INNER_ADD = 0.04
        self.BASELINE_VDIST_ADD = 3.0                 # px add
        
        # Eye gaze
        self.EYE_GAZE_THRESHOLD = 0.28
        
        # State tracking
        self.head_yaw_history = deque(maxlen=self.HEAD_MOVEMENT_VARIANCE_WINDOW)
        self.last_violation_time = {}
        self.cooldown_seconds = 1.0
        
        # Enhanced facial landmark indices
        self.IDX = {
            'nose_tip': 1, 'chin': 152,
            'left_eye_outer': 33, 'right_eye_outer': 263,
            'mouth_left': 61, 'mouth_right': 291,
            'left_iris': 468, 'right_iris': 473,
            'upper_lip_center': 13, 'lower_lip_center': 14,
            'inner_upper': [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308],
            'inner_lower': [324, 318, 402, 317, 14, 87, 178, 88, 95],
            'outer_upper': [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291],
            'outer_lower': [146, 91, 181, 84, 17, 314, 405, 321, 375],
        }
        
        # 3D model points for head pose
        self.MODEL_3D_POINTS = np.array([
            (0.0, 0.0, 0.0),
            (0.0, -63.6, -12.5),
            (-43.3, 32.7, -26.0),
            (43.3, 32.7, -26.0), 
            (-28.9, -28.9, -24.1),
            (28.9, -28.9, -24.1)
        ], dtype=np.float64)
        
        # Initialize speech state
        self.speech_state = SpeechState()
        
        # Face verification state
        self.face_verified_users = set()
        self.face_verification_cooldown = 30  # seconds
    
    def convert_numpy_types(self, obj):
        """Convert numpy types to native Python types for JSON serialization"""
        import numpy as np
        if isinstance(obj, np.ndarray):
            return obj.tolist()
        elif isinstance(obj, (np.bool_, np.bool8)):
            return bool(obj)
        elif isinstance(obj, (np.int_, np.intc, np.intp, np.int8, np.int16, np.int32, np.int64)):
            return int(obj)
        elif isinstance(obj, (np.float_, np.floating, np.float16, np.float32, np.float64)):
            return float(obj)
        elif isinstance(obj, dict):
            return {key: self.convert_numpy_types(value) for key, value in obj.items()}
        elif isinstance(obj, list):
            return [self.convert_numpy_types(item) for item in obj]
        elif isinstance(obj, tuple):
            return tuple(self.convert_numpy_types(item) for item in obj)
        else:
            return obj
    
    def decode_frame(self, base64_str):
        """Decode base64 image to numpy array"""
        try:
            img_data = base64.b64decode(base64_str.split(',')[1] if ',' in base64_str else base64_str)
            img = Image.open(BytesIO(img_data))
            return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
        except Exception as e:
            print(f"Error decoding frame: {e}")
            return None
    
    def bbox_iou(self, boxA, boxB):
        """Calculate Intersection over Union of two bounding boxes"""
        xa = max(boxA[0], boxB[0]); ya = max(boxA[1], boxB[1])
        xb = min(boxA[2], boxB[2]); yb = min(boxA[3], boxB[3])
        inter_w = max(0, xb - xa); inter_h = max(0, yb - ya)
        inter = inter_w * inter_h
        areaA = (boxA[2]-boxA[0])*(boxA[3]-boxA[1])
        areaB = (boxB[2]-boxB[0])*(boxB[3]-boxB[1])
        union = areaA + areaB - inter
        return 0.0 if union == 0 else inter/union

    def mediapipe_landmarks_to_np(self, landmarks, img_w, img_h):
        """Convert MediaPipe landmarks to numpy array"""
        pts = []
        for lm in landmarks:
            pts.append((int(lm.x * img_w), int(lm.y * img_h), lm.z))
        return np.array(pts)
    
    def detect_yolo_objects(self, frame):
        """Enhanced YOLO detection with chairs and better classification"""
        results = self.yolo.predict(frame, imgsz=640, conf=self.PERSON_CONF, verbose=False)[0]
        
        persons = []
        phones = []
        chairs = []
        
        for box in results.boxes:
            cls_id = int(box.cls[0])
            conf = float(box.conf[0])
            bbox = box.xyxy[0].cpu().numpy()
            
            class_name = results.names[cls_id]
            
            if class_name == 'person' and conf >= self.PERSON_CONF:
                persons.append(bbox)
            elif class_name in ('cell phone', 'cellphone', 'phone') and conf >= self.PHONE_CONF:
                phones.append(bbox)
            elif class_name == 'chair' and conf >= self.OTHER_CONF:
                chairs.append(bbox)
        
        return persons, phones, chairs
    
    def mouth_width(self, pts):
        """Calculate mouth width"""
        left_corner = pts[self.IDX['mouth_left']][:2]
        right_corner = pts[self.IDX['mouth_right']][:2]
        return float(np.linalg.norm(np.array(left_corner) - np.array(right_corner)))

    def mar_outer(self, pts):
        """Calculate outer Mouth Aspect Ratio"""
        try:
            upper_pts = [pts[i][:2] for i in self.IDX['outer_upper'][:5]]
            lower_pts = [pts[i][:2] for i in self.IDX['outer_lower'][:5]]
            vds = [np.linalg.norm(np.array(up) - np.array(lp)) for up, lp in zip(upper_pts, lower_pts)]
            width = self.mouth_width(pts)
            if width < 1e-6: return 0.0
            return float(np.mean(vds)/width)
        except Exception:
            return 0.0

    def mar_inner(self, pts):
        """Calculate inner Mouth Aspect Ratio"""
        try:
            upper_pts = [pts[i][:2] for i in self.IDX['inner_upper'][:5]]
            lower_pts = [pts[i][:2] for i in self.IDX['inner_lower'][:5]]
            vds = [np.linalg.norm(np.array(up) - np.array(lp)) for up, lp in zip(upper_pts, lower_pts)]
            inner_left = pts[78][:2]; inner_right = pts[308][:2]
            inner_width = np.linalg.norm(np.array(inner_left) - np.array(inner_right))
            if inner_width < 1e-6: return 0.0
            return float(np.mean(vds)/(inner_width + 1e-6))
        except Exception:
            return 0.0

    def lips_vertical_distance(self, pts):
        """Calculate vertical distance between lips"""
        try:
            top_center = pts[self.IDX['upper_lip_center']][:2]
            bottom_center = pts[self.IDX['lower_lip_center']][:2]
            return float(np.linalg.norm(np.array(top_center) - np.array(bottom_center)))
        except Exception:
            return 0.0

    def estimate_head_pose(self, pts2d, camera_matrix, dist_coeffs=np.zeros((4,1))):
        """Enhanced head pose estimation using solvePnP"""
        success, rotation_vec, translation_vec = cv2.solvePnP(
            self.MODEL_3D_POINTS, pts2d.astype(np.float64), camera_matrix, dist_coeffs,
            flags=cv2.SOLVEPNP_ITERATIVE
        )
        if not success:
            return None
        rmat, _ = cv2.Rodrigues(rotation_vec)
        proj_matrix = np.hstack((rmat, translation_vec))
        _, _, _, _, _, _, euler_angles = cv2.decomposeProjectionMatrix(proj_matrix)
        pitch, yaw, roll = float(euler_angles[0]), float(euler_angles[1]), float(euler_angles[2])
        return (yaw, pitch, roll)

    def eye_iris_offset(self, eye_outer, eye_inner, iris_center):
        """Calculate eye iris offset for gaze detection"""
        ex, ey = eye_outer; ix, iy = eye_inner; cx, cy = iris_center
        bx = (ex + ix) / 2; by = (ey + iy) / 2
        w = abs(ex - ix); h = w * 0.6 if w>0 else 1.0
        dx = (cx - bx) / (w/2 + 1e-6)
        dy = (cy - by) / (h/2 + 1e-6)
        return dx, dy
    
    def check_cooldown(self, violation_type):
        """Check if enough time has passed since last violation of this type"""
        now = datetime.now().timestamp()
        if violation_type in self.last_violation_time:
            if now - self.last_violation_time[violation_type] < self.cooldown_seconds:
                return False
        self.last_violation_time[violation_type] = now
        return True
    
    async def process_frame(self, frame_data, user_id=None):
        """Enhanced frame processing with comprehensive violation detection"""
        frame = self.decode_frame(frame_data)
        if frame is None:
            return None
        
        violations = []
        
        # Face verification for user identity
        if user_id and user_id not in self.face_verified_users:
            verified, confidence, message = face_service.verify_face(user_id, frame_data)
            if not verified:
                violations.append({
                    'type': 'identity_verification_failed',
                    'description': f'Face verification failed: {message}',
                    'severity': 'critical',
                    'face_verification': {
                        'verified': verified,
                        'confidence': confidence,
                        'message': message
                    }
                })
            else:
                self.face_verified_users.add(user_id)
                print(f"Face verified for user {user_id} with confidence {confidence:.2f}")
        img_h, img_w = frame.shape[:2]
        
        # Camera matrix for head pose estimation
        focal_length = img_w
        center = (img_w/2, img_h/2)
        camera_matrix = np.array([
            [focal_length, 0, center[0]],
            [0, focal_length, center[1]],
            [0, 0, 1]
        ], dtype="double")
        
        # Enhanced YOLO Detection
        persons, phones, chairs = self.detect_yolo_objects(frame)
        
        # Multi-person detection
        if len(persons) >= self.MULTI_PERSON_COUNT and self.check_cooldown('multi_person'):
            violations.append({
                'type': 'multiple_persons',
                'description': f'Multiple persons detected ({len(persons)})',
                'severity': 'high',
                'bounding_boxes': [box.tolist() if hasattr(box, 'tolist') else list(box) for box in persons]
            })
        
        # Empty chair detection
        empty_chair_flag = False
        for chair in chairs:
            cbox = chair[:4]
            overlapped = any(self.bbox_iou(cbox, p[:4]) > self.IOU_EMPTY_CHAIR for p in persons)
            if not overlapped:
                empty_chair_flag = True
                break
        
        if empty_chair_flag and self.check_cooldown('empty_chair'):
            violations.append({
                'type': 'empty_chair',
                'description': 'Empty chair detected (person may have left)',
                'severity': 'high',
                'bounding_boxes': [box.tolist() if hasattr(box, 'tolist') else list(box) for box in chairs]
            })
        
        # Phone detection
        if len(phones) > 0 and self.check_cooldown('phone'):
            violations.append({
                'type': 'unauthorized_device',
                'description': 'Mobile phone detected',
                'severity': 'critical',
                'bounding_boxes': [box.tolist() if hasattr(box, 'tolist') else list(box) for box in phones]
            })
        
        # No person detection
        if len(persons) == 0 and self.check_cooldown('no_person'):
            violations.append({
                'type': 'no_person',
                'description': 'No person detected in frame',
                'severity': 'high',
                'bounding_boxes': []
            })
        
        # Periodic face re-verification for verified users
        if user_id and user_id in self.face_verified_users and self.check_cooldown(f'reverify_{user_id}'):
            verified, confidence, message = face_service.verify_face(user_id, frame_data)
            if not verified:
                self.face_verified_users.discard(user_id)  # Remove from verified set
                violations.append({
                    'type': 'identity_changed',
                    'description': f'Person identity changed during exam: {message}',
                    'severity': 'critical',
                    'face_verification': {
                        'verified': verified,
                        'confidence': confidence,
                        'message': message
                    }
                })
            # Update cooldown for re-verification
            self.last_violation_time[f'reverify_{user_id}'] = datetime.now().timestamp() + self.face_verification_cooldown
        
        # Enhanced MediaPipe Face Detection
        frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        face_results = self.face_mesh.process(frame_rgb)
        hand_results = self.hands.process(frame_rgb)
        
        # Hand landmarks
        hand_landmark_points = []
        if hand_results.multi_hand_landmarks:
            for hland in hand_results.multi_hand_landmarks:
                for hl in hland.landmark:
                    hx, hy = int(hl.x * img_w), int(hl.y * img_h)
                    hand_landmark_points.append((hx, hy))
        
        if face_results.multi_face_landmarks:
            for face_landmarks in face_results.multi_face_landmarks:
                lm = face_landmarks.landmark
                pts = self.mediapipe_landmarks_to_np(lm, img_w, img_h)
                
                # Enhanced head pose estimation
                try:
                    p2d = np.array([
                        (pts[self.IDX['nose_tip']][0], pts[self.IDX['nose_tip']][1]),
                        (pts[self.IDX['chin']][0], pts[self.IDX['chin']][1]),
                        (pts[self.IDX['left_eye_outer']][0], pts[self.IDX['left_eye_outer']][1]),
                        (pts[self.IDX['right_eye_outer']][0], pts[self.IDX['right_eye_outer']][1]),
                        (pts[self.IDX['mouth_left']][0], pts[self.IDX['mouth_left']][1]),
                        (pts[self.IDX['mouth_right']][0], pts[self.IDX['mouth_right']][1]),
                    ], dtype=np.float64)
                except Exception:
                    continue
                
                head_pose = self.estimate_head_pose(p2d, camera_matrix)
                yaw, pitch, roll = (0,0,0)
                if head_pose is not None:
                    yaw, pitch, roll = head_pose
                self.head_yaw_history.append(yaw)
                
                # Enhanced gaze detection
                left_outer = (pts[33][0], pts[33][1])
                right_outer = (pts[263][0], pts[263][1])
                left_iris = (int(pts[self.IDX['left_iris']][0]), int(pts[self.IDX['left_iris']][1]))
                right_iris = (int(pts[self.IDX['right_iris']][0]), int(pts[self.IDX['right_iris']][1]))
                left_offset = self.eye_iris_offset(left_outer, pts[133][:2], left_iris)
                right_offset = self.eye_iris_offset(pts[362][:2], right_outer, right_iris)
                gaze_side = abs(left_offset[0]) > self.EYE_GAZE_THRESHOLD or abs(right_offset[0]) > self.EYE_GAZE_THRESHOLD
                
                if gaze_side and self.check_cooldown('looking_away'):
                    violations.append({
                        'type': 'looking_away',
                        'description': 'Looking away from screen',
                        'severity': 'medium',
                        'gaze_metrics': {
                            'left_offset': [float(left_offset[0]), float(left_offset[1])],
                            'right_offset': [float(right_offset[0]), float(right_offset[1])],
                            'threshold': float(self.EYE_GAZE_THRESHOLD)
                        }
                    })
                
                # Enhanced speech detection
                m_out = self.mar_outer(pts)
                m_in = self.mar_inner(pts)
                vdist = self.lips_vertical_distance(pts)
                
                # Update baseline adaptively
                self.speech_state.update_baseline(m_out, m_in, vdist)
                
                speaking_persist, speech_confidence, speech_metrics = self.speech_state.decide(pts, m_out, m_in, vdist)
                
                if speaking_persist and self.check_cooldown('speaking'):
                    violations.append({
                        'type': 'speaking',
                        'description': f'Speaking detected (conf: {speech_confidence:.2f})',
                        'severity': 'medium',
                        'speech_metrics': speech_metrics
                    })
                
                # Head movement detection
                head_move_flag = False
                if len(self.head_yaw_history) >= 5:
                    std_yaw = np.std(list(self.head_yaw_history)[-20:])
                    head_move_flag = std_yaw > self.HEAD_MOVEMENT_STD_THRESHOLD
                
                if head_move_flag and self.check_cooldown('head_movement'):
                    violations.append({
                        'type': 'excessive_head_movement',
                        'description': f'Excessive head movement detected (std: {std_yaw:.2f})',
                        'severity': 'medium',
                        'head_metrics': {
                            'yaw_std': float(std_yaw),
                            'threshold': float(self.HEAD_MOVEMENT_STD_THRESHOLD)
                        }
                    })
                
                # Hand covering detection
                hand_cover = False
                if len(hand_landmark_points) > 0:
                    nose_xy = (int(lm[self.IDX['nose_tip']].x * img_w), int(lm[self.IDX['nose_tip']].y * img_h))
                    mouth_left_xy = (int(lm[self.IDX['mouth_left']].x * img_w), int(lm[self.IDX['mouth_left']].y * img_h))
                    mouth_right_xy = (int(lm[self.IDX['mouth_right']].x * img_w), int(lm[self.IDX['mouth_right']].y * img_h))
                    mouth_center = ((mouth_left_xy[0]+mouth_right_xy[0])//2, (mouth_left_xy[1]+mouth_right_xy[1])//2)
                    for (hx,hy) in hand_landmark_points:
                        if abs(hx - nose_xy[0]) < 70 and abs(hy - nose_xy[1]) < 70: hand_cover = True
                        if abs(hx - mouth_center[0]) < 80 and abs(hy - mouth_center[1]) < 80: hand_cover = True
                
                if hand_cover and self.check_cooldown('hand_covering'):
                        violations.append({
                            'type': 'hand_covering_face',
                            'description': 'Hand detected near face',
                        'severity': 'low',
                        'hand_positions': hand_landmark_points
                        })
        
        # Convert numpy types to native Python types before returning
        return self.convert_numpy_types(violations)
    
    def create_annotated_frame(self, frame, violations):
        """Create annotated frame with bounding boxes and violation indicators"""
        annotated_frame = frame.copy()
        
        for violation in violations:
            if 'bounding_boxes' in violation:
                bboxes = violation['bounding_boxes']
                violation_type = violation['type']
                
                # Color coding based on violation type
                if violation_type == 'multiple_persons':
                    color = (0, 255, 255)  # Yellow
                    label = "MULTIPLE PEOPLE"
                elif violation_type == 'unauthorized_device':
                    color = (0, 0, 255)    # Red
                    label = "PHONE DETECTED"
                elif violation_type == 'empty_chair':
                    color = (0, 165, 255)  # Orange
                    label = "EMPTY CHAIR"
                elif violation_type == 'no_person':
                    color = (128, 0, 128)  # Purple
                    label = "NO PERSON"
                else:
                    color = (255, 0, 0)    # Blue
                    label = violation_type.upper()
                
                # Draw bounding boxes
                for bbox in bboxes:
                    x1, y1, x2, y2 = map(int, bbox[:4])
                    cv2.rectangle(annotated_frame, (x1, y1), (x2, y2), color, 2)
                    cv2.putText(annotated_frame, label, (x1, y1-10), 
                              cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
        
        # Add violation status overlay
        if violations:
            status_text = f"VIOLATIONS: {len(violations)}"
            cv2.rectangle(annotated_frame, (10, 10), (300, 50), (0, 0, 0), -1)
            cv2.putText(annotated_frame, status_text, (20, 35), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
        else:
            status_text = "STATUS: OK"
            cv2.rectangle(annotated_frame, (10, 10), (200, 50), (0, 0, 0), -1)
            cv2.putText(annotated_frame, status_text, (20, 35), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
        
        return annotated_frame
    
    def encode_frame(self, frame):
        """Encode frame to base64 for transmission"""
        try:
            _, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
            img_base64 = base64.b64encode(buffer).decode('utf-8')
            return f"data:image/jpeg;base64,{img_base64}"
        except Exception as e:
            print(f"Error encoding frame: {e}")
            return None