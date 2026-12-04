# Employee, Project & Task Management System

Enterprise-grade Employee, Project & Task Management System built with physically separate **Frontend** (Next.js App Router, React, TypeScript, Tailwind CSS) and **Backend** (Node.js, Express.js, TypeScript, Prisma, PostgreSQL) applications.

## Repository Structure

```text
employee-project-task-management/
├── frontend/       # Next.js App Router, React, TypeScript, Tailwind CSS (Port 3000)
├── backend/        # Node.js, Express.js, TypeScript, Prisma REST API (Port 4000)
├── docs/           # Architecture, ERD, API spec, workflows & deployment docs
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js >= 20.x
- npm >= 10.x
- PostgreSQL >= 14.x

## Backend Setup (`http://localhost:4000`)

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL`, `JWT_SECRET`, and `CORS_ORIGIN` in `.env` with your environment values.
4. Generate Prisma client, run database migrations, and seed initial data:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run prisma:seed
   ```
5. Start the Express development server:
   ```bash
   npm run dev
   ```
   - API base URL: `http://localhost:4000/api/v1`
   - Health check: `http://localhost:4000/api/v1/health`
   - Swagger UI: `http://localhost:4000/api/v1/docs`

## Frontend Setup (`http://localhost:3000`)

1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure environment variables:
   ```bash
   cp .env.example .env.local
   ```
   Ensure `NEXT_PUBLIC_API_BASE_URL` points to the backend API (default: `http://localhost:4000/api/v1`).
4. Start the Next.js development server:
   ```bash
   npm run dev
   ```
   - App URL: `http://localhost:3000`

## Documentation

Detailed engineering documentation is located in [`docs/`](./docs/):
- [Requirements](./docs/requirements.md)
- [Architecture](./docs/architecture.md)
- [Database Design & ERD](./docs/database-design.md)
- [API Specification](./docs/api-specification.md)
- [Business Workflows](./docs/workflows.md)
- [Setup & Deployment](./docs/setup-and-deployment.md)
