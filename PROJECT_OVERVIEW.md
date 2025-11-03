# ExamGuard - Professional AI-Powered Proctoring System

A comprehensive, production-ready exam proctoring platform built with React, FastAPI, MongoDB, and advanced AI/ML technologies (YOLOv8n + MediaPipe).

## 🚀 Features

### Admin Portal
- **Dashboard Overview**: Real-time statistics on exams, sessions, violations, and students
- **Exam Management**: Create, edit, and delete exams with custom questions
- **Live Monitoring**: Track active proctoring sessions in real-time
- **Violation Tracking**: View detailed violation logs with evidence and severity levels
- **Session Management**: Monitor all exam sessions and their status

### Student Portal
- **Exam Dashboard**: View available and completed exams
- **Live Proctoring**: Real-time video monitoring during exams
- **Camera Integration**: Webcam-based proctoring with permission handling
- **Exam Interface**: Clean, distraction-free exam-taking experience
- **Timer Management**: Countdown timer with auto-submission

### AI Proctoring Engine (Based on tt.py)
Advanced violation detection using:

#### YOLOv8n Object Detection
- **Multiple Person Detection**: Identifies when more than one person appears in frame
- **Unauthorized Device Detection**: Detects mobile phones and other prohibited items
- **Empty Chair Detection**: Monitors if the student leaves their seat
- **Person Absence Detection**: Alerts when no person is detected

#### MediaPipe Facial Analysis
- **Head Pose Estimation**: Tracks head movements (yaw, pitch, roll)
- **Gaze Direction**: Detects when student looks away from screen
- **Speech Detection**: Identifies mouth movements indicating speaking
  - Multi-layered detection (MAR - Mouth Aspect Ratio)
  - False-positive reduction with temporal persistence
  - EMA smoothing for stability
  - Smile-guard feature
- **Hand Detection**: Alerts when hands cover face or mouth

#### Violation Categories
- **Critical**: Unauthorized devices, multiple persons
- **High**: No person detected, person absence
- **Medium**: Excessive head movement, looking away, speaking
- **Low**: Hand covering face

## 🛠️ Tech Stack

### Frontend
- **React 19** with React Router for navigation
- **Tailwind CSS** + **Shadcn UI** for modern, accessible components
- **Axios** for API communication
- **Sonner** for toast notifications
- **Lucide React** for icons

### Backend
- **FastAPI** (Python) with async/await
- **Motor** (Async MongoDB driver)
- **JWT** authentication with bcrypt password hashing
- **Pydantic** for data validation

### AI/ML Stack
- **YOLOv8n** (Ultralytics) - Lightweight object detection
- **MediaPipe** - Face mesh and hand tracking
- **OpenCV** - Image processing
- **NumPy** - Numerical computations
- **SciPy** - Scientific computing

### Database
- **MongoDB** - Document database for flexible schema

## 📦 Installation & Setup

### Prerequisites
```bash
- Python 3.11+
- Node.js 18+
- MongoDB
- Webcam (for proctoring features)
```

### Backend Setup
```bash
cd /app/backend
pip install -r requirements.txt

# The YOLOv8n model will be auto-downloaded on first run
```

### Frontend Setup
```bash
cd /app/frontend
yarn install
```

### Environment Configuration

**Backend (.env)**
```env
MONGO_URL="mongodb://localhost:27017"
DB_NAME="exam_guard_db"
CORS_ORIGINS="*"
SECRET_KEY="your-secret-key-change-in-production-12345"
```

**Frontend (.env)**
```env
REACT_APP_BACKEND_URL=https://exam-guard.preview.emergentagent.com
```

## 🎯 Getting Started

### Test Accounts
The system comes with pre-seeded test accounts:

**Admin Account**
- Email: `admin@examguard.com`
- Password: `admin123`

**Student Account**
- Email: `student@examguard.com`
- Password: `student123`

### Running the Application

