# User Management System — DevOps Deployment & Full-Stack Project

A containerized full-stack **User Management System** built with **Spring Boot (Java 17)**, **PostgreSQL**, **Nginx Reverse Proxy**, **Vanilla HTML/CSS/JS**, **Docker Compose**, and **GitHub Actions CI/CD**.

---

## 1. Infrastructure Architecture

```text
                  Internet / Client
                          │
                 HTTP (Port 80)
                          ▼
         ┌─────────────────────────────────┐
         │      Nginx Reverse Proxy        │
         │  /ui/ ──▶ Static Frontend       │
         │  /    ──▶ Proxy to app:8081     │
         └────────────────┬────────────────┘
                          │  Docker Network: app-net (Internal)
                          ▼
         ┌─────────────────────────────────┐
         │   Spring Boot REST API (app)    │
         │   Port: 8081 (Not public)       │
         │   Non-root user: app            │
         └────────────────┬────────────────┘
                          │  JDBC (Internal Docker Network)
                          ▼
         ┌─────────────────────────────────┐
         │   PostgreSQL 16 (postgres)      │
         │   Port: 5432 (Not public)       │
         │   Volume: postgres_data         │
         └─────────────────────────────────┘
```

### Project Structure

```text
PROJECT_INTERN_API/
├── backend/
│   ├── src/main/java/com/intern/api/
│   │   ├── config/          # CORS Configuration
│   │   ├── controller/      # Root, Health, Info, User Controllers
│   │   ├── dto/             # UserRequest & UserResponse DTOs
│   │   ├── exception/       # GlobalExceptionHandler (@RestControllerAdvice)
│   │   ├── model/           # User JPA Entity
│   │   ├── repository/      # Spring Data JPA Repository
│   │   ├── service/         # UserService Business Logic
│   │   └── Application.java # Spring Boot + SpringBootServletInitializer
│   ├── src/main/resources/application.yml
│   ├── src/test/            # JUnit 5 + MockMvc Tests (H2 test profile)
│   ├── Dockerfile           # Multi-stage Docker build (non-root user)
│   ├── .dockerignore
│   └── pom.xml
├── frontend/
│   ├── index.html           # Black & White SaaS Dashboard (Light/Dark Mode)
│   ├── css/style.css
│   ├── js/app.js
│   └── assets/logo.png
├── nginx/
│   └── default.conf         # Reverse proxy + /ui/ static serving + 50x JSON
├── .github/workflows/
│   └── deploy.yml           # CI/CD: Test -> Docker Build -> SSH Deploy
├── docker-compose.yml       # PostgreSQL + Spring Boot + Nginx stack
├── .env.example
├── .gitignore
└── README.md
```

---

## 2. Prerequisites

- **Local Development:** Java 17+, Maven 3.9+, PostgreSQL 16, Node.js (for `npx serve`)
- **Production / Ubuntu Server:** Ubuntu 22.04/24.04 LTS, Docker Engine, Docker Compose v2, UFW Firewall, Git

---

## 3. Environment Configuration

Copy `.env.example` to `.env` (never commit `.env` to GitHub):

```bash
cp .env.example .env
```

| Variable | Description | Example |
|---|---|---|
| `SERVER_PORT` | Backend container/Spring Boot port | `8081` |
| `DB_NAME` | PostgreSQL database name | `user_management_db` |
| `DB_USERNAME` | PostgreSQL username | `appuser` |
| `DB_PASSWORD` | PostgreSQL password | `strong_password` |
| `APP_VERSION` | Application version shown in `/api/info` | `1.0.0` |
| `APP_ENV` | Active environment label | `production` |

---

## 4. API Endpoints

| Method | Endpoint | Description | Status Codes |
|---|---|---|---|
| `GET` | `/` | Application status (`{"status":"running","service":"user-api"}`) | `200` |
| `GET` | `/status` | Alias for application status | `200` |
| `GET` | `/health` | App & PostgreSQL DB health check (`SELECT 1`) | `200`, `503` |
| `GET` | `/api/info` | App name, version, environment, Java version, time | `200` |
| `GET` | `/api/users` | Retrieve all users | `200` |
| `POST` | `/api/users` | Create user (`name`, `email`, `age`) | `201`, `400`, `409` |
| `GET` | `/api/users/{id}` | Retrieve user by ID | `200`, `404` |
| `PUT` | `/api/users/{id}` | Update user (`name`, `email`, `age`) | `200`, `400`, `404`, `409` |
| `DELETE` | `/api/users/{id}` | Delete user by ID | `200`, `404` |

