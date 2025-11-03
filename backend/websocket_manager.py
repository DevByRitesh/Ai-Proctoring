import json
import asyncio
import logging
from typing import Dict, List, Optional
from fastapi import WebSocket, WebSocketDisconnect
from datetime import datetime, timezone
import uuid
from advanced_proctoring import proctoring_engine
from config import settings
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
from sqlalchemy import select, update
from pathlib import Path
import base64
from security import security
from models import Session as DBSession, Violation as DBViolation

logger = logging.getLogger(__name__)

# Local async DB session for WS persistence (avoid circular imports)
_ws_engine = create_async_engine(settings.database_url, echo=False, pool_pre_ping=True)
_ws_async_session = sessionmaker(_ws_engine, class_=AsyncSession, expire_on_commit=False)

# Ensure evidence directory exists
_evidence_dir = Path(settings.upload_path) / "evidence"
_evidence_dir.mkdir(parents=True, exist_ok=True)

class ConnectionManager:
    """Enhanced WebSocket connection manager for real-time proctoring"""
    
    def __init__(self):
        # Active connections: session_id -> WebSocket
        self.active_connections: Dict[str, WebSocket] = {}
        
        # Connection metadata: session_id -> metadata
        self.connection_metadata: Dict[str, Dict] = {}
        
        # Admin connections for monitoring
        self.admin_connections: Dict[str, WebSocket] = {}
        
        # Message queues for offline processing
        self.message_queues: Dict[str, List] = {}
        
        # Connection limits
        self.max_connections = settings.ws_max_connections
        self.heartbeat_interval = settings.ws_heartbeat_interval / 1000  # Convert to seconds
        
        # Start heartbeat task
        asyncio.create_task(self._heartbeat_task())
        self.session_last_disconnect_ts: Dict[str, float] = {}
    
    def force_cleanup(self, session_id: str):
        """Forcibly remove all state for a session_id without trying to close an unopened socket. Only delete references."""
        removed = False
        # Only delete from dicts, don't task .close()
        if session_id in self.active_connections:
            del self.active_connections[session_id]
            removed = True
        if session_id in self.admin_connections:
            del self.admin_connections[session_id]
            removed = True
        if session_id in self.connection_metadata:
            del self.connection_metadata[session_id]
            removed = True
        if session_id in self.message_queues:
            del self.message_queues[session_id]
            removed = True
        if removed:
            logger.info(f"[force_cleanup] Cleaned up all state for session={session_id} before new connection.")

    async def connect(self, websocket: WebSocket, session_id: str, user_id: str = None, user_role: str = "student"):
        """Connect a WebSocket client, forcibly cleaning up all remnants for last-connection-wins."""
        from time import time
        try:
            # Remove reconnect cooldown; accept immediately after cleanup
            self.force_cleanup(session_id)
            if len(self.active_connections) >= self.max_connections:
                await websocket.close(code=1013, reason="Server overloaded")
                return False
            await websocket.accept()
            if user_role == "admin":
                self.admin_connections[session_id] = websocket
            else:
                self.active_connections[session_id] = websocket
            self.connection_metadata[session_id] = {
                "user_id": user_id,
                "user_role": user_role,
                "connected_at": datetime.now(timezone.utc),
                "last_heartbeat": datetime.now(timezone.utc),
                "frame_count": 0,
                "violation_count": 0
            }
            logger.info(f"WebSocket connected: session={session_id}, user={user_id}, role={user_role}")
            try:
                await self.send_personal_message({
                    "type": "connection_established",
                    "session_id": session_id,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "message": "Proctoring connection established successfully"
                }, session_id)
            except Exception as e:
                logger.warning(f"Welcome message failed/send blocked: {e}")
            await self.broadcast_to_admins({
                "type": "student_connected",
                "session_id": session_id,
                "user_id": user_id,
                "timestamp": datetime.now(timezone.utc).isoformat()
            })
            return True
        except Exception as e:
            logger.error(f"WebSocket connection error: {e}")
            return False
    
    def disconnect(self, session_id: str):
        """Disconnect a WebSocket client and update disconnect timestamp for reconnect throttle."""
        from time import time
        try:
            # Remove from active connections
            if session_id in self.active_connections:
                del self.active_connections[session_id]
            
            if session_id in self.admin_connections:
                del self.admin_connections[session_id]
            
            # Get metadata before removing
            metadata = self.connection_metadata.get(session_id, {})
            
            # Clean up metadata
            if session_id in self.connection_metadata:
                del self.connection_metadata[session_id]
            
            # Clean up message queue
            if session_id in self.message_queues:
                del self.message_queues[session_id]
            
            logger.info(f"WebSocket disconnected: session={session_id}")
            
            # Notify admins of disconnection
            asyncio.create_task(self.broadcast_to_admins({
                "type": "student_disconnected",
                "session_id": session_id,
                "user_id": metadata.get("user_id"),
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "session_duration": (datetime.now(timezone.utc) - metadata.get("connected_at", datetime.now(timezone.utc))).total_seconds()
            }))
            self.session_last_disconnect_ts[session_id] = time()
            
        except Exception as e:
            logger.error(f"WebSocket disconnect error: {e}", exc_info=True)
    
    async def send_personal_message(self, message: dict, session_id: str):
        """Send message to specific session, catch and cleanup network errors."""
        try:
            websocket = self.active_connections.get(session_id)
            if websocket:
                try:
                    await websocket.send_text(json.dumps(message))
                    return True
                except Exception as ws_err:
                    logger.error(f"Send message WS error: {ws_err}")
                    self.disconnect(session_id)
                    return False
            else:
                if session_id not in self.message_queues:
                    self.message_queues[session_id] = []
                self.message_queues[session_id].append(message)
                return False
        except Exception as e:
            logger.error(f"Send message error: {e}")
            return False
    
    async def broadcast_to_admins(self, message: dict):
        """Broadcast message to all admin connections"""
        disconnected = []
        for session_id, websocket in self.admin_connections.items():
            try:
                await websocket.send_text(json.dumps(message))
            except Exception as e:
                logger.error(f"Admin broadcast error: {e}", exc_info=True)
                disconnected.append(session_id)
        
        # Clean up disconnected admin connections
        for session_id in disconnected:
            self.disconnect(session_id)
    
    async def process_frame(self, session_id: str, frame_data: str):
        """Process incoming frame for proctoring analysis"""
        try:
            logger.debug(f"Processing frame for session: {session_id}")
            # Update activity and frame count
            if session_id in self.connection_metadata:
                self.connection_metadata[session_id]["frame_count"] += 1
                self.connection_metadata[session_id]["last_heartbeat"] = datetime.now(timezone.utc)
            
            # Analyze frame using advanced proctoring engine
            violations = await proctoring_engine.analyze_frame(frame_data, user_id=session_id)
            if violations:
                for v in violations:
                    logger.debug(f"Violation: {v.type} - {v.description}, session: {session_id}")
            
            # Always create person bounding box for student view
            frame = proctoring_engine.decode_frame(frame_data)
            student_frame = None
            person_detected = False
            if frame is not None:
                student_frame, person_detected = proctoring_engine.create_person_bounding_box(frame)
            
            # Persist violations and evidence (independent of admin UI)
            if violations:
                admin_annotated_frame = None
                if frame is not None:
                    admin_annotated_frame = proctoring_engine.create_annotated_frame(frame, violations)
                evidence_b64 = proctoring_engine.encode_frame(admin_annotated_frame) if admin_annotated_frame is not None else None
                async with _ws_async_session() as db:
                    for violation in violations:
                        violation_id = str(uuid.uuid4())
                        evidence_url = None
                        evidence_hash = None
                        if evidence_b64:
                            try:
                                evidence_path = _evidence_dir / f"{violation_id}.jpg"
                                img_data = base64.b64decode(
                                    evidence_b64.split(',')[1] if ',' in evidence_b64 else evidence_b64
                                )
                                with open(evidence_path, 'wb') as f:
                                    f.write(img_data)
                                evidence_url = f"/evidence/{violation_id}.jpg"
                                evidence_hash = security.hash_file_content(img_data)
                            except Exception as e:
                                logger.error(f"Error saving WS evidence: {e}")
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
                            session_id=session_id,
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
                        db.add(db_violation)
                    # Update session violation count
                    await db.execute(
                        update(DBSession)
                        .where(DBSession.id == session_id)
                        .values(violations_count=DBSession.violations_count + len(violations))
                    )
                    await db.commit()
            
            # Student response - only show person bounding box, no violations
            student_response = {
                "type": "monitoring_status",
                "session_id": session_id,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "monitoring_active": True,
                "continue_monitoring": True,
                "person_detected": person_detected,
                "annotated_frame": proctoring_engine.encode_frame(student_frame) if student_frame is not None else None
            }
            
            # Send clean monitoring status to student
            await self.send_personal_message(student_response, session_id)
            
            # If violations detected, send detailed info only to admins
            if violations:
                admin_annotated_frame = None
                if frame is not None:
                    admin_annotated_frame = proctoring_engine.create_annotated_frame(frame, violations)
                admin_message = {
                    "type": "violation_detected",
                    "session_id": session_id,
                    "user_id": self.connection_metadata.get(session_id, {}).get("user_id"),
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "violations": [
                        {
                            "type": violation.type,
                            "description": violation.description,
                            "severity": violation.severity,
                            "confidence": violation.confidence,
                            "timestamp": violation.timestamp,
                            "bounding_boxes": violation.bounding_boxes or [],
                            "metrics": violation.metrics or {}
                        }
                        for violation in violations
                    ],
                    "evidence_frame": proctoring_engine.encode_frame(admin_annotated_frame) if admin_annotated_frame is not None else None
                }
                await self.broadcast_to_admins(admin_message)
            
        except Exception as e:
            logger.error(f"Frame processing error: {e}", exc_info=True)
            await self.send_personal_message({
                "type": "monitoring_status",
                "monitoring_active": False,
                "continue_monitoring": True,
                "error": "Frame processing failed",
                "timestamp": datetime.now(timezone.utc).isoformat()
            }, session_id)
    
    async def handle_heartbeat(self, session_id: str):
        """Handle heartbeat from client"""
        if session_id in self.connection_metadata:
            self.connection_metadata[session_id]["last_heartbeat"] = datetime.now(timezone.utc)
        # Send heartbeat response (pong)
        await self.send_personal_message({
            "type": "pong",
            "timestamp": datetime.now(timezone.utc).isoformat()
        }, session_id)
    
    async def _heartbeat_task(self):
        """Background task to check connection health"""
        while True:
            try:
                await asyncio.sleep(self.heartbeat_interval)
                current_time = datetime.now(timezone.utc)
                disconnected_sessions = []
                for session_id, metadata in self.connection_metadata.items():
                    last_heartbeat = metadata.get("last_heartbeat", current_time)
                    # If no heartbeat or message in 30 seconds, disconnect
                    if (current_time - last_heartbeat).total_seconds() > 30:
                        disconnected_sessions.append(session_id)
                for session_id in disconnected_sessions:
                    logger.warning(f"Force disconnecting stale connection: {session_id}")
                    self.disconnect(session_id)
            except Exception as e:
                logger.error(f"Heartbeat task error: {e}")
    
    def get_connection_stats(self) -> dict:
        """Get connection statistics"""
        return {
            "total_connections": len(self.active_connections),
            "admin_connections": len(self.admin_connections),
            "max_connections": self.max_connections,
            "active_sessions": list(self.active_connections.keys()),
            "connection_metadata": self.connection_metadata
        }
    
    async def send_system_message(self, message: str, severity: str = "info"):
        """Send system message to all connections"""
        system_message = {
            "type": "system_message",
            "message": message,
            "severity": severity,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }
        
        # Send to all student connections
        for session_id in list(self.active_connections.keys()):
            await self.send_personal_message(system_message, session_id)
        
        # Send to all admin connections
        await self.broadcast_to_admins(system_message)

# Global connection manager instance
manager = ConnectionManager()

# WebSocket message handlers
async def handle_websocket_message(websocket: WebSocket, session_id: str, message: dict):
    """Handle incoming WebSocket messages"""
    try:
        message_type = message.get("type")
        
        if message_type == "frame":
            await manager.process_frame(session_id, message.get("frame_data"))
        
        elif message_type == "heartbeat":
            await manager.handle_heartbeat(session_id)
        
        elif message_type == "status_request":
            stats = manager.get_connection_stats()
            await manager.send_personal_message({
                "type": "status_response",
                "stats": stats,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }, session_id)
        
        else:
            logger.warning(f"Unknown message type: {message_type}")
            await manager.send_personal_message({
                "type": "error",
                "message": f"Unknown message type: {message_type}",
                "timestamp": datetime.now(timezone.utc).isoformat()
            }, session_id)
    
    except Exception as e:
        logger.error(f"Message handling error: {e}", exc_info=True)
        await manager.send_personal_message({
            "type": "error",
            "message": "Message processing failed",
            "timestamp": datetime.now(timezone.utc).isoformat()
        }, session_id)