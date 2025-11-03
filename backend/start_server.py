#!/usr/bin/env python3
"""
AI Proctoring System - Server Startup Script
"""

import uvicorn
import os
import sys
from pathlib import Path

# Add current directory to Python path
sys.path.insert(0, str(Path(__file__).parent))

def main():
    """Start the FastAPI server"""
    
    print("🚀 Starting AI Proctoring System...")
    print("📡 Server will be available at: http://localhost:8000")
    print("📚 API documentation: http://localhost:8000/docs")
    print("🔧 Admin interface: http://localhost:3000/admin")
    print("=" * 50)
    
    # Check if running in development mode
    debug_mode = os.getenv('DEBUG', 'true').lower() == 'true'
    
    if debug_mode:
        print("🔧 Running in DEVELOPMENT mode with auto-reload")
        uvicorn.run(
            "server:app",
            host="127.0.0.1",
            port=8000,
            reload=True,
            log_level="info"
        )
    else:
        print("🚀 Running in PRODUCTION mode")
        uvicorn.run(
            "server:app",
            host="127.0.0.1",
            port=8000,
            workers=1,
            log_level="info"
        )

if __name__ == "__main__":
    main()