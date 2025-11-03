# 🚀 Production Deployment Guide

This guide provides step-by-step instructions for deploying the AI Online Exam Proctoring System in production environments.

## 📋 Prerequisites

### System Requirements
- **CPU**: 4+ cores (8+ recommended for high load)
- **RAM**: 8GB minimum (16GB+ recommended)
- **Storage**: 100GB+ SSD storage
- **Network**: Stable internet connection with low latency
- **OS**: Ubuntu 20.04+ / CentOS 8+ / RHEL 8+

### Software Dependencies
- Docker 20.10+
- Docker Compose 2.0+
- Git
- SSL certificates (for HTTPS)

## 🔧 Pre-Deployment Setup

### 1. Server Preparation

```bash
# Update system packages
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Verify installations
docker --version
docker-compose --version
```

### 2. Clone Repository

```bash
git clone <your-repository-url>
cd Proctoring-main
```

### 3. Environment Configuration

```bash
# Copy environment template
cp .env.example .env

# Edit configuration
nano .env
```

#### Required Environment Variables

```env
# Database Configuration
POSTGRES_PASSWORD=your_secure_database_password
DATABASE_URL=postgresql://proctoring_user:your_secure_database_password@postgres:5432/proctoring_prod

# Redis Configuration
REDIS_PASSWORD=your_secure_redis_password

# Security Keys (Generate strong keys!)
SECRET_KEY=your_super_secure_secret_key_64_chars_minimum
JWT_SECRET=your_jwt_secret_key_32_chars_minimum

# Domain Configuration
CORS_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
REACT_APP_BACKEND_URL=https://api.yourdomain.com

# SSL Configuration
SSL_CERT_PATH=/etc/ssl/certs/yourdomain.crt
SSL_KEY_PATH=/etc/ssl/private/yourdomain.key

# Monitoring (Optional)
GRAFANA_PASSWORD=your_grafana_admin_password
SENTRY_DSN=your_sentry_dsn_for_error_tracking
```

### 4. SSL Certificate Setup

#### Option A: Let's Encrypt (Recommended)

```bash
# Install Certbot
sudo apt install certbot

# Generate certificates
sudo certbot certonly --standalone -d yourdomain.com -d www.yourdomain.com

# Copy certificates to project
sudo mkdir -p ./nginx/ssl
sudo cp /etc/letsencrypt/live/yourdomain.com/fullchain.pem ./nginx/ssl/
sudo cp /etc/letsencrypt/live/yourdomain.com/privkey.pem ./nginx/ssl/
sudo chown -R $USER:$USER ./nginx/ssl/
```

#### Option B: Custom Certificates

```bash
# Create SSL directory
mkdir -p ./nginx/ssl

# Copy your certificates
cp your-certificate.crt ./nginx/ssl/
cp your-private-key.key ./nginx/ssl/
```

## 🚀 Deployment Steps

### 1. Build and Start Services

```bash
# Build all services
docker-compose build

# Start in production mode
docker-compose up -d

# Verify all services are running
docker-compose ps
```

### 2. Database Initialization

```bash
# Run database migrations
docker-compose exec backend python -c "
from models import Base
from sqlalchemy import create_engine
import os

engine = create_engine(os.getenv('DATABASE_URL'))
Base.metadata.create_all(engine)
print('Database initialized successfully')
"

# Create admin user
docker-compose exec backend python -c "
import asyncio
from server import async_session
from models import User
from security import security

async def create_admin():
    async with async_session() as session:
        admin = User(
            email='admin@yourdomain.com',
            password=security.get_password_hash('your_admin_password'),
            full_name='System Administrator',
            role='admin',
            is_active=True
        )
        session.add(admin)
        await session.commit()
        print('Admin user created successfully')

asyncio.run(create_admin())
"
```

### 3. Verify Deployment

```bash
# Check service health
curl -f http://localhost/health
curl -f http://localhost:8000/api/health

# Check logs
docker-compose logs backend
docker-compose logs frontend
docker-compose logs nginx
```

## 🔒 Security Hardening

### 1. Firewall Configuration

```bash
# Configure UFW firewall
sudo ufw enable
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw deny 5432/tcp   # Block direct database access
sudo ufw deny 6379/tcp   # Block direct Redis access
```

### 2. Docker Security

```bash
# Create docker-compose override for security
cat > docker-compose.override.yml << EOF
version: '3.8'
services:
  backend:
    security_opt:
      - no-new-privileges:true
    read_only: true
    tmpfs:
      - /tmp
      - /var/tmp
    
  frontend:
    security_opt:
      - no-new-privileges:true
    read_only: true
    
  postgres:
    security_opt:
      - no-new-privileges:true
    
  redis:
    security_opt:
      - no-new-privileges:true
EOF
```

### 3. System Security

