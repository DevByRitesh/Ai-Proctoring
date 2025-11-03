import os
from pathlib import Path
from typing import List, Optional
from pydantic import BaseModel

# Load environment variables from .env file
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

class Settings(BaseModel):
    # Application
    app_name: str = "AI Proctoring System"
    version: str = "1.0.0"
    debug: bool = False
    
    # Database
    database_url: str = "sqlite+aiosqlite:///./proctoring.db"
    redis_url: Optional[str] = None
    
    # Security
    secret_key: str = "change-this-in-production"
    jwt_secret: str = "change-this-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480
    
    # CORS
    cors_origins: List[str] = ["http://localhost:3000", "http://localhost:4200"]
    
    # File Upload
    upload_path: str = "./uploads"
    max_file_size: int = 10 * 1024 * 1024  # 10MB
    
    # AI Configuration
    face_recognition_threshold: float = 0.85
    anti_spoofing_enabled: bool = True
    violation_sensitivity: str = "medium"
    
    # Email
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    
    # Rate Limiting
    rate_limit_requests: int = 100
    rate_limit_window: int = 900  # 15 minutes
    
    # WebSocket
    ws_max_connections: int = 1000
    ws_heartbeat_interval: int = 30000
    
    # Monitoring
    enable_analytics: bool = True
    log_level: str = "info"
    sentry_dsn: Optional[str] = None
    
    def __init__(self, **kwargs):
        # Load from environment variables
        env_data = {
            'app_name': os.getenv('APP_NAME', 'AI Proctoring System'),
            'version': os.getenv('VERSION', '1.0.0'),
            'debug': os.getenv('DEBUG', 'false').lower() == 'true',
            'database_url': os.getenv('DATABASE_URL', 'sqlite+aiosqlite:///./proctoring.db'),
            'redis_url': os.getenv('REDIS_URL'),
            'secret_key': os.getenv('SECRET_KEY', 'change-this-in-production'),
            'jwt_secret': os.getenv('JWT_SECRET', 'change-this-in-production'),
            'jwt_algorithm': os.getenv('JWT_ALGORITHM', 'HS256'),
            'access_token_expire_minutes': int(os.getenv('ACCESS_TOKEN_EXPIRE_MINUTES', '480')),
            'cors_origins': os.getenv('CORS_ORIGINS', 'http://localhost:3000,http://localhost:4200').split(','),
            'upload_path': os.getenv('UPLOAD_PATH', './uploads'),
            'max_file_size': int(os.getenv('MAX_FILE_SIZE', '10485760')),
            'face_recognition_threshold': float(os.getenv('FACE_RECOGNITION_THRESHOLD', '0.85')),
            'anti_spoofing_enabled': os.getenv('ANTI_SPOOFING_ENABLED', 'true').lower() == 'true',
            'violation_sensitivity': os.getenv('VIOLATION_SENSITIVITY', 'medium'),
            'smtp_host': os.getenv('SMTP_HOST'),
            'smtp_port': int(os.getenv('SMTP_PORT', '587')),
            'smtp_user': os.getenv('SMTP_USER'),
            'smtp_password': os.getenv('SMTP_PASSWORD'),
            'rate_limit_requests': int(os.getenv('RATE_LIMIT_REQUESTS', '100')),
            'rate_limit_window': int(os.getenv('RATE_LIMIT_WINDOW', '900')),
            'ws_max_connections': int(os.getenv('WS_MAX_CONNECTIONS', '1000')),
            'ws_heartbeat_interval': int(os.getenv('WS_HEARTBEAT_INTERVAL', '30000')),
            'enable_analytics': os.getenv('ENABLE_ANALYTICS', 'true').lower() == 'true',
            'log_level': os.getenv('LOG_LEVEL', 'info'),
            'sentry_dsn': os.getenv('SENTRY_DSN')
        }
        super().__init__(**{**env_data, **kwargs})

# Global settings instance
settings = Settings()

# Create upload directory
Path(settings.upload_path).mkdir(parents=True, exist_ok=True)