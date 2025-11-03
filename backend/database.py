from sqlalchemy import Column, String, Integer, DateTime, Text, Float, Boolean
from sqlalchemy.ext.declarative import declarative_base
from datetime import datetime
import uuid

Base = declarative_base()

class User(Base):
    __tablename__ = 'users'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String(255), unique=True, nullable=False)
    password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default='student')
    face_verified = Column(Boolean, default=False)
    face_samples_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

class Exam(Base):
    __tablename__ = 'exams'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    title = Column(String(255), nullable=False)
    description = Column(Text)
    duration_minutes = Column(Integer, nullable=False)
    start_time = Column(String(255), nullable=False)
    end_time = Column(String(255), nullable=False)
    questions = Column(Text)  # JSON string
    created_by = Column(String(36), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

class Session(Base):
    __tablename__ = 'sessions'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    exam_id = Column(String(36), nullable=False)
    student_id = Column(String(36), nullable=False)
    started_at = Column(DateTime, default=datetime.utcnow)
    ended_at = Column(DateTime)
    status = Column(String(50), default='active')
    violations_count = Column(Integer, default=0)

class Violation(Base):
    __tablename__ = 'violations'
    
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), nullable=False)
    type = Column(String(100), nullable=False)
    description = Column(Text)
    timestamp = Column(DateTime, default=datetime.utcnow)
    evidence_url = Column(String(500))
    severity = Column(String(50), default='medium')
    bounding_boxes = Column(Text)  # JSON string
    speech_metrics = Column(Text)  # JSON string
    gaze_metrics = Column(Text)  # JSON string
    head_metrics = Column(Text)  # JSON string
    hand_positions = Column(Text)  # JSON string

# Database helper functions
async def init_database(engine):
    """Initialize database tables"""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

async def get_db_session(async_session):
    """Get database session"""
    async with async_session() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()