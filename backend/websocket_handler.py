from fastapi import WebSocket, WebSocketDisconnect
import json
import os
from datetime import datetime, timezone
import uuid
import base64
from pathlib import Path
from proctoring_service import ProctoringService
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
from database import Session as DBSession, Violation as DBViolation
from sqlalchemy import select

class ConnectionManager:
    def __init__(self):
        self.active_connections: dict[str, WebSocket] = {}
        self.proctoring_service = ProctoringService()
        
        # SQLite database
        database_url = os.environ.get('DATABASE_URL', 'sqlite+aiosqlite:///./proctoring.db')
        self.engine = create_async_engine(database_url)
        self.async_session = sessionmaker(self.engine, class_=AsyncSession, expire_on_commit=False)
        
        # Evidence storage
        self.evidence_dir = Path(__file__).parent / "evidence"
        # Ensure directory exists even if parent folders are missing
        self.evidence_dir.mkdir(parents=True, exist_ok=True)
    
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
    
    async def connect(self, websocket: WebSocket, session_id: str):
        await websocket.accept()
        self.active_connections[session_id] = websocket
    
    def disconnect(self, session_id: str):
        if session_id in self.active_connections:
            del self.active_connections[session_id]
    
    async def log_violation(self, session_id: str, violation: dict, frame_data: str = None):
        """Log violation to database (SQLite via SQLAlchemy) and save evidence image."""
        violation_id = str(uuid.uuid4())
        evidence_url = None
        if frame_data:
            try:
                evidence_path = self.evidence_dir / f"{violation_id}.jpg"
                img_data = base64.b64decode(frame_data.split(',')[1] if ',' in frame_data else frame_data)
                with open(evidence_path, 'wb') as f:
                    f.write(img_data)
                evidence_url = f"/evidence/{violation_id}.jpg"
            except Exception as e:
                print(f"Error saving evidence: {e}")

        try:
            async with self.async_session() as session:
                db_violation = DBViolation(
                    id=violation_id,
                    session_id=session_id,
                    type=violation.get('type', 'unknown'),
                    description=violation.get('description', ''),
                    severity=violation.get('severity', 'medium'),
                    evidence_url=evidence_url,
                )
                # Optional metrics - convert numpy types to native Python types
                import json as _json
                if violation.get('bounding_boxes') is not None:
                    db_violation.bounding_boxes = _json.dumps(self.convert_numpy_types(violation.get('bounding_boxes')))
                if violation.get('speech_metrics') is not None:
                    db_violation.speech_metrics = _json.dumps(self.convert_numpy_types(violation.get('speech_metrics')))
                if violation.get('gaze_metrics') is not None:
                    db_violation.gaze_metrics = _json.dumps(self.convert_numpy_types(violation.get('gaze_metrics')))
                if violation.get('head_metrics') is not None:
                    db_violation.head_metrics = _json.dumps(self.convert_numpy_types(violation.get('head_metrics')))
                if violation.get('hand_positions') is not None:
                    db_violation.hand_positions = _json.dumps(self.convert_numpy_types(violation.get('hand_positions')))

                session.add(db_violation)
                # Increment session count
                from sqlalchemy import update as _update
                await session.execute(
                    _update(DBSession)
                    .where(DBSession.id == session_id)
                    .values(violations_count=DBSession.violations_count + 1)
                )
                await session.commit()
        except Exception as e:
            print(f"Error logging violation to DB: {e}")

        return {
            "id": violation_id,
            "session_id": session_id,
            "type": violation.get('type', 'unknown'),
            "description": violation.get('description', ''),
            "severity": violation.get('severity', 'medium'),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "evidence_url": evidence_url,
        }
    
    async def process_frame(self, session_id: str, frame_data: str):
        """Process incoming frame for violations with enhanced features"""
        try:
            # Get user_id from session
            user_id = None
            session_active = False
            try:
                async with self.async_session() as session:
                    result = await session.execute(select(DBSession).where(DBSession.id == session_id))
                    db_session = result.scalar_one_or_none()
                    if db_session:
                        user_id = db_session.student_id
                        session_active = (db_session.status == "active")
            except Exception as e:
                print(f"Error getting user_id from session: {e}")
            # If session ended or not found, ignore incoming frames
            if not session_active:
                return None
            
            violations = await self.proctoring_service.process_frame(frame_data, user_id=user_id)
            
            # Create annotated frame with bounding boxes
            frame = self.proctoring_service.decode_frame(frame_data)
            annotated_frame = None
            annotated_frame_data = None
            
            if frame is not None:
                annotated_frame = self.proctoring_service.create_annotated_frame(frame, violations or [])
                annotated_frame_data = self.proctoring_service.encode_frame(annotated_frame)
            
            if violations:
                for violation in violations:
                    # Save annotated frame as evidence
                    evidence_data = annotated_frame_data if annotated_frame_data else frame_data
                    await self.log_violation(session_id, violation, evidence_data)
                
                # Send violations and annotated frame back to client
                if session_id in self.active_connections:
                    await self.active_connections[session_id].send_json({
                        "type": "violations",
                        "data": self.convert_numpy_types(violations),
                        "annotated_frame": annotated_frame_data,
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    })
            else:
                # Send status update even when no violations
                if session_id in self.active_connections:
                    await self.active_connections[session_id].send_json({
                        "type": "status_update",
                        "data": [],
                        "annotated_frame": annotated_frame_data,
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    })
            
            return violations
        except Exception as e:
            print(f"Error processing frame: {e}")
            return None

manager = ConnectionManager()