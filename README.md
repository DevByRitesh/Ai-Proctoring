# 🚀 Professional AI Online Exam Proctoring System

A comprehensive, production-ready AI-powered online exam proctoring system with advanced computer vision, real-time monitoring, and enterprise-grade security features.

## ✨ Key Features

### 🤖 Advanced AI Proctoring
- **Multi-Modal Detection**: Speech, gaze, head movement, object detection
- **Real-time Analysis**: Live violation detection with WebSocket streaming
- **Anti-Spoofing**: Liveness detection with challenge-response verification
- **Smart Filtering**: Reduces false positives with temporal analysis
- **Evidence Collection**: Automated screenshot capture with integrity hashing

### 🔒 Enterprise Security
- **JWT Authentication**: Secure token-based authentication
- **Role-Based Access**: Admin, student, and proctor roles
- **Rate Limiting**: API protection against abuse
- **Account Locking**: Automatic lockout after failed attempts
- **Audit Logging**: Comprehensive activity tracking
- **Data Encryption**: Secure data storage and transmission

### 📊 Professional Dashboard
- **Live Monitoring**: Real-time session tracking for administrators
- **Violation Analytics**: Detailed violation analysis and reporting
- **Exam Management**: Complete exam lifecycle management
- **Performance Metrics**: System health and usage statistics
- **Export Capabilities**: CSV export for compliance and analysis

### 🎯 Student Experience
- **Intuitive Interface**: Clean, professional exam interface
- **Progressive Setup**: Guided camera and identity verification
- **Real-time Feedback**: Live proctoring status and violation alerts
- **Responsive Design**: Works on desktop and tablet devices
- **Accessibility**: WCAG compliant interface design

## 🏗️ Architecture

### Backend (FastAPI + Python)
```
backend/
├── server.py              # Main FastAPI application
├── config.py              # Configuration management
├── security.py            # Authentication & security
├── models.py              # Database models
├── advanced_proctoring.py  # AI proctoring engine
├── websocket_manager.py    # Real-time communication
└── requirements.txt        # Python dependencies
```

### Frontend (React + TypeScript)
```
frontend/
├── src/
│   ├── components/         # Reusable UI components
│   ├── pages/             # Application pages
│   ├── contexts/          # React contexts
│   └── utils/             # Utility functions
├── package.json           # Node.js dependencies
└── Dockerfile            # Production build
```

### Infrastructure
```
├── docker-compose.yml     # Multi-service orchestration
├── nginx/                 # Reverse proxy configuration
└── monitoring/           # Prometheus & Grafana setup
```

## 🚀 Quick Start

### Prerequisites
- Docker & Docker Compose
- Node.js 18+ (for development)
- Python 3.11+ (for development)

### Production Deployment

1. **Clone the repository**
```bash
git clone <repository-url>
cd Proctoring-main
```

2. **Configure environment**
```bash
cp .env.example .env
# Edit .env with your production settings
```

3. **Deploy with Docker**
```bash
# Start all services
docker-compose up -d

# With monitoring (optional)
docker-compose --profile monitoring up -d
```

4. **Access the application**
- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- Admin Dashboard: http://localhost:3000/admin
- API Documentation: http://localhost:8000/docs

### Development Setup

#### Backend Development
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn server:app --reload --host 0.0.0.0 --port 8000
```

#### Frontend Development
```bash
cd frontend
npm install
npm start
```

## 🔧 Configuration

### Environment Variables

#### Backend (.env)
```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/proctoring
REDIS_URL=redis://localhost:6379

# Security
SECRET_KEY=your-super-secure-secret-key
JWT_SECRET=your-jwt-secret-key
CORS_ORIGINS=http://localhost:3000,https://yourdomain.com

# AI Configuration
FACE_RECOGNITION_THRESHOLD=0.85
ANTI_SPOOFING_ENABLED=true
VIOLATION_SENSITIVITY=medium

# File Storage
UPLOAD_PATH=/var/uploads/proctoring
MAX_FILE_SIZE=10485760

