from fastapi import FastAPI, APIRouter, HTTPException, Depends, WebSocket, WebSocketDisconnect, UploadFile, File, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta
import base64
import io
from PIL import Image
import numpy as np
from contextlib import asynccontextmanager
import json
import time
from sqlalchemy.orm import selectinload

# Import our modules
from config import settings
from security import security, check_rate_limit
from models import Base, User as DBUser, Exam as DBExam, Session as DBSession, Violation as DBViolation, AuditLog
from sqlalchemy import select, update, delete, func
from simple_face_recognition import face_service
from advanced_proctoring import proctoring_engine

try:
    from websocket_handler import manager
    WEBSOCKET_AVAILABLE = True
except ImportError as e:
    print(f"WebSocket handler not available: {e}")
    WEBSOCKET_AVAILABLE = False

# Setup logging
logging.basicConfig(
    level=getattr(logging, settings.log_level.upper()),
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Database setup
try:
    engine = create_async_engine(
        settings.database_url,
        echo=settings.debug,
        pool_pre_ping=True,
        pool_recycle=3600
    )
    async_session = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    logger.info(f"Database connection established: {settings.database_url}")
except Exception as e:
    logger.error(f"Database connection error: {e}")
    raise

# Security setup
security_bearer = HTTPBearer()

# Database initialization
async def init_database(engine):
    """Initialize database tables"""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

# Lifespan context manager for startup/shutdown events
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("🚀 Starting AI Proctoring System")
    
    # Initialize database
    await init_database(engine)
    logger.info("✅ Database initialized")
    
    # Create upload directories
    Path(settings.upload_path).mkdir(parents=True, exist_ok=True)
    evidence_dir = Path(settings.upload_path) / "evidence"
    evidence_dir.mkdir(exist_ok=True)
    logger.info("📁 Upload directories created")
    
    # Initialize AI models
    logger.info("🤖 AI models initialized")
    
    yield
    
    # Shutdown
    logger.info("🛑 Shutting down AI Proctoring System")
    await engine.dispose()

# Create FastAPI app with enhanced configuration
app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description="Professional AI-powered online exam proctoring system",
    lifespan=lifespan,
    docs_url="/docs" if settings.debug else None,
    redoc_url="/redoc" if settings.debug else None
)

# Add security middleware
if not settings.debug:
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=["*"]  # Configure properly in production
    )

# Add compression middleware
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH"],
    allow_headers=["*"],
)

# Rate limiting middleware
@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host
    
    # Skip rate limiting for health checks and in debug mode
    if request.url.path in ["/health", "/api/health"] or settings.debug:
        response = await call_next(request)
        return response
    
    if not check_rate_limit(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded"
        )
    
    response = await call_next(request)
    return response

api_router = APIRouter(prefix="/api")

# Pydantic Models
class FrameAnalysis(BaseModel):
    session_id: str
    frame_data: str

class FaceSample(BaseModel):
    image_data: str
    sample_number: int

class FaceVerification(BaseModel):
    image_data: str

class SessionCreateWithVerification(BaseModel):
    exam_id: str
    student_id: str
    image_data: str
class UserRegister(BaseModel):
    email: str
    password: str
    full_name: str
    role: str = "student"  # student or admin

class UserLogin(BaseModel):
    email: str
    password: str

class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    email: str
    full_name: str
    role: str
    face_verified: bool = False
    face_samples_count: int = 0
    is_active: bool = True
    created_at: str

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: User

class ExamCreate(BaseModel):
    title: str
    description: str
    duration_minutes: int
    start_time: str
    end_time: str
    questions: List[dict] = []

