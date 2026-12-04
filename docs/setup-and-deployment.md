# Setup and Deployment Guide

## Development Ports
- **Backend Express API**: `http://localhost:4000` (API prefix: `/api/v1`)
- **Frontend Next.js App**: `http://localhost:3000`

## Environment Variables

### Backend (`backend/.env` from `backend/.env.example`)
- `NODE_ENV`: `development` | `test` | `production`
- `PORT`: `4000`
- `DATABASE_URL`: PostgreSQL connection string (`postgresql://DB_USER:DB_PASSWORD@localhost:5432/task_management?schema=public`)
- `JWT_SECRET`: Secret key (minimum 32 characters)
- `JWT_EXPIRES_IN`: Session duration (e.g., `8h`)
- `COOKIE_NAME`: `ems_session`
- `CSRF_COOKIE_NAME`: `ems_csrf`
- `CORS_ORIGIN`: `http://localhost:3000`
- `ORG_TIMEZONE`: `Asia/Kolkata`
- `PUNCH_IN_CUTOFF_TIME`: `10:00`

### Frontend (`frontend/.env.local` from `frontend/.env.example`)
- `NEXT_PUBLIC_API_BASE_URL`: `http://localhost:4000/api/v1`

## Local Setup

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your PostgreSQL credentials and JWT_SECRET
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

## Verification & Production Commands
- Backend:
  - `npm run typecheck`
  - `npm run lint`
  - `npm test`
  - `npm run build` && `npm start`
- Frontend:
  - `npm run typecheck`
  - `npm run lint`
  - `npm run build` && `npm start`

## Report Formulas
- **Project Progress (%)**: `(completedTasks / totalTasks) * 100` (0 when `totalTasks === 0`)
- **Employee Task Completion Rate (%)**: `(completedTasks / totalTasks) * 100` (0 when `totalTasks === 0`)
- **Employee Working Hours**: `SUM(attendance.workMinutes) / 60`
