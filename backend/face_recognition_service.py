import os
import cv2
import numpy as np
import pickle
import mediapipe as mp
from deepface import DeepFace
from sklearn.svm import SVC
from sklearn.preprocessing import LabelEncoder, Normalizer
from pathlib import Path
import base64
from io import BytesIO
from PIL import Image
try:
    from skimage.feature import hog
except ImportError:
    print("Warning: scikit-image not installed. Install with: pip install scikit-image")

from face_config import FaceConfig
from face_quality import FaceQualityAssessment

class FaceRecognitionService:
    def __init__(self):
        self.app_dir = Path(__file__).parent
        self.dataset_dir = self.app_dir / "face_dataset"
        self.model_path = self.app_dir / "face_model.pkl"
        self.dataset_dir.mkdir(exist_ok=True)
        # Embedding configuration
        self.use_deepface = True  # Enable DeepFace for better accuracy
        self.enable_fallback_embedding = True
        self.confidence_threshold = FaceConfig.NORMAL_THRESHOLD
        self.config = FaceConfig()
        self.quality_assessor = FaceQualityAssessment()
        
        # Initialize MediaPipe for liveness (blink/head movement)
        self.mp_face_mesh = mp.solutions.face_mesh.FaceMesh(
            max_num_faces=1,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )

    # ------------------- Helper Functions -------------------
    def decode_base64_image(self, base64_str):
        """Decode base64 image to numpy array"""
        try:
            if ',' in base64_str:
                base64_str = base64_str.split(',')[1]
            img_data = base64.b64decode(base64_str)
            img = Image.open(BytesIO(img_data)).convert('RGB')
            return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
        except Exception as e:
            print(f"Error decoding image: {e}")
            return None

    def preprocess_face(self, image):
        """Enhanced face preprocessing for better accuracy"""
        try:
            # Convert to RGB if needed
            if len(image.shape) == 3 and image.shape[2] == 3:
                rgb_img = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            else:
                rgb_img = image
            
            # Enhance image quality
            # Apply histogram equalization
            if len(rgb_img.shape) == 3:
                lab = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2LAB)
                lab[:,:,0] = cv2.equalizeHist(lab[:,:,0])
                enhanced = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)
            else:
                enhanced = cv2.equalizeHist(rgb_img)
            
            # Noise reduction
            denoised = cv2.bilateralFilter(enhanced, 9, 75, 75)
            
            return denoised
        except Exception as e:
            print(f"Preprocessing error: {e}")
            return image

    def extract_embedding(self, image):
        """Extract embedding with enhanced preprocessing and multiple model attempts"""
        # Normalize input to ndarray
        img = None
        if isinstance(image, str):
            img = cv2.imread(image)
        else:
            img = image
        if img is None:
            return None

        # Preprocess image for better quality
        img = self.preprocess_face(img)

        # Attempt DeepFace with multiple models for better accuracy
        if self.use_deepface:
            for model_name in self.config.DEEPFACE_MODELS:
                try:
                    embedding = DeepFace.represent(
                        img_path=img,
                        model_name=model_name,
                        enforce_detection=self.config.ENFORCE_DETECTION,
                        detector_backend=self.config.DETECTOR_BACKEND
                    )[0]['embedding']
                    return np.array(embedding, dtype=np.float32)
                except Exception as e:
                    print(f"DeepFace {model_name} embedding error: {e}")
                    continue

        # Enhanced fallback embedding
        if self.enable_fallback_embedding:
            try:
                # Use face detection for better cropping
                face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
                gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
                faces = face_cascade.detectMultiScale(gray, 1.1, 4)
                
                if len(faces) > 0:
                    # Use the largest face
                    x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
                    face_roi = gray[y:y+h, x:x+w]
                else:
                    face_roi = gray
                
                # Enhanced preprocessing
                if self.config.ENABLE_HISTOGRAM_EQ:
                    face_roi = cv2.equalizeHist(face_roi)
                resized = cv2.resize(face_roi, self.config.FACE_SIZE, interpolation=cv2.INTER_CUBIC)
                
                # Extract HOG features for better representation
                from skimage.feature import hog
                features = hog(resized, orientations=9, pixels_per_cell=(8, 8),
                             cells_per_block=(2, 2), visualize=False)
                
                # Normalize features
                features = features.astype(np.float32)
                mean = features.mean()
                std = features.std()
                if std < 1e-6:
                    std = 1.0
                features = (features - mean) / std
                
                # Ensure consistent length
                target_length = 512
                if len(features) < target_length:
                    features = np.pad(features, (0, target_length - len(features)))
                else:
                    features = features[:target_length]
                    
                return features.astype(np.float32)
            except Exception as e2:
                print(f"Enhanced fallback embedding error: {e2}")
                # Basic fallback
                gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
                resized = cv2.resize(gray, (64, 64), interpolation=cv2.INTER_AREA)
                vec = resized.astype(np.float32).reshape(-1)
                mean = vec.mean() if vec.size else 0.0
                std = vec.std() if vec.size else 1.0
                if std < 1e-6:
                    std = 1.0
                vec = (vec - mean) / std
                if vec.size < 512:
                    vec = np.pad(vec, (0, 512 - vec.size))
                else:
                    vec = vec[:512]
                return vec.astype(np.float32)
        return None

    def detect_liveness(self, image):
        """Basic liveness check via blink/head motion (MediaPipe landmarks)"""
        try:
            rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            results = self.mp_face_mesh.process(rgb)
            if not results.multi_face_landmarks:
                return False, "No face detected"
            face_landmarks = results.multi_face_landmarks[0].landmark
            left_eye = [face_landmarks[i] for i in [159, 145]]
            right_eye = [face_landmarks[i] for i in [386, 374]]
            left_ratio = abs(left_eye[0].y - left_eye[1].y)
            right_ratio = abs(right_eye[0].y - right_eye[1].y)
            blink_detected = (left_ratio < 0.003 or right_ratio < 0.003)
            return True, "Live" if blink_detected else "Static"
        except Exception as e:
            print(f"Liveness error: {e}")
            return False, f"Liveness detection error: {e}"

    # ------------------- Core Methods -------------------
    def save_face_sample(self, user_id, base64_image, sample_number):
        """Save face sample with quality validation"""
        try:
            image = self.decode_base64_image(base64_image)
            if image is None:
                return False, "Invalid image"
            
            # Assess image quality
            quality_result = self.quality_assessor.assess_quality(image)
            
            if not quality_result['is_good_quality']:
                issues = ", ".join(quality_result['issues'])
                print(f"Warning: Low quality image (Score: {quality_result['quality_score']}): {issues}")
                # Enhance the image
                image = self.quality_assessor.enhance_image(image)
            
            user_dir = self.dataset_dir / user_id
            user_dir.mkdir(exist_ok=True)
            image_path = user_dir / f"sample_{sample_number}.jpg"
            cv2.imwrite(str(image_path), image)
            
            return True, f"Sample saved (Quality: {quality_result['quality_score']}/100)"
        except Exception as e:
            print(f"Error saving face sample: {e}")
            return False, str(e)

    def train_model(self):
        """Train enhanced model with better parameters"""
        try:
            if self.model_path.exists():
                self.model_path.unlink()
            X, y = [], []
            user_dirs = [d for d in self.dataset_dir.iterdir() if d.is_dir()]
            if len(user_dirs) == 0:
                return False, "No training data found"

            # Collect embeddings with validation
            for user_dir in user_dirs:
                user_id = user_dir.name
                image_files = list(user_dir.glob("*.jpg"))
                user_embeddings = []
                
                for img_file in image_files:
                    embedding = self.extract_embedding(str(img_file))
                    if embedding is not None:
                        user_embeddings.append(embedding)
                
                # Require minimum samples per user for better accuracy
                if len(user_embeddings) >= self.config.MIN_SAMPLES_PER_USER:
                    for embedding in user_embeddings:
                        X.append(embedding)
                        y.append(user_id)
                else:
                    print(f"Warning: User {user_id} has insufficient samples ({len(user_embeddings)}), minimum required: {self.config.MIN_SAMPLES_PER_USER}")
            
            if len(X) == 0:
                return False, "No valid embeddings found"

            X = np.array(X)
            y = np.array(y)

            label_encoder = LabelEncoder()
            y_encoded = label_encoder.fit_transform(y)

            # Enhanced normalization
            normalizer = Normalizer(norm='l2')
            X_norm = normalizer.fit_transform(X)

            # Use optimized SVM parameters
            clf = SVC(kernel=self.config.SVM_KERNEL, C=self.config.SVM_C, gamma='scale', probability=True, class_weight='balanced')
            clf.fit(X_norm, y_encoded)

            model_data = {
                'classifier': clf,
                'label_encoder': label_encoder,
                'normalizer': normalizer,
                'training_samples': len(X),
                'unique_users': len(np.unique(y))
            }
            with open(self.model_path, "wb") as f:
                pickle.dump(model_data, f)

            return True, f"Enhanced model trained with {len(X)} samples from {len(np.unique(y))} users"
        except Exception as e:
            return False, f"Training error: {e}"

    def recognize_face(self, base64_image):
        """Recognize face using trained SVM + ArcFace embedding"""
        try:
            if not self.model_path.exists():
                return None, 0.0, "Model not trained"
            image = self.decode_base64_image(base64_image)
            if image is None:
                return None, 0.0, "Invalid image"
            embedding = self.extract_embedding(image)
            if embedding is None:
                return None, 0.0, "No face detected"

            with open(self.model_path, "rb") as f:
                model_data = pickle.load(f)
            clf = model_data['classifier']
            label_encoder = model_data['label_encoder']
            normalizer = model_data['normalizer']

            emb_norm = normalizer.transform([embedding])
            probabilities = clf.predict_proba(emb_norm)[0]
            max_idx = np.argmax(probabilities)
            predicted_label = clf.classes_[max_idx]
            predicted_user_id = label_encoder.inverse_transform([predicted_label])[0]
            confidence = float(probabilities[max_idx])
            return predicted_user_id, confidence, "Success"
        except Exception as e:
            return None, 0.0, f"Recognition error: {e}"

    def verify_face(self, user_id, base64_image, threshold=None, security_level='normal'):
        """Enhanced face verification with quality checks"""
        image = self.decode_base64_image(base64_image)
        if image is None:
            return False, 0.0, "Invalid image"
        
        # Quality assessment
        quality_result = self.quality_assessor.assess_quality(image)
        if quality_result['quality_score'] < 50:
            return False, 0.0, f"Image quality too low: {', '.join(quality_result['issues'])}"
        
        # Enhance image if needed
        if quality_result['quality_score'] < 70:
            image = self.quality_assessor.enhance_image(image)
        
        live_ok, live_msg = self.detect_liveness(image)
        if not live_ok:
            return False, 0.0, "No face detected"

        predicted_id, confidence, msg = self.recognize_face(base64_image)
        if predicted_id is None:
            return False, confidence, msg
        
        # Use security level based threshold
        if threshold is None:
            threshold = self.config.get_threshold_by_security_level(security_level)
            
        if str(predicted_id) == str(user_id) and confidence >= threshold:
            return True, confidence, f"Face verified successfully (Quality: {quality_result['quality_score']}/100)"
        else:
            return False, confidence, f"Face verification failed. Predicted: {predicted_id}, Confidence: {confidence:.2f}, Required: {threshold:.2f}"

    def set_security_level(self, level='normal'):
        """Set security level (high/normal/low)"""
        self.confidence_threshold = self.config.get_threshold_by_security_level(level)
        return f"Security level set to {level} (threshold: {self.confidence_threshold})"
    
    def get_model_info(self):
        """Get information about the trained model"""
        try:
            if not self.model_path.exists():
                return "No model trained"
            
            with open(self.model_path, "rb") as f:
                model_data = pickle.load(f)
            
            return {
                'training_samples': model_data.get('training_samples', 'Unknown'),
                'unique_users': model_data.get('unique_users', 'Unknown'),
                'confidence_threshold': self.confidence_threshold,
                'deepface_enabled': self.use_deepface,
                'models_used': self.config.DEEPFACE_MODELS if self.use_deepface else ['Fallback HOG']
            }
        except Exception as e:
            return f"Error reading model info: {e}"

# Global instance
face_service = FaceRecognitionService()
