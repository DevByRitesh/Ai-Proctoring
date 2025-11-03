from sqlalchemy import Column, String, Integer, DateTime, Text, Float, Boolean, ForeignKey, JSON, Index
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
import uuid
import enum

Base = declarative_base()

class UserRole(str, enum.Enum):
    ADMIN = "admin"
    STUDENT = "student"
    PROCTOR = "proctor"

class SessionStatus(str, enum.Enum):
    PENDING = "pending"
    ACTIVE = "active"
    PAUSED = "paused"
    COMPLETED = "completed"
    TERMINATED = "terminated"

class ViolationSeverity(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"

class User(Base):
    __tablename__ = 'users'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String(255), unique=True, nullable=False, index=True)
    password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default=UserRole.STUDENT)
    
    # Face recognition
    face_verified = Column(Boolean, default=False)
    face_samples_count = Column(Integer, default=0)
    
    # Security
    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    last_login = Column(DateTime(timezone=True))
    failed_login_attempts = Column(Integer, default=0)
    locked_until = Column(DateTime(timezone=True))
    
    # Metadata
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    
    # Relationships
    created_exams = relationship("Exam", back_populates="creator", foreign_keys="Exam.created_by")
    sessions = relationship("Session", back_populates="student")

class Exam(Base):
    __tablename__ = 'exams'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    title = Column(String(255), nullable=False)
    description = Column(Text)
    duration_minutes = Column(Integer, nullable=False)
    
    # Scheduling
    start_time = Column(DateTime(timezone=True), nullable=False)
    end_time = Column(DateTime(timezone=True), nullable=False)
    
    # Content
    questions = Column(JSON)  # Structured question data
    instructions = Column(Text)
    
    # Proctoring settings
    proctoring_enabled = Column(Boolean, default=True)
    face_verification_required = Column(Boolean, default=True)
    screen_recording_enabled = Column(Boolean, default=True)
    browser_lockdown = Column(Boolean, default=True)
    
    # Scoring
    total_marks = Column(Integer, default=0)
    passing_marks = Column(Integer, default=0)
    
    # Status
    is_published = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    
    # Metadata
    created_by = Column(String(36), ForeignKey('users.id'), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    
    # Relationships
    creator = relationship("User", back_populates="created_exams", foreign_keys=[created_by])
    sessions = relationship("Session", back_populates="exam")

class Session(Base):
    __tablename__ = 'sessions'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    exam_id = Column(String(36), ForeignKey('exams.id'), nullable=False)
    student_id = Column(String(36), ForeignKey('users.id'), nullable=False)
    
    # Timing
    started_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    ended_at = Column(DateTime(timezone=True))
    duration_seconds = Column(Integer, default=0)
    
    # Status
    status = Column(String(50), default=SessionStatus.PENDING)
    
    # Proctoring data
    violations_count = Column(Integer, default=0)
    face_verification_passed = Column(Boolean, default=False)
    browser_events = Column(JSON)  # Tab switches, window focus, etc.
    
    # Scoring
    answers = Column(JSON)  # Student answers
    score = Column(Float, default=0.0)
    percentage = Column(Float, default=0.0)
    
    # Metadata
    ip_address = Column(String(45))  # IPv6 support
    user_agent = Column(Text)
    screen_resolution = Column(String(20))
    
    # Relationships
    exam = relationship("Exam", back_populates="sessions")
    student = relationship("User", back_populates="sessions")
    violations = relationship("Violation", back_populates="session")

class Violation(Base):
    __tablename__ = 'violations'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), ForeignKey('sessions.id'), nullable=False)
    
    # Violation details
    type = Column(String(100), nullable=False)  # speaking, multiple_persons, phone_detected, etc.
    description = Column(Text)
    severity = Column(String(50), default=ViolationSeverity.MEDIUM)
    
    # Evidence
    evidence_url = Column(String(500))
    evidence_hash = Column(String(64))  # SHA-256 hash for integrity
    
    # AI Analysis data
    confidence_score = Column(Float, default=0.0)
    bounding_boxes = Column(JSON)  # Object detection boxes
    
    # Biometric data
    speech_metrics = Column(JSON)
    gaze_metrics = Column(JSON)
    head_metrics = Column(JSON)
    hand_positions = Column(JSON)
    
    # Metadata
    timestamp = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    processed = Column(Boolean, default=False)
    
    # Relationships
    session = relationship("Session", back_populates="violations")

class AuditLog(Base):
    __tablename__ = 'audit_logs'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey('users.id'))
    session_id = Column(String(36), ForeignKey('sessions.id'))
    
    # Event details
    event_type = Column(String(100), nullable=False)  # login, exam_start, violation, etc.
    event_data = Column(JSON)
    
    # Request details
    ip_address = Column(String(45))
    user_agent = Column(Text)
    
    # Metadata
    timestamp = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class SystemConfig(Base):
    __tablename__ = 'system_config'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    key = Column(String(100), unique=True, nullable=False)
    value = Column(Text)
    description = Column(Text)
    
    # Metadata
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

# Indexes for performance
Index('idx_user_email', User.email)
Index('idx_session_student_exam', Session.student_id, Session.exam_id)
Index('idx_violation_session_timestamp', Violation.session_id, Violation.timestamp)
Index('idx_audit_user_timestamp', AuditLog.user_id, AuditLog.timestamp)
Index('idx_exam_active_published', Exam.is_active, Exam.is_published)