```bash
# Disable root login
sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config
sudo systemctl restart ssh

# Configure automatic security updates
sudo apt install unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

## 📊 Monitoring Setup

### 1. Enable Monitoring Stack

```bash
# Start with monitoring profile
docker-compose --profile monitoring up -d

# Access monitoring dashboards
echo "Prometheus: http://localhost:9090"
echo "Grafana: http://localhost:3001 (admin/your_grafana_password)"
```

### 2. Configure Alerts

```bash
# Create alerting rules
mkdir -p ./monitoring/prometheus/rules

cat > ./monitoring/prometheus/rules/alerts.yml << EOF
groups:
  - name: proctoring_alerts
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: High error rate detected
          
      - alert: DatabaseDown
        expr: up{job="postgres"} == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: Database is down
EOF
```

## 🔄 Backup Strategy

### 1. Database Backup

```bash
# Create backup script
cat > backup-database.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/var/backups/proctoring"
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/proctoring_backup_$DATE.sql"

mkdir -p $BACKUP_DIR

docker-compose exec -T postgres pg_dump -U proctoring_user proctoring_prod > $BACKUP_FILE

# Compress backup
gzip $BACKUP_FILE

# Keep only last 7 days of backups
find $BACKUP_DIR -name "*.sql.gz" -mtime +7 -delete

echo "Backup completed: $BACKUP_FILE.gz"
EOF

chmod +x backup-database.sh

# Schedule daily backups
echo "0 2 * * * /path/to/backup-database.sh" | sudo crontab -
```

### 2. File Backup

```bash
# Backup uploaded files and evidence
cat > backup-files.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/var/backups/proctoring"
DATE=$(date +%Y%m%d_%H%M%S)

# Backup uploads directory
tar -czf "$BACKUP_DIR/uploads_backup_$DATE.tar.gz" ./backend/uploads/

# Keep only last 30 days of file backups
find $BACKUP_DIR -name "uploads_backup_*.tar.gz" -mtime +30 -delete

echo "File backup completed: uploads_backup_$DATE.tar.gz"
EOF

chmod +x backup-files.sh
```

## 🔧 Maintenance

### 1. Log Rotation

```bash
# Configure log rotation
sudo cat > /etc/logrotate.d/proctoring << EOF
/var/lib/docker/containers/*/*.log {
    daily
    rotate 7
    compress
    delaycompress
    missingok
    notifempty
    create 0644 root root
}
EOF
```

### 2. Update Procedure

```bash
# Create update script
cat > update-system.sh << 'EOF'
#!/bin/bash
set -e

echo "Starting system update..."

# Pull latest changes
git pull origin main

# Backup database before update
./backup-database.sh

# Update containers
docker-compose pull
docker-compose up -d --build

# Verify health
sleep 30
curl -f http://localhost/health || exit 1

echo "Update completed successfully"
EOF

chmod +x update-system.sh
```

## 🚨 Troubleshooting

### Common Issues

#### 1. Service Won't Start
```bash
# Check logs
docker-compose logs service_name

# Check resource usage
docker stats

# Restart specific service
docker-compose restart service_name
```

#### 2. Database Connection Issues
```bash
# Check database status
docker-compose exec postgres pg_isready -U proctoring_user

# Reset database connection
docker-compose restart postgres backend
```

#### 3. SSL Certificate Issues
```bash
# Verify certificate validity
openssl x509 -in ./nginx/ssl/certificate.crt -text -noout

# Test SSL configuration
openssl s_client -connect yourdomain.com:443
```

### Performance Optimization

#### 1. Database Optimization
```sql
-- Connect to database and run optimization queries
-- docker-compose exec postgres psql -U proctoring_user -d proctoring_prod

-- Create indexes for better performance
CREATE INDEX CONCURRENTLY idx_violations_session_timestamp ON violations(session_id, timestamp);
CREATE INDEX CONCURRENTLY idx_sessions_student_status ON sessions(student_id, status);
CREATE INDEX CONCURRENTLY idx_audit_logs_user_timestamp ON audit_logs(user_id, timestamp);

-- Analyze tables
ANALYZE;
```

#### 2. Redis Optimization
```bash
# Configure Redis for production
docker-compose exec redis redis-cli CONFIG SET maxmemory 2gb
docker-compose exec redis redis-cli CONFIG SET maxmemory-policy allkeys-lru
```

## 📞 Support

### Health Checks
- Application: `https://yourdomain.com/health`
- API: `https://api.yourdomain.com/api/health`
- Database: `docker-compose exec postgres pg_isready`

### Log Locations
- Application logs: `docker-compose logs backend`
- Nginx logs: `docker-compose logs nginx`
- Database logs: `docker-compose logs postgres`

### Emergency Procedures
1. **System Down**: Run `docker-compose restart`
2. **Database Issues**: Restore from latest backup
3. **High Load**: Scale backend service: `docker-compose up -d --scale backend=3`

For additional support, refer to the main [README.md](README.md) or create an issue in the repository.