# Monitoring
LOG_LEVEL=info
SENTRY_DSN=your-sentry-dsn
```

#### Frontend (.env)
```env
REACT_APP_BACKEND_URL=http://localhost:8000
REACT_APP_WS_URL=ws://localhost:8000
REACT_APP_ENVIRONMENT=production
```

## 🤖 AI Proctoring Features

### Violation Detection
- **Speaking Detection**: Advanced mouth aspect ratio analysis
- **Gaze Tracking**: Eye movement and attention monitoring
- **Head Pose**: Excessive movement detection
- **Multiple Persons**: YOLO-based person detection
- **Object Detection**: Phone, book, and suspicious item detection
- **Hand Covering**: Face occlusion detection
- **Presence Monitoring**: Continuous face detection

### Anti-Spoofing
- **Liveness Challenges**: Random head movement verification
- **Temporal Analysis**: Movement pattern validation
- **Depth Estimation**: 3D face model verification
- **Challenge-Response**: Interactive verification system

## 📊 Monitoring & Analytics

### System Metrics
- Real-time connection monitoring
- Violation statistics and trends
- Performance metrics and health checks
- Resource usage tracking

### Compliance Features
- Audit trail logging
- Evidence integrity verification
- Data retention policies
- Export capabilities for compliance

## 🔐 Security Features

### Authentication & Authorization
- JWT-based authentication
- Role-based access control (RBAC)
- Session management
- Account lockout protection

### Data Protection
- Encryption at rest and in transit
- Secure file upload handling
- PII data sanitization
- GDPR compliance features

### API Security
- Rate limiting
- Input validation
- SQL injection prevention
- XSS protection

## 🚀 Production Deployment

### Docker Deployment
The system is containerized for easy deployment:

```bash
# Production deployment
docker-compose -f docker-compose.yml up -d

# With SSL and monitoring
docker-compose -f docker-compose.prod.yml up -d
```

### Kubernetes Deployment
Kubernetes manifests available in `/k8s` directory:

```bash
kubectl apply -f k8s/
```

### Cloud Deployment
- **AWS**: ECS/EKS deployment guides
- **Azure**: Container Instances/AKS setup
- **GCP**: Cloud Run/GKE configuration

## 📈 Scaling & Performance

### Horizontal Scaling
- Stateless backend design
- Redis for session management
- Load balancer configuration
- Database connection pooling

### Performance Optimization
- WebSocket connection management
- Frame processing optimization
- Caching strategies
- CDN integration

## 🧪 Testing

### Backend Testing
```bash
cd backend
pytest tests/ -v --cov=.
```

### Frontend Testing
```bash
cd frontend
npm test
npm run test:e2e
```

### Load Testing
```bash
# API load testing
artillery run tests/load/api-test.yml

# WebSocket load testing
artillery run tests/load/websocket-test.yml
```

## 📚 API Documentation

### REST API
- Interactive documentation: `/docs`
- OpenAPI specification: `/openapi.json`
- Redoc documentation: `/redoc`

### WebSocket API
- Student endpoint: `/ws/student/{session_id}`
- Admin endpoint: `/ws/admin/{admin_id}`
- Message format documentation in `/docs/websocket.md`

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

### Development Guidelines
- Follow PEP 8 for Python code
- Use ESLint/Prettier for JavaScript/TypeScript
- Write comprehensive tests
- Update documentation

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

### Documentation
- [Installation Guide](docs/installation.md)
- [Configuration Reference](docs/configuration.md)
- [API Documentation](docs/api.md)
- [Troubleshooting Guide](docs/troubleshooting.md)

### Community
- GitHub Issues: Bug reports and feature requests
- Discussions: Community support and questions
- Wiki: Additional documentation and guides

## 🎯 Roadmap

### Version 2.0
- [ ] Mobile app support
- [ ] Advanced analytics dashboard
- [ ] Machine learning model improvements
- [ ] Multi-language support
- [ ] Integration with LMS platforms

### Version 2.1
- [ ] Blockchain-based evidence verification
- [ ] Advanced biometric authentication
- [ ] AI-powered cheating pattern detection
- [ ] Real-time collaboration features

---

**Built with ❤️ for secure, reliable online examination**

For more information, visit our [documentation](docs/) or contact our support team.