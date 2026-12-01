# User Management System

A full-stack **User Management System** with separated **backend** (`Spring Boot`, `Java 17`, `PostgreSQL`) and **frontend** (`HTML5`, `CSS3`, `Vanilla JavaScript`) folders.

---

## Project Structure

```text
PROJECT_INTERN_API/
├── backend/
│   ├── src/
│   │   ├── main/
│   │   │   ├── java/com/intern/api/
│   │   │   │   ├── controller/       # REST Controllers (Root, Health, Info, User)
│   │   │   │   ├── dto/              # Request & Response DTOs with Bean Validation
│   │   │   │   ├── model/            # JPA User Entity
│   │   │   │   ├── repository/       # Spring Data JPA Repository
│   │   │   │   ├── service/          # Business Logic Layer
│   │   │   │   ├── exception/        # Centralized @RestControllerAdvice Error Handler
│   │   │   │   ├── config/           # CORS Configuration
│   │   │   │   └── Application.java  # Spring Boot Entry Point
│   │   │   └── resources/
│   │   │       └── application.yml   # PostgreSQL & Env Var Config
│   │   └── test/                     # JUnit 5 + MockMvc Tests (H2 test profile)
│   ├── .mvn/
│   ├── mvnw.cmd
│   └── pom.xml
│
├── frontend/
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       └── app.js
│
├── .env.example
├── .gitignore
└── README.md
```

---

## Running Backend & Frontend Separately

### 1. Start Backend (`backend/` on port `8081`)
```powershell
cd backend
$env:DB_URL="jdbc:postgresql://localhost:5432/user_management_db"
$env:DB_USERNAME="postgres"
$env:DB_PASSWORD="your_postgres_password"
mvn spring-boot:run
```

### 2. Start Frontend (`frontend/` on port `3000` or Live Server)
Using Python:
```powershell
cd frontend
python -m http.server 3000
```
Or open `frontend/index.html` with **VS Code Live Server**.
Then visit: `http://localhost:3000` (it automatically connects to backend at `http://localhost:8081`).

---

## PostgreSQL Setup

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

---

## REST API Endpoints

| Method | Endpoint | Description | Status Codes |
|---|---|---|---|
| `GET` | `/` | Application running status | `200` |
| `GET` | `/health` | App & PostgreSQL DB health check (`SELECT 1`) | `200`, `503` |
| `GET` | `/api/info` | App name, version, environment, Java version | `200` |
| `GET` | `/api/users` | Retrieve all registered users | `200` |
| `POST` | `/api/users` | Create user (`name`, `email`, `age`) | `201`, `400`, `409` |
| `GET` | `/api/users/{id}` | Retrieve user by ID | `200`, `404` |
| `PUT` | `/api/users/{id}` | Update user (`name`, `email`, `age`) | `200`, `400`, `404`, `409` |
| `DELETE` | `/api/users/{id}` | Delete user by ID | `200`, `404` |