class Exam(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    title: str
    description: str
    duration_minutes: int
    start_time: str
    end_time: str
    questions: List[dict]
    created_by: str
    created_at: str

class SessionCreate(BaseModel):
    exam_id: str
    student_id: str

class Session(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    exam_id: str
    student_id: str
    started_at: str
    ended_at: Optional[str] = None
    status: str = "active"  # active, completed, terminated
    violations_count: int = 0

class Violation(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    session_id: str
    type: str
    description: str
    timestamp: str
    evidence_url: Optional[str] = None
    severity: str = "medium"  # low, medium, high
    bounding_boxes: List[dict] = []
    speech_metrics: dict = {}
    gaze_metrics: dict = {}
    head_metrics: dict = {}
    hand_positions: List[dict] = []

# Helper functions
async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security_bearer)):
    """Get current authenticated user"""
    try:
        token = credentials.credentials
        payload = security.verify_token(token)
        user_id = payload.get("sub")
        
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        
        async with async_session() as session:
            result = await session.execute(select(DBUser).where(DBUser.id == user_id))
            db_user = result.scalar_one_or_none()
            
            if db_user is None:
                raise HTTPException(status_code=401, detail="User not found")
            
            if not db_user.is_active:
                raise HTTPException(status_code=401, detail="User account is disabled")
            
            return User(
                id=db_user.id,
                email=db_user.email,
                full_name=db_user.full_name,
                role=db_user.role,
                face_verified=db_user.face_verified,
                face_samples_count=db_user.face_samples_count,
                is_active=db_user.is_active,
                created_at=db_user.created_at.isoformat()
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Authentication error: {e}")
        raise HTTPException(status_code=401, detail="Authentication failed")

async def log_audit_event(user_id: str, event_type: str, event_data: Dict[str, Any], 
                         session_id: str = None, request: Request = None):
    """Log audit event"""
    try:
        async with async_session() as session:
            audit_log = AuditLog(
                user_id=user_id,
                session_id=session_id,
                event_type=event_type,
                event_data=json.dumps(event_data),
                ip_address=request.client.host if request else None,
                user_agent=request.headers.get("user-agent") if request else None
            )
            session.add(audit_log)
            await session.commit()
    except Exception as e:
        logger.error(f"Audit logging error: {e}")

def require_role(allowed_roles: List[str]):
    """Decorator to require specific user roles"""
    def role_checker(current_user: User = Depends(get_current_user)):
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=403, 
                detail=f"Access denied. Required roles: {allowed_roles}"
            )
        return current_user
    return role_checker

# Health check
@api_router.get("/health")
async def health_check():
    return {"status": "ok", "message": "Server is running"}

# Authentication Routes
@api_router.post("/auth/register", response_model=Token)
async def register(user_data: UserRegister, request: Request):
    """Register a new user with enhanced security"""
    async with async_session() as session:
        # Check if user exists
        result = await session.execute(select(DBUser).where(DBUser.email == user_data.email))
        existing_user = result.scalar_one_or_none()
        if existing_user:
            raise HTTPException(status_code=400, detail="Email already registered")
        
        # Validate password strength
        if len(user_data.password) < 8:
            raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
        
        user_id = str(uuid.uuid4())
        hashed_password = security.get_password_hash(user_data.password)
        
        db_user = DBUser(
            id=user_id,
            email=user_data.email.lower().strip(),
            password=hashed_password,
            full_name=security.sanitize_input(user_data.full_name),
            role=user_data.role
        )
        
        session.add(db_user)
        await session.commit()
        
        # Create access token
        access_token = security.create_access_token(data={"sub": user_id})
        
        # Log registration event
        await log_audit_event(
            user_id=user_id,
            event_type="user_registered",
            event_data={"email": user_data.email, "role": user_data.role},
            request=request
        )
        
        user_response = User(
            id=db_user.id,
            email=db_user.email,
            full_name=db_user.full_name,
            role=db_user.role,
            face_verified=db_user.face_verified,
            face_samples_count=db_user.face_samples_count,
            is_active=db_user.is_active,
            created_at=db_user.created_at.isoformat()
        )
        
        return Token(access_token=access_token, user=user_response)

@api_router.post("/auth/login", response_model=Token)
async def login(user_data: UserLogin, request: Request):
    """Enhanced login with security features"""
    async with async_session() as session:
        # Find user by email
        result = await session.execute(select(DBUser).where(DBUser.email == user_data.email.lower().strip()))
        db_user = result.scalar_one_or_none()
        
        # Check if user exists and account is not locked
        if not db_user:
            await log_audit_event(
                user_id="unknown",
                event_type="login_failed",
                event_data={"email": user_data.email, "reason": "user_not_found"},
                request=request
            )
            raise HTTPException(status_code=401, detail="Invalid email or password")
        
        # Check if account is locked
        if db_user.locked_until and db_user.locked_until > datetime.now(timezone.utc):
            raise HTTPException(status_code=423, detail="Account temporarily locked due to failed login attempts")
        
        # Verify password
        if not security.verify_password(user_data.password, db_user.password):
            # Increment failed attempts
            failed_attempts = db_user.failed_login_attempts + 1
            locked_until = None
            
            if failed_attempts >= 5:
                locked_until = datetime.now(timezone.utc) + timedelta(minutes=30)
            
            await session.execute(
                update(DBUser)
                .where(DBUser.id == db_user.id)
                .values(
                    failed_login_attempts=failed_attempts,
                    locked_until=locked_until
                )
            )
            await session.commit()
            
            await log_audit_event(
                user_id=db_user.id,
                event_type="login_failed",
                event_data={"email": user_data.email, "reason": "invalid_password", "attempts": failed_attempts},
                request=request
            )
            
            raise HTTPException(status_code=401, detail="Invalid email or password")
        
        # Check if account is active
        if not db_user.is_active:
            raise HTTPException(status_code=401, detail="Account is disabled")
        
        # Reset failed attempts and update last login
        await session.execute(
            update(DBUser)
            .where(DBUser.id == db_user.id)
            .values(
                failed_login_attempts=0,
                locked_until=None,
                last_login=datetime.now(timezone.utc)
            )
        )
        await session.commit()
        
        # Create access token
        access_token = security.create_access_token(data={"sub": db_user.id})
        
        # Log successful login
        await log_audit_event(
            user_id=db_user.id,
            event_type="login_success",
            event_data={"email": user_data.email},
            request=request
        )
        
        user_response = User(
            id=db_user.id,
            email=db_user.email,
            full_name=db_user.full_name,
            role=db_user.role,
            face_verified=db_user.face_verified,
            face_samples_count=db_user.face_samples_count,
            is_active=db_user.is_active,
            created_at=db_user.created_at.isoformat()
        )
        
        return Token(access_token=access_token, user=user_response)

@api_router.get("/auth/me", response_model=User)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user

# Exam Routes
@api_router.post("/exams", response_model=Exam)
async def create_exam(exam_data: ExamCreate, current_user: User = Depends(get_current_user)):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can create exams")
    
    # Parse datetime strings
    try:
        start_time = datetime.fromisoformat(exam_data.start_time.replace('Z', '+00:00'))
        end_time = datetime.fromisoformat(exam_data.end_time.replace('Z', '+00:00'))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid datetime format: {e}")
    
    async with async_session() as session:
        db_exam = DBExam(
            title=exam_data.title,
            description=exam_data.description,
            duration_minutes=exam_data.duration_minutes,
            start_time=start_time,
            end_time=end_time,
            questions=json.dumps(exam_data.questions),
            created_by=current_user.id
        )
        session.add(db_exam)
        await session.commit()
        
        return Exam(
            id=db_exam.id,
            title=db_exam.title,
            description=db_exam.description,
            duration_minutes=db_exam.duration_minutes,
            start_time=db_exam.start_time.isoformat(),
            end_time=db_exam.end_time.isoformat(),
            questions=json.loads(db_exam.questions),
            created_by=db_exam.created_by,
            created_at=db_exam.created_at.isoformat()
        )

@api_router.get("/exams", response_model=List[Exam])
async def get_exams(current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        result = await session.execute(select(DBExam))
        db_exams = result.scalars().all()
        return [Exam(
            id=exam.id,
            title=exam.title,
            description=exam.description,
            duration_minutes=exam.duration_minutes,
            start_time=exam.start_time.isoformat(),
            end_time=exam.end_time.isoformat(),
            questions=json.loads(exam.questions),
            created_by=exam.created_by,
            created_at=exam.created_at.isoformat()
        ) for exam in db_exams]

@api_router.get("/exams/{exam_id}", response_model=Exam)
async def get_exam(exam_id: str, current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        result = await session.execute(select(DBExam).where(DBExam.id == exam_id))
        db_exam = result.scalar_one_or_none()
        if not db_exam:
            raise HTTPException(status_code=404, detail="Exam not found")
        return Exam(
            id=db_exam.id,
            title=db_exam.title,
            description=db_exam.description,
            duration_minutes=db_exam.duration_minutes,
            start_time=db_exam.start_time.isoformat(),
            end_time=db_exam.end_time.isoformat(),
            questions=json.loads(db_exam.questions),
            created_by=db_exam.created_by,
            created_at=db_exam.created_at.isoformat()
        )

@api_router.delete("/exams/{exam_id}")
async def delete_exam(exam_id: str, current_user: User = Depends(get_current_user)):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can delete exams")
    
    async with async_session() as session:
        result = await session.execute(delete(DBExam).where(DBExam.id == exam_id))
        await session.commit()
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Exam not found")
        return {"message": "Exam deleted successfully"}

# Session Routes
@api_router.post("/sessions/start-with-verification")
async def start_session_with_verification(data: SessionCreateWithVerification, current_user: User = Depends(get_current_user)):
    verified, confidence, message = face_service.verify_face(current_user.id, data.image_data)
    
    if not verified:
        raise HTTPException(status_code=401, detail=f"Face verification failed: {message}")
    
    async with async_session() as session:
        result = await session.execute(select(DBExam).where(DBExam.id == data.exam_id))
        exam = result.scalar_one_or_none()
        if not exam:
            raise HTTPException(status_code=404, detail="Exam not found")
        
        db_session = DBSession(
            exam_id=data.exam_id,
            student_id=current_user.id
        )
        session.add(db_session)
        await session.commit()
        
        return {
            "session": Session(
                id=db_session.id,
                exam_id=db_session.exam_id,
                student_id=db_session.student_id,
                started_at=db_session.started_at.isoformat(),
                ended_at=db_session.ended_at.isoformat() if db_session.ended_at else None,
                status=db_session.status,
                violations_count=db_session.violations_count
            ),
            "face_verification": {
                "verified": verified,
                "confidence": confidence,
                "message": message
            }
        }

@api_router.post("/sessions", response_model=Session)
async def create_session(session_data: SessionCreate, current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        # Check if exam exists
        result = await session.execute(select(DBExam).where(DBExam.id == session_data.exam_id))
        exam = result.scalar_one_or_none()
        if not exam:
            raise HTTPException(status_code=404, detail="Exam not found")
        
        db_session = DBSession(
            exam_id=session_data.exam_id,
            student_id=current_user.id
        )
        session.add(db_session)
        await session.commit()
        
        return Session(
            id=db_session.id,
            exam_id=db_session.exam_id,
            student_id=db_session.student_id,
            started_at=db_session.started_at.isoformat(),
            ended_at=db_session.ended_at.isoformat() if db_session.ended_at else None,
            status=db_session.status,
            violations_count=db_session.violations_count
        )

@api_router.get("/sessions", response_model=List[dict])
async def get_sessions(current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        query = select(DBSession).options(selectinload(DBSession.student))
        if current_user.role == "student":
            query = query.where(DBSession.student_id == current_user.id)
        result = await session.execute(query)
        db_sessions = result.scalars().all()
        # Attach user full_name to each session returned
        return [
            {
                'id': s.id,
                'exam_id': s.exam_id,
                'student_id': s.student_id,
                'student_name': s.student.full_name if s.student else '',
                'started_at': s.started_at.isoformat() if s.started_at else None,
                'ended_at': s.ended_at.isoformat() if s.ended_at else None,
                'status': s.status,
                'violations_count': s.violations_count
            } for s in db_sessions
        ]

@api_router.get("/sessions/{session_id}", response_model=Session)
async def get_session(session_id: str, current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        result = await session.execute(select(DBSession).where(DBSession.id == session_id))
        db_session = result.scalar_one_or_none()
        if not db_session:
            raise HTTPException(status_code=404, detail="Session not found")
        return Session(
            id=db_session.id,
            exam_id=db_session.exam_id,
            student_id=db_session.student_id,
            started_at=db_session.started_at.isoformat(),
            ended_at=db_session.ended_at.isoformat() if db_session.ended_at else None,
            status=db_session.status,
            violations_count=db_session.violations_count
        )

@api_router.patch("/sessions/{session_id}/end")
async def end_session(session_id: str, current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        result = await session.execute(select(DBSession).where(DBSession.id == session_id))
        db_session = result.scalar_one_or_none()
        if not db_session:
            raise HTTPException(status_code=404, detail="Session not found")
        
        await session.execute(
            update(DBSession)
            .where(DBSession.id == session_id)
            .values(ended_at=datetime.now(timezone.utc), status="completed")
        )
        await session.commit()
        return {"message": "Session ended successfully"}

@api_router.post("/sessions/{session_id}/submit")
async def submit_exam(session_id: str, answers: dict = None, current_user: User = Depends(get_current_user)):
    """Submit exam and get complete violation report"""
    async with async_session() as session:
        # Get session
        result = await session.execute(select(DBSession).where(DBSession.id == session_id))
        db_session = result.scalar_one_or_none()
        if not db_session:
            raise HTTPException(status_code=404, detail="Session not found")
        
        # Get all violations for this session
        violations_result = await session.execute(
            select(DBViolation).where(DBViolation.session_id == session_id)
            .order_by(DBViolation.timestamp)
        )
        violations = violations_result.scalars().all()
        
        # Update session with answers and completion
        await session.execute(
            update(DBSession)
            .where(DBSession.id == session_id)
            .values(
                ended_at=datetime.now(timezone.utc),
                status="completed",
                answers=json.dumps(answers or {})
            )
        )
        await session.commit()
        
        # Prepare violation report
        violation_report = []
        for v in violations:
            violation_report.append({
                "id": v.id,
                "type": v.type,
                "description": v.description,
                "severity": v.severity,
                "confidence": v.confidence_score,
                "timestamp": v.timestamp.isoformat(),
                "evidence_url": v.evidence_url,
                "bounding_boxes": json.loads(v.bounding_boxes) if v.bounding_boxes else [],
                "metrics": {
                    "speech": json.loads(v.speech_metrics) if v.speech_metrics else {},
                    "gaze": json.loads(v.gaze_metrics) if v.gaze_metrics else {},
                    "head": json.loads(v.head_metrics) if v.head_metrics else {}
                }
            })
        
        return {
            "message": "Exam submitted successfully",
            "session_id": session_id,
            "total_violations": len(violations),
            "violation_summary": {
                "critical": len([v for v in violations if v.severity == "critical"]),
                "high": len([v for v in violations if v.severity == "high"]),
                "medium": len([v for v in violations if v.severity == "medium"]),
                "low": len([v for v in violations if v.severity == "low"])
            },
            "violations": violation_report,
            "submitted_at": datetime.now(timezone.utc).isoformat()
        }

# Violation Routes
@api_router.get("/violations", response_model=List[Violation])
async def get_violations(session_id: Optional[str] = None, current_user: User = Depends(get_current_user)):
    async with async_session() as session:
        query = select(DBViolation)
        if session_id:
            query = query.where(DBViolation.session_id == session_id)
        query = query.order_by(DBViolation.timestamp.desc())
        
        result = await session.execute(query)
        db_violations = result.scalars().all()
        return [Violation(
            id=v.id,
            session_id=v.session_id,
            type=v.type,
            description=v.description,
            timestamp=v.timestamp.isoformat(),
            evidence_url=v.evidence_url,
            severity=v.severity,
            bounding_boxes=json.loads(v.bounding_boxes) if v.bounding_boxes else [],
            speech_metrics=json.loads(v.speech_metrics) if v.speech_metrics else {},
            gaze_metrics=json.loads(v.gaze_metrics) if v.gaze_metrics else {},
            head_metrics=json.loads(v.head_metrics) if v.head_metrics else {},
            hand_positions=[{"x": pos[0], "y": pos[1]} if isinstance(pos, list) and len(pos) == 2 else pos for pos in (json.loads(v.hand_positions) if v.hand_positions else [])]
        ) for v in db_violations]


@api_router.delete("/violations/{violation_id}")
async def delete_violation(violation_id: str, current_user: User = Depends(require_role(["admin"]))):
    """Delete a violation by id (admin only)."""
    async with async_session() as session:
        result = await session.execute(select(DBViolation).where(DBViolation.id == violation_id))
        v = result.scalar_one_or_none()
        if not v:
            raise HTTPException(status_code=404, detail="Violation not found")
        await session.execute(delete(DBViolation).where(DBViolation.id == violation_id))
        # Optionally decrement session count if > 0
        await session.commit()
    return {"message": "Violation deleted"}
@api_router.get("/sessions/{session_id}/violations/live")
async def get_live_violations(session_id: str, current_user: User = Depends(get_current_user)):
    """Get real-time violation count and latest violations for ongoing session"""
    async with async_session() as session:
        # Get session status
        session_result = await session.execute(select(DBSession).where(DBSession.id == session_id))
        db_session = session_result.scalar_one_or_none()
        if not db_session:
            raise HTTPException(status_code=404, detail="Session not found")
        
        # Get latest violations (last 10)
        violations_result = await session.execute(
            select(DBViolation)
            .where(DBViolation.session_id == session_id)
            .order_by(DBViolation.timestamp.desc())
            .limit(10)
        )
        latest_violations = violations_result.scalars().all()
        
        # Get violation counts by severity
        total_violations = await session.scalar(
            select(func.count(DBViolation.id)).where(DBViolation.session_id == session_id)
        )
        
        return {
            "session_id": session_id,
            "session_status": db_session.status,
            "total_violations": total_violations or 0,
            "latest_violations": [{
                "id": v.id,
                "type": v.type,
                "severity": v.severity,
                "timestamp": v.timestamp.isoformat(),
                "evidence_url": v.evidence_url
            } for v in latest_violations],
            "monitoring_active": db_session.status == "active"
        }

# Face Recognition Routes
@api_router.post("/face/add-sample")
async def add_face_sample(data: FaceSample, current_user: User = Depends(get_current_user)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can add face samples")
    
    success, message = face_service.save_face_sample(current_user.id, data.image_data, data.sample_number)
    if not success:
        raise HTTPException(status_code=400, detail=message)
    
    async with async_session() as session:
        await session.execute(
            update(DBUser)
            .where(DBUser.id == current_user.id)
            .values(face_samples_count=DBUser.face_samples_count + 1)
        )
        await session.commit()
    
    return {"message": message}

@api_router.post("/face/auto-collect")
async def auto_collect_face_samples(current_user: User = Depends(get_current_user)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can collect face samples")
    
    success, message = face_service.auto_collect_samples(current_user.id, num_samples=40)
    if not success:
        raise HTTPException(status_code=400, detail=message)
    
    # Get actual sample count from the message
    sample_count = 40  # Default, but could parse from message
    
    async with async_session() as session:
        await session.execute(
            update(DBUser)
            .where(DBUser.id == current_user.id)
            .values(face_samples_count=sample_count, face_verified=True)
        )
        await session.commit()
    
    return {"message": message, "samples_collected": sample_count}

@api_router.post("/face/train-model")
async def train_face_model(current_user: User = Depends(get_current_user)):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can train the model")
    
    success, message = face_service.train_model()
    return {"success": success, "message": message}

@api_router.post("/face/start-challenge")
async def start_liveness_challenge(current_user: User = Depends(get_current_user)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can start liveness challenge")
    
    result = face_service.start_liveness_challenge()
    return result

@api_router.post("/face/challenge-frame")
async def process_challenge_frame(data: FaceVerification, current_user: User = Depends(get_current_user)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can process challenge frames")
    
    result = face_service.process_liveness_frame(data.image_data)
    return result

@api_router.post("/face/verify-after-challenge")
async def verify_face_after_challenge(data: FaceVerification, current_user: User = Depends(get_current_user)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can verify face")
    
    verified, confidence, message = face_service.verify_face_with_challenge(current_user.id, data.image_data)
    
    if verified:
        async with async_session() as session:
            await session.execute(
                update(DBUser)
                .where(DBUser.id == current_user.id)
                .values(face_verified=True)
            )
            await session.commit()
    
    return {
        "verified": verified,
        "confidence": confidence,
        "message": message
    }

@api_router.post("/face/verify")
async def verify_face(data: FaceVerification, current_user: User = Depends(get_current_user)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can verify face")
    
    verified, confidence, message = face_service.verify_face(current_user.id, data.image_data)
    
    if verified:
        async with async_session() as session:
            await session.execute(
                update(DBUser)
                .where(DBUser.id == current_user.id)
                .values(face_verified=True)
            )
            await session.commit()
    
    return {
        "verified": verified,
        "confidence": confidence,
        "message": message
    }

# Enhanced Proctoring Analysis Route
@api_router.post("/proctoring/analyze")
async def analyze_frame(data: FrameAnalysis, request: Request, current_user: User = Depends(get_current_user)):
    """Advanced AI-powered frame analysis for proctoring violations"""
    try:
        # Use advanced proctoring engine
        violations = await proctoring_engine.analyze_frame(data.frame_data, user_id=current_user.id)
        
        # Create annotated frame
        frame = proctoring_engine.decode_frame(data.frame_data)
        annotated_frame_data = None
        
        if frame is not None and violations:
            annotated_frame = proctoring_engine.create_annotated_frame(frame, violations)
            annotated_frame_data = proctoring_engine.encode_frame(annotated_frame)
        
        # Process and save violations
        violation_responses = []
        if violations:
            async with async_session() as session:
                for violation in violations:
                    violation_id = str(uuid.uuid4())
                    
                    # Save evidence image
                    evidence_url = None
                    evidence_hash = None
                    
                    if annotated_frame_data:
                        try:
                            evidence_dir = Path(settings.upload_path) / "evidence"
                            evidence_path = evidence_dir / f"{violation_id}.jpg"
                            
                            img_data = base64.b64decode(
                                annotated_frame_data.split(',')[1] if ',' in annotated_frame_data else annotated_frame_data
                            )
                            
                            with open(evidence_path, 'wb') as f:
                                f.write(img_data)
                            
                            evidence_url = f"/evidence/{violation_id}.jpg"
                            evidence_hash = security.hash_file_content(img_data)
                            
                        except Exception as e:
                            logger.error(f"Error saving evidence: {e}")
                    
                    # Create violation record
                    # Split metrics by violation type for correct storage
                    speech_metrics = {}
                    gaze_metrics = {}
                    head_metrics = {}
                    if violation.type == 'speaking' and violation.metrics:
                        speech_metrics = violation.metrics
                    elif violation.type == 'looking_away' and violation.metrics:
                        gaze_metrics = violation.metrics
                    elif violation.type == 'head_movement' and violation.metrics:
                        head_metrics = violation.metrics

                    db_violation = DBViolation(
                        id=violation_id,
                        session_id=data.session_id,
                        type=violation.type,
                        description=violation.description,
                        severity=violation.severity,
                        confidence_score=violation.confidence,
                        evidence_url=evidence_url,
                        evidence_hash=evidence_hash,
                        bounding_boxes=json.dumps(violation.bounding_boxes or []),
                        speech_metrics=json.dumps(speech_metrics),
                        gaze_metrics=json.dumps(gaze_metrics),
                        head_metrics=json.dumps(head_metrics),
                        hand_positions=json.dumps([])
                    )
                    
                    session.add(db_violation)
                    
                    violation_responses.append({
                        "id": violation_id,
                        "type": violation.type,
                        "description": violation.description,
                        "severity": violation.severity,
                        "confidence": violation.confidence,
                        "timestamp": violation.timestamp,
                        "bounding_boxes": violation.bounding_boxes or [],
                        "metrics": violation.metrics or {}
                    })
                
                # Update session violation count
                if violations:
                    await session.execute(
                        update(DBSession)
                        .where(DBSession.id == data.session_id)
                        .values(violations_count=DBSession.violations_count + len(violations))
                    )
                
                await session.commit()
        
        # Log analysis event (but don't stop monitoring)
        await log_audit_event(
            user_id=current_user.id,
            session_id=data.session_id,
            event_type="frame_analyzed",
            event_data={
                "violations_count": len(violations),
                "violation_types": [v.type for v in violations],
                "monitoring_continues": True
            },
            request=request
        )
        
        return {
            "violations": violation_responses,
            "annotated_frame": annotated_frame_data,
            "analysis_timestamp": datetime.now(timezone.utc).isoformat(),
            "total_violations": len(violations),
            "continue_monitoring": True  # Always continue monitoring
        }
        
    except Exception as e:
        logger.error(f"Frame analysis error: {e}")
        raise HTTPException(status_code=500, detail="Frame analysis failed")

# Enhanced WebSocket endpoints for real-time proctoring
@app.websocket("/ws/student/{session_id}")
async def student_websocket_endpoint(websocket: WebSocket, session_id: str):
    """WebSocket endpoint for student proctoring"""
    from websocket_manager import manager, handle_websocket_message
    
    # Connect student
    connected = await manager.connect(websocket, session_id, user_role="student")
    if not connected:
        return
    
    try:
        while True:
            data = await websocket.receive_json()
            await handle_websocket_message(websocket, session_id, data)
    except WebSocketDisconnect:
        manager.disconnect(session_id)
    except Exception as e:
        logger.error(f"Student WebSocket error: {e}")
        manager.disconnect(session_id)

@app.websocket("/ws/admin/{admin_id}")
async def admin_websocket_endpoint(websocket: WebSocket, admin_id: str):
    """WebSocket endpoint for admin monitoring"""
    from websocket_manager import manager, handle_websocket_message
    
    # Connect admin
    connected = await manager.connect(websocket, admin_id, user_role="admin")
    if not connected:
        return
    
    try:
        while True:
            data = await websocket.receive_json()
            await handle_websocket_message(websocket, admin_id, data)
    except WebSocketDisconnect:
        manager.disconnect(admin_id)
    except Exception as e:
        logger.error(f"Admin WebSocket error: {e}")
        manager.disconnect(admin_id)

# WebSocket status endpoint
@api_router.get("/websocket/status")
async def websocket_status(current_user: User = Depends(require_role(["admin"]))):
    """Get WebSocket connection status (admin only)"""
    from websocket_manager import manager
    return manager.get_connection_stats()

@api_router.get("/stats")
async def get_stats(current_user: User = Depends(get_current_user)):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can view stats")
    
    async with async_session() as session:
        total_exams = await session.scalar(select(func.count(DBExam.id)))
        active_sessions = await session.scalar(select(func.count(DBSession.id)).where(DBSession.status == "active"))
        total_violations = await session.scalar(select(func.count(DBViolation.id)))
        total_students = await session.scalar(select(func.count(DBUser.id)).where(DBUser.role == "student"))
        
        return {
            "total_exams": total_exams or 0,
            "active_sessions": active_sessions or 0,
            "total_violations": total_violations or 0,
            "total_students": total_students or 0
        }

# Root endpoint
@app.get("/")
async def root():
    return {
        "message": "Proctoring API Server",
        "version": "1.0.0",
        "docs": "/docs",
        "api": "/api"
    }

app.include_router(api_router)

# Mount static files for evidence
evidence_dir = Path(settings.upload_path) / "evidence"
evidence_dir.mkdir(parents=True, exist_ok=True)
app.mount("/evidence", StaticFiles(directory=str(evidence_dir)), name="evidence")

if __name__ == "__main__":
    import uvicorn
    print("🚀 Starting AI Proctoring System...")
    print("📡 Server will be available at: http://localhost:8000")
    print("📚 API documentation: http://localhost:8000/docs")
    print("🔧 Admin interface: http://localhost:3000/admin")
    
    if settings.debug:
        uvicorn.run("server:app", host="127.0.0.1", port=8000, reload=True)
    else:
        uvicorn.run(app, host="127.0.0.1", port=8000)