---

## 5. Local Development (Eclipse Tomcat + PostgreSQL + Frontend)

### Database Setup (PostgreSQL)
```sql
CREATE DATABASE user_management_db;

CREATE TABLE IF NOT EXISTS users (
    id         BIGSERIAL PRIMARY KEY,
    name       VARCHAR(100) NOT NULL,
    email      VARCHAR(150) NOT NULL UNIQUE,
    age        INT NOT NULL CHECK (age >= 1 AND age <= 150),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### Run Backend in Eclipse (Apache Tomcat v10.1 on port `8060`)
1. Import `backend/` as an **Existing Maven Project** in Eclipse.
2. Right-click `user-api` $\to$ **Maven $\to$ Update Project (`Alt + F5`)** *(never leave `target/` uncompiled)*.
3. Ensure Tomcat `Modules` has Path `/app` mapped to `user-api`.
4. Start Tomcat (`http://localhost:8060/app/api/users`, `http://localhost:8060/app/health`).

### Run Frontend
```powershell
cd frontend
npx serve -l 3000
```
Open `http://localhost:3000` (connects automatically to `http://localhost:8060/app`).

---

## 6. Ubuntu Server Setup & Security

```bash
# 1. Update system & install Docker + Docker Compose
sudo apt update && sudo apt upgrade -y
sudo apt install -y ca-certificates curl gnupg ufw
curl -fsSL https://get.docker.com | sudo sh

# 2. Create non-root deployment user
sudo adduser deploy
sudo usermod -aG docker deploy

# 3. Configure SSH & Firewall (UFW)
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP (Nginx)
sudo ufw allow 443/tcp   # HTTPS (if SSL enabled)
sudo ufw enable
sudo ufw status

# 4. Secure project directory & .env permissions
sudo mkdir -p /opt/user-management
sudo chown -R deploy:deploy /opt/user-management
chmod 600 /opt/user-management/.env
```
> Ports `8081` (Java) and `5432` (PostgreSQL) are NOT published in `docker-compose.yml` and blocked by UFW.

---

## 7. Docker & Docker Compose Deployment

### Build & Run Single Backend Image
```bash
docker build -t user-api:1.0.0 ./backend
docker run -d --name user-api --restart unless-stopped \
  -e SERVER_PORT=8081 \
  -e DB_URL=jdbc:postgresql://host.docker.internal:5432/user_management_db \
  -e DB_USERNAME=appuser \
  -e DB_PASSWORD=change_me_app \
  -e DDL_AUTO=update \
  -p 8081:8081 user-api:1.0.0
```

### Deploy Full Stack via Docker Compose
```bash
# Build and start all services (PostgreSQL + Spring Boot + Nginx)
docker compose up -d --build

# Check running containers & health status
docker compose ps

# View logs
docker compose logs -f
docker compose logs -f app

# Stop stack (preserves postgres_data volume)
docker compose down
```
Access via Nginx:
- **Frontend UI:** `http://<SERVER_IP>/ui/`
- **Health Check:** `http://<SERVER_IP>/health`
- **API:** `http://<SERVER_IP>/api/users`

---

## 8. Database Persistence Test, Backup & Restore

### Persistence Verification
```bash
# 1. Insert a user via API
curl -X POST http://localhost/api/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Persist Test","email":"persist@example.com","age":25}'

# 2. Recreate the PostgreSQL container
docker compose rm -sf postgres
docker compose up -d postgres

# 3. Verify record still exists via API
curl http://localhost/api/users
```

### Backup & Restore (PostgreSQL)
```bash
# Backup database to SQL file
docker exec app-postgres pg_dump -U "$DB_USERNAME" "$DB_NAME" > backup_$(date +%F).sql

# Restore database from SQL file
cat backup_YYYY-MM-DD.sql | docker exec -i app-postgres psql -U "$DB_USERNAME" -d "$DB_NAME"
```

---

## 9. CI/CD Pipeline (GitHub Actions)

Workflow file: `.github/workflows/deploy.yml`

