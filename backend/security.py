import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from passlib.context import CryptContext
from jose import JWTError, jwt
from fastapi import HTTPException, status
from config import settings
import logging

logger = logging.getLogger(__name__)

# Password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

class SecurityManager:
    def __init__(self):
        self.secret_key = settings.secret_key
        self.jwt_secret = settings.jwt_secret
        self.algorithm = settings.jwt_algorithm
        self.access_token_expire_minutes = settings.access_token_expire_minutes
    
    def verify_password(self, plain_password: str, hashed_password: str) -> bool:
        """Verify a password against its hash"""
        try:
            return pwd_context.verify(plain_password, hashed_password)
        except Exception as e:
            logger.error(f"Password verification error: {e}")
            return False
    
    def get_password_hash(self, password: str) -> str:
        """Hash a password"""
        return pwd_context.hash(password)
    
    def create_access_token(self, data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
        """Create JWT access token"""
        to_encode = data.copy()
        
        if expires_delta:
            expire = datetime.now(timezone.utc) + expires_delta
        else:
            expire = datetime.now(timezone.utc) + timedelta(minutes=self.access_token_expire_minutes)
        
        to_encode.update({
            "exp": expire,
            "iat": datetime.now(timezone.utc),
            "type": "access"
        })
        
        try:
            encoded_jwt = jwt.encode(to_encode, self.jwt_secret, algorithm=self.algorithm)
            return encoded_jwt
        except Exception as e:
            logger.error(f"Token creation error: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not create access token"
            )
    
    def verify_token(self, token: str) -> Dict[str, Any]:
        """Verify and decode JWT token"""
        try:
            payload = jwt.decode(token, self.jwt_secret, algorithms=[self.algorithm])
            
            # Check token type
            if payload.get("type") != "access":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid token type"
                )
            
            return payload
        except JWTError as e:
            logger.warning(f"Token verification failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not validate credentials"
            )
    
    def create_session_token(self, user_id: str, session_id: str) -> str:
        """Create session-specific token for exam taking"""
        data = {
            "sub": user_id,
            "session_id": session_id,
            "type": "session"
        }
        return self.create_access_token(data, expires_delta=timedelta(hours=4))
    
    def generate_secure_filename(self, original_filename: str) -> str:
        """Generate secure filename for uploads"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        random_suffix = secrets.token_hex(8)
        file_extension = original_filename.split('.')[-1] if '.' in original_filename else 'bin'
        return f"{timestamp}_{random_suffix}.{file_extension}"
    
    def hash_file_content(self, content: bytes) -> str:
        """Generate hash of file content for integrity checking"""
        return hashlib.sha256(content).hexdigest()
    
    def validate_file_type(self, filename: str, allowed_types: list) -> bool:
        """Validate file type based on extension"""
        if not filename:
            return False
        
        file_extension = filename.lower().split('.')[-1]
        return file_extension in allowed_types
    
    def sanitize_input(self, text: str, max_length: int = 1000) -> str:
        """Sanitize user input"""
        if not text:
            return ""
        
        # Remove potentially dangerous characters
        sanitized = text.strip()[:max_length]
        
        # Basic XSS prevention
        dangerous_chars = ['<', '>', '"', "'", '&', 'javascript:', 'data:']
        for char in dangerous_chars:
            sanitized = sanitized.replace(char, '')
        
        return sanitized

# Global security manager instance
security = SecurityManager()

# Rate limiting storage (in production, use Redis)
rate_limit_storage = {}

def check_rate_limit(identifier: str, limit: int = None, window: int = None) -> bool:
    """Simple rate limiting (use Redis in production)"""
    if limit is None:
        limit = settings.rate_limit_requests
    if window is None:
        window = settings.rate_limit_window
    
    now = datetime.now()
    
    if identifier not in rate_limit_storage:
        rate_limit_storage[identifier] = []
    
    # Clean old entries
    rate_limit_storage[identifier] = [
        timestamp for timestamp in rate_limit_storage[identifier]
        if (now - timestamp).total_seconds() < window
    ]
    
    # Check limit
    if len(rate_limit_storage[identifier]) >= limit:
        return False
    
    # Add current request
    rate_limit_storage[identifier].append(now)
    return True