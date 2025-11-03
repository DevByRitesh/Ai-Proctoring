import cv2
import numpy as np
import mediapipe as mp
from ultralytics import YOLO
import base64
from io import BytesIO
from PIL import Image
from collections import deque
import time

class EnhancedProctoringService:
    def __init__(self):
        # Enhanced thresholds to reduce false positives
        self.MAR_SPEAK_THRESHOLD_OUTER_BASE = 0.28
        self.MAR_SPEAK_THRESHOLD_INNER_BASE = 0.18
        self.LIP_DISTANCE_THRESHOLD_BASE = 8.0
        
        # Temporal smoothing
        self.MAR_MOVEMENT_WINDOW = 20
        self.MAR_MOVEMENT_STD_OUTER = 0.015
        self.MAR_MOVEMENT_STD_INNER = 0.010
        self.SPEAK_HIST_LEN = 10
        self.SPEAK_MIN_COUNT = 6
        
        # Confidence thresholds
        self.CONFIDENCE_MIN = 0.45
        self.REQUIRE_TWO_VOTES = True
        
        # Smile guard
        self.SMILE_WIDTH_GAIN = 1.08
        self.SMILE_MAX_VDIST = 7.0
        
        # YOLO thresholds
        self.PERSON_CONF = 0.35
        self.PHONE_CONF = 0.35
        self.MULTI_PERSON_COUNT = 2
        
        # Head movement
        self.HEAD_MOVEMENT_STD_THRESHOLD = 8.0
        self.HEAD_MOVEMENT_VARIANCE_WINDOW = 20
        
        # Eye gaze
        self.EYE_GAZE_THRESHOLD = 0.28
        
        # Initialize MediaPipe and YOLO
        self.mp_face_mesh = mp.solutions.face_mesh
        self.face_mesh = self.mp_face_mesh.FaceMesh(
            static_image_mode=False,
            max_num_faces=2,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.7
        )
        
        self.mp_hands = mp.solutions.hands
        self.hands = self.mp_hands.Hands(
            static_image_mode=False,
            max_num_hands=2,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )
        
        try:
            self.yolo = YOLO("yolov8n.pt")
        except:
            self.yolo = None
            print("YOLO model not found, object detection disabled")
        
        # Landmark indices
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
        
        # State tracking
        self.speech_state = SpeechState()
        self.head_yaw_buffer = deque(maxlen=self.HEAD_MOVEMENT_VARIANCE_WINDOW)
        
        # Camera matrix for head pose
        self.focal_length = 640
        self.center = (320, 240)
        self.camera_matrix = np.array([
            [self.focal_length, 0, self.center[0]],
            [0, self.focal_length, self.center[1]],
            [0, 0, 1]
        ], dtype="double")
        
        # 3D model points for head pose
        self.MODEL_3D_POINTS = np.array([
            (0.0, 0.0, 0.0),
            (0.0, -63.6, -12.5),
            (-43.3, 32.7, -26.0),
            (43.3, 32.7, -26.0),
            (-28.9, -28.9, -24.1),
            (28.9, -28.9, -24.1)
        ], dtype=np.float64)

    def decode_frame(self, base64_str):
        """Decode base64 image to numpy array"""
        try:
            if ',' in base64_str:
                base64_str = base64_str.split(',')[1]
            img_data = base64.b64decode(base64_str)
            img = Image.open(BytesIO(img_data)).convert('RGB')
            return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
        except Exception as e:
            print(f"Error decoding frame: {e}")
            return None

    def mouth_width(self, pts):
        left_corner = pts[self.IDX['mouth_left']][:2]
        right_corner = pts[self.IDX['mouth_right']][:2]
        return float(np.linalg.norm(np.array(left_corner) - np.array(right_corner)))

    def mar_outer(self, pts):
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
        try:
            upper_pts = [pts[i][:2] for i in self.IDX['inner_upper'][:5]]
            lower_pts = [pts[i][:2] for i in self.IDX['inner_lower'][:5]]
            vds = [np.linalg.norm(np.array(up) - np.array(lp)) for up, lp in zip(upper_pts, lower_pts)]
            inner_left = pts[78][:2]
            inner_right = pts[308][:2]
            inner_width = np.linalg.norm(np.array(inner_left) - np.array(inner_right))
            if inner_width < 1e-6: return 0.0
            return float(np.mean(vds)/(inner_width + 1e-6))
        except Exception:
            return 0.0

    def lips_vertical_distance(self, pts):
        try:
            top_center = pts[self.IDX['upper_lip_center']][:2]
            bottom_center = pts[self.IDX['lower_lip_center']][:2]
            return float(np.linalg.norm(np.array(top_center) - np.array(bottom_center)))
        except Exception:
            return 0.0

    def estimate_head_pose(self, pts2d):
        try:
            success, rotation_vec, translation_vec = cv2.solvePnP(
                self.MODEL_3D_POINTS, pts2d.astype(np.float64), 
                self.camera_matrix, np.zeros((4,1)),
                flags=cv2.SOLVEPNP_ITERATIVE
            )
            if not success:
                return None
            rmat, _ = cv2.Rodrigues(rotation_vec)
            proj_matrix = np.hstack((rmat, translation_vec))
            _, _, _, _, _, _, euler_angles = cv2.decomposeProjectionMatrix(proj_matrix)
            pitch, yaw, roll = float(euler_angles[0]), float(euler_angles[1]), float(euler_angles[2])
            return (yaw, pitch, roll)
        except:
            return None

    def eye_iris_offset(self, eye_outer, eye_inner, iris_center):
        ex, ey = eye_outer
        ix, iy = eye_inner
        cx, cy = iris_center
        bx = (ex + ix) / 2
        by = (ey + iy) / 2
        w = abs(ex - ix)
        h = w * 0.6 if w > 0 else 1.0
        dx = (cx - bx) / (w/2 + 1e-6)
        dy = (cy - by) / (h/2 + 1e-6)
        return dx, dy

    async def process_frame(self, frame_data, user_id=None):
        """Process frame and detect violations"""
        frame = self.decode_frame(frame_data)
        if frame is None:
            return []

        violations = []
        img_h, img_w = frame.shape[:2]
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

        # YOLO object detection
        detected_persons, detected_phones = [], []
        if self.yolo:
            try:
                yolo_results = self.yolo.predict(frame, imgsz=640, conf=self.PERSON_CONF, verbose=False)[0]
                for box, conf, cls in zip(yolo_results.boxes.xyxy.tolist(),
                                        yolo_results.boxes.conf.tolist(),
                                        yolo_results.boxes.cls.tolist()):
                    cls = int(cls)
                    name = self.yolo.model.names.get(cls, str(cls))
                    if name == 'person' and conf >= self.PERSON_CONF:
                        detected_persons.append(box)
                    elif name in ('cell phone', 'cellphone', 'phone') and conf >= self.PHONE_CONF:
                        detected_phones.append(box)
            except Exception as e:
                print(f"YOLO detection error: {e}")

        # Multiple person detection
        if len(detected_persons) >= self.MULTI_PERSON_COUNT:
            violations.append({
                'type': 'multiple_persons',
                'description': f'Multiple people detected ({len(detected_persons)})',
                'severity': 'high',
                'bounding_boxes': [{'x1': int(box[0]), 'y1': int(box[1]), 'x2': int(box[2]), 'y2': int(box[3])} for box in detected_persons]
            })

        # Phone detection
        if detected_phones:
            violations.append({
                'type': 'phone_detected',
                'description': 'Mobile phone detected',
                'severity': 'high',
                'bounding_boxes': [{'x1': int(box[0]), 'y1': int(box[1]), 'x2': int(box[2]), 'y2': int(box[3])} for box in detected_phones]
            })

        # Face analysis
        faces = self.face_mesh.process(rgb)
        hand_results = self.hands.process(rgb)

        # Hand landmarks
        hand_landmark_points = []
        if hand_results.multi_hand_landmarks:
            for hland in hand_results.multi_hand_landmarks:
                for hl in hland.landmark:
                    hx, hy = int(hl.x * img_w), int(hl.y * img_h)
                    hand_landmark_points.append((hx, hy))

        if faces.multi_face_landmarks:
            for face_landmarks in faces.multi_face_landmarks:
                lm = face_landmarks.landmark
                pts = self._mediapipe_landmarks_to_np(lm, img_w, img_h)

                # Head pose estimation
                try:
                    p2d = np.array([
                        (pts[self.IDX['nose_tip']][0], pts[self.IDX['nose_tip']][1]),
                        (pts[self.IDX['chin']][0], pts[self.IDX['chin']][1]),
                        (pts[self.IDX['left_eye_outer']][0], pts[self.IDX['left_eye_outer']][1]),
                        (pts[self.IDX['right_eye_outer']][0], pts[self.IDX['right_eye_outer']][1]),
                        (pts[self.IDX['mouth_left']][0], pts[self.IDX['mouth_left']][1]),
                        (pts[self.IDX['mouth_right']][0], pts[self.IDX['mouth_right']][1]),
                    ], dtype=np.float64)
                    
                    head_pose = self.estimate_head_pose(p2d)
                    if head_pose:
                        yaw, pitch, roll = head_pose
                        self.head_yaw_buffer.append(yaw)
                        
                        # Head movement detection
                        if len(self.head_yaw_buffer) >= 5:
                            std_yaw = np.std(self.head_yaw_buffer)
                            if std_yaw > self.HEAD_MOVEMENT_STD_THRESHOLD:
                                violations.append({
                                    'type': 'head_movement',
                                    'description': f'Excessive head movement detected (std: {std_yaw:.2f})',
                                    'severity': 'medium',
                                    'head_metrics': {'yaw': yaw, 'pitch': pitch, 'roll': roll, 'movement_std': std_yaw}
                                })
                except Exception:
                    pass

                # Eye gaze detection
                try:
                    left_outer = (pts[33][0], pts[33][1])
                    right_outer = (pts[263][0], pts[263][1])
                    left_iris = (int(pts[self.IDX['left_iris']][0]), int(pts[self.IDX['left_iris']][1]))
                    right_iris = (int(pts[self.IDX['right_iris']][0]), int(pts[self.IDX['right_iris']][1]))
                    
                    left_offset = self.eye_iris_offset(left_outer, pts[133][:2], left_iris)
                    right_offset = self.eye_iris_offset(pts[362][:2], right_outer, right_iris)
                    
                    gaze_side = abs(left_offset[0]) > self.EYE_GAZE_THRESHOLD or abs(right_offset[0]) > self.EYE_GAZE_THRESHOLD
                    
                    if gaze_side:
                        violations.append({
                            'type': 'looking_away',
                            'description': 'Looking away from screen detected',
                            'severity': 'medium',
                            'gaze_metrics': {'left_offset': left_offset, 'right_offset': right_offset}
                        })
                except Exception:
                    pass

                # Enhanced speech detection
                try:
                    m_out = self.mar_outer(pts)
                    m_in = self.mar_inner(pts)
                    vdist = self.lips_vertical_distance(pts)
                    
                    speaking_persist, speech_confidence, speech_metrics = self.speech_state.decide(pts, m_out, m_in, vdist)
                    
                    if speaking_persist:
                        violations.append({
                            'type': 'speaking',
                            'description': f'Speaking detected (confidence: {speech_confidence:.2f})',
                            'severity': 'high',
                            'speech_metrics': speech_metrics
                        })
                except Exception:
                    pass

                # Hand covering detection
                try:
                    if hand_landmark_points:
                        nose_xy = (int(lm[self.IDX['nose_tip']].x * img_w), int(lm[self.IDX['nose_tip']].y * img_h))
                        mouth_left_xy = (int(lm[self.IDX['mouth_left']].x * img_w), int(lm[self.IDX['mouth_left']].y * img_h))
                        mouth_right_xy = (int(lm[self.IDX['mouth_right']].x * img_w), int(lm[self.IDX['mouth_right']].y * img_h))
                        mouth_center = ((mouth_left_xy[0]+mouth_right_xy[0])//2, (mouth_left_xy[1]+mouth_right_xy[1])//2)
                        
                        hand_cover = False
                        for (hx, hy) in hand_landmark_points:
                            if abs(hx - nose_xy[0]) < 70 and abs(hy - nose_xy[1]) < 70:
                                hand_cover = True
                            if abs(hx - mouth_center[0]) < 80 and abs(hy - mouth_center[1]) < 80:
                                hand_cover = True
                        
                        if hand_cover:
                            violations.append({
                                'type': 'hand_covering',
                                'description': 'Hand covering face detected',
                                'severity': 'medium',
                                'hand_positions': [{'x': hx, 'y': hy} for hx, hy in hand_landmark_points]
                            })
                except Exception:
                    pass

        return violations

    def _mediapipe_landmarks_to_np(self, landmarks, img_w, img_h):
        pts = []
        for lm in landmarks:
            pts.append((int(lm.x * img_w), int(lm.y * img_h), lm.z))
        return np.array(pts)

    def create_annotated_frame(self, frame, violations):
        """Create annotated frame with violation markers"""
        annotated = frame.copy()
        
        for violation in violations:
            if 'bounding_boxes' in violation:
                for box in violation['bounding_boxes']:
                    cv2.rectangle(annotated, (box['x1'], box['y1']), (box['x2'], box['y2']), (0, 0, 255), 2)
                    cv2.putText(annotated, violation['type'].upper(), (box['x1'], box['y1']-10), 
                              cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)
        
        # Add violation summary
        if violations:
            y_offset = 30
            for violation in violations:
                cv2.putText(annotated, f"{violation['type']}: {violation['description']}", 
                          (10, y_offset), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 1)
                y_offset += 20
        
        return annotated

    def encode_frame(self, frame):
        """Encode frame to base64"""
        try:
            _, buffer = cv2.imencode('.jpg', frame)
            return base64.b64encode(buffer).decode('utf-8')
        except Exception:
            return None


class SpeechState:
    def __init__(self):
        self.mar_out_buf = deque(maxlen=20)
        self.mar_in_buf = deque(maxlen=20)
        self.speak_hist = deque(maxlen=10)
        self.mar_out_ema = None
        self.mar_in_ema = None
        self.width_baseline = None
        self.thr_out = 0.28
        self.thr_in = 0.18
        self.thr_dist = 8.0

    def smooth(self, val, prev, alpha=0.3):
        return val if prev is None else (alpha*val + (1-alpha)*prev)

    def decide(self, pts, m_out, m_in, vdist):
        # EMA smoothing
        self.mar_out_ema = self.smooth(m_out, self.mar_out_ema, alpha=0.3)
        self.mar_in_ema = self.smooth(m_in, self.mar_in_ema, alpha=0.3)
        mo = self.mar_out_ema if self.mar_out_ema is not None else m_out
        mi = self.mar_in_ema if self.mar_in_ema is not None else m_in

        self.mar_out_buf.append(mo)
        self.mar_in_buf.append(mi)

        # Primary votes
        v_out = (mo > self.thr_out)
        v_in = (mi > self.thr_in)
        v_dist = (vdist > self.thr_dist)

        # Movement votes
        v_mov_out = False
        v_mov_in = False
        if len(self.mar_out_buf) > 5:
            v_mov_out = np.std(list(self.mar_out_buf)[-10:]) > 0.015
        if len(self.mar_in_buf) > 5:
            v_mov_in = np.std(list(self.mar_in_buf)[-10:]) > 0.010

        # Confidence calculation
        conf_parts = []
        if mo > 0: conf_parts.append(min(mo / self.thr_out, 2.0) * 0.30)
        if mi > 0: conf_parts.append(min(mi / self.thr_in, 2.0) * 0.40)
        if vdist > 0: conf_parts.append(min(vdist / self.thr_dist, 2.0) * 0.20)
        if v_mov_out: conf_parts.append(0.05)
        if v_mov_in: conf_parts.append(0.15)
        confidence = min(sum(conf_parts), 1.0)

        # Smile guard
        from enhanced_proctoring import EnhancedProctoringService
        service = EnhancedProctoringService()
        width = service.mouth_width(pts)
        if self.width_baseline is None:
            self.width_baseline = width
        width_gain = (width / max(self.width_baseline, 1e-6)) if self.width_baseline else 1.0
        if width_gain > 1.08 and vdist < 7.0:
            v_out = False
            v_in = False
            v_dist = False

        votes = [v_out, v_in, v_dist, v_mov_out, v_mov_in]
        speaking = (sum(votes) >= 2) and (confidence > 0.45)

        # Temporal persistence
        self.speak_hist.append(1 if speaking else 0)
        speaking_persist = (sum(self.speak_hist) >= 6)

        metrics = {
            "mar_outer": mo,
            "mar_inner": mi,
            "lip_distance": vdist,
            "confidence": confidence,
            "votes": int(sum(votes)),
            "width_gain": width_gain
        }
        
        return speaking_persist, confidence, metrics