Triggered automatically on every push to `main`:
1. **Checkout** repository (`actions/checkout@v4`).
2. **Set up Java 17** with Maven cache (`actions/setup-java@v4`).
3. **Build & Test** backend (`mvn -B clean verify` in `backend/`).
4. **Build Docker image** (`docker build -t user-api:${{ github.sha }} ./backend`).
5. **Deploy via SSH** (`appleboy/ssh-action`) using GitHub Secrets (`SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `DEPLOY_PATH`), pulling latest code, running `docker compose up -d --build`, restarting Nginx, and polling `http://localhost/health`.

---

## 10. Monitoring & Troubleshooting Guide

### Common Monitoring Commands
```bash
docker stats --no-stream          # Container CPU & memory usage
df -h                             # Disk usage
free -m                           # Host memory
ss -tulpn                         # Open listening ports
ps aux                            # Running processes
docker compose logs --tail=100    # Container logs
```

### Troubleshooting Scenarios

#### Scenario 1: Application is running but Nginx returns `502 Bad Gateway`
- **Investigation:** Check `docker compose ps`, `docker logs app-nginx`, and verify `proxy_pass http://app:8081;` in `nginx/default.conf`.
- **Root Cause:** Nginx cannot reach `app:8081` (e.g., Spring Boot still starting, crashed, listening on wrong `SERVER_PORT`, or containers are on different networks).
- **Resolution:** Ensure `SERVER_PORT=8081` matches `nginx/default.conf`, both services share `app-net`, and `app` passes its health check before Nginx starts (`depends_on: condition: service_healthy`).

#### Scenario 2: Java application cannot connect to PostgreSQL
- **Investigation:** Inspect `docker logs app-java` and `docker logs app-postgres`; check `.env` values.
- **Root Cause:** Incorrect `DB_URL`/`DB_USERNAME`/`DB_PASSWORD`, PostgreSQL container not yet ready, or wrong host name (`localhost` used instead of service name `postgres`).
- **Resolution:** Use `jdbc:postgresql://postgres:5432/${DB_NAME}` inside Docker Compose, verify `.env` credentials match `postgres` initialization, and rely on `depends_on: postgres: condition: service_healthy`.

#### Scenario 3: Linux server disk usage reaches 90% or higher
- **Investigation:** Run `df -h`, `du -sh /* 2>/dev/null`, and `docker system df`.
- **Root Cause:** Unused Docker images, stopped containers, build cache, or unrotated container/system logs filling `/var/lib/docker`.
- **Resolution:** Clean unused Docker artifacts (`docker system prune -af`), truncate oversized logs, and configure Docker JSON log rotation (`max-size`, `max-file`) in `/etc/docker/daemon.json`.

#### Scenario 4: Application container repeatedly crashes or restarts
- **Investigation:** Run `docker compose ps` (check `Restarting` status) and `docker logs --tail=100 app-java`.
- **Root Cause:** Missing environment variables, failed DB connection at startup, `ddl-auto: none` on an empty DB without `DDL_AUTO=update`, or out-of-memory (`OOMKilled`).
- **Resolution:** Verify `.env` is loaded, ensure `DDL_AUTO=update` in `docker-compose.yml` (or schema initialized), and inspect `docker inspect app-java` for `OOMKilled` / exit codes.

#### Scenario 5: Application is accessible locally but not accessible externally
- **Investigation:** Run `curl http://localhost/health` on the server, check `sudo ufw status` and cloud security group rules, and run `ss -tulpn`.
- **Root Cause:** UFW firewall or cloud provider security group is blocking port `80`/`443`, or Nginx is bound only to `127.0.0.1`.
- **Resolution:** Allow `80/tcp` (and `443/tcp`) in UFW (`sudo ufw allow 80/tcp`) and cloud firewall, and confirm `ports: - "80:80"` in `docker-compose.yml`.

#### Scenario 6: Application fails to start after a Linux server reboot
- **Investigation:** Check `sudo systemctl status docker`, `docker compose ps -a`, and `docker compose logs`.
- **Root Cause:** Docker service not enabled on boot, or missing `restart: unless-stopped` policies on containers.
- **Resolution:** Enable Docker on boot (`sudo systemctl enable docker`), ensure `restart: unless-stopped` is set on all services in `docker-compose.yml`, and run `docker compose up -d`.