1. **Start Backend**
```bash
cd /app/backend
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

2. **Start Frontend**
```bash
cd /app/frontend
yarn start
```

3. **Access the Application**
- Frontend: http://localhost:3000
- Backend API: http://localhost:8001
- API Docs: http://localhost:8001/docs

## 📱 User Flows

### Admin Workflow
1. Login with admin credentials
2. Create new exam with questions
3. Set exam duration and availability window
4. Monitor active sessions in real-time
5. Review violation logs with evidence

### Student Workflow
1. Login with student credentials
2. View available exams
3. Start exam (triggers camera permission request)
4. Enable camera for proctoring
5. Take exam while being monitored
6. Submit exam manually or auto-submit on timeout

## 🔒 Security Features

- **JWT Authentication**: Secure token-based authentication
- **Password Hashing**: Bcrypt for secure password storage
- **Role-Based Access**: Admin and student role separation
- **CORS Configuration**: Controlled cross-origin requests
- **Session Management**: Secure session tracking

## 🎨 UI/UX Highlights

- **Modern Design**: Clean, professional interface with gradient accents
- **Responsive Layout**: Works on desktop and tablet devices
- **Real-time Updates**: Live violation notifications
- **Intuitive Navigation**: Role-based dashboards
- **Accessibility**: Keyboard navigation and screen reader support
- **Loading States**: Smooth transitions and loading indicators

## 📊 Database Schema

### Collections

**users**
```json
{
  "id": "uuid",
  "email": "string",
  "password": "hashed_string",
  "full_name": "string",
  "role": "admin|student",
  "created_at": "ISO datetime"
}
```

**exams**
```json
{
  "id": "uuid",
  "title": "string",
  "description": "string",
  "duration_minutes": "number",
  "start_time": "ISO datetime",
  "end_time": "ISO datetime",
  "questions": [
    {
      "text": "string",
      "options": ["string"]
    }
  ],
  "created_by": "user_id",
  "created_at": "ISO datetime"
}
```

**sessions**
```json
{
  "id": "uuid",
  "exam_id": "string",
  "student_id": "string",
  "started_at": "ISO datetime",
  "ended_at": "ISO datetime",
  "status": "active|completed|terminated",
  "violations_count": "number"
}
```

**violations**
```json
{
  "id": "uuid",
  "session_id": "string",
  "type": "string",
  "description": "string",
  "severity": "critical|high|medium|low",
  "timestamp": "ISO datetime",
  "evidence_url": "string"
}
```

## 🔧 API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/me` - Get current user

### Exams
- `POST /api/exams` - Create exam (Admin only)
- `GET /api/exams` - Get all exams
- `GET /api/exams/{id}` - Get exam by ID
- `DELETE /api/exams/{id}` - Delete exam (Admin only)

### Sessions
- `POST /api/sessions` - Start exam session
- `GET /api/sessions` - Get all sessions
- `GET /api/sessions/{id}` - Get session by ID
- `PATCH /api/sessions/{id}/end` - End session

### Proctoring
- `POST /api/proctoring/analyze` - Analyze video frame for violations

### Violations
- `GET /api/violations` - Get all violations
- `GET /api/violations?session_id={id}` - Get violations for session

### Statistics
- `GET /api/stats` - Get dashboard statistics (Admin only)

## 🚧 Future Enhancements

- [ ] Audio analysis for comprehensive speech detection
- [ ] Advanced gaze tracking with eye-tracking algorithms
- [ ] AI-powered answer analysis and plagiarism detection
- [ ] Mobile app for proctoring
- [ ] Screen recording and playback
- [ ] Automated violation severity scoring
- [ ] Integration with LMS platforms
- [ ] Multi-language support
- [ ] Advanced analytics and reporting
- [ ] Batch exam scheduling
- [ ] Student performance analytics

## 📝 Configuration Parameters

### Proctoring Thresholds (Adjustable in proctoring_service.py)

```python
PERSON_CONF = 0.5                    # Person detection confidence
PHONE_CONF = 0.4                     # Phone detection confidence
MULTI_PERSON_COUNT = 2               # Alert when >= 2 persons
HEAD_MOVEMENT_STD_THRESHOLD = 15.0   # Head movement variance
EYE_GAZE_THRESHOLD = 0.15            # Gaze deviation threshold
MAR_SPEAK_THRESHOLD_OUTER = 0.35     # Outer mouth aspect ratio
MAR_SPEAK_THRESHOLD_INNER = 0.22     # Inner mouth aspect ratio
LIP_DISTANCE_THRESHOLD = 0.018       # Lip separation distance
SPEAK_MIN_COUNT = 6                  # Frames to confirm speaking
SPEAK_HIST_LEN = 10                  # Speaking detection window
```

## 🤝 Contributing

This is a production-ready template. To customize:
1. Adjust violation thresholds in `proctoring_service.py`
2. Modify UI styling in Tailwind config
3. Add new violation types as needed
4. Extend database schema for additional features

## 📄 License

This project is built for educational and commercial use.

## 🙏 Acknowledgments

- **YOLOv8** by Ultralytics for object detection
- **MediaPipe** by Google for facial landmark detection
- **Shadcn UI** for beautiful React components
- **FastAPI** for the high-performance backend framework

---

**Built with ❤️ using React, FastAPI, MongoDB, YOLOv8n, and MediaPipe**
