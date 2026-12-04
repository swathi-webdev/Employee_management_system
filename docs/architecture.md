# System Architecture

## 1. Repository Separation
The codebase uses two physically independent applications under one root:
- `frontend/`: Next.js App Router, React, TypeScript, Tailwind CSS (`http://localhost:3000`)
- `backend/`: Node.js, Express.js, TypeScript, Prisma ORM, PostgreSQL (`http://localhost:4000`)

There is no monorepo workspace coupling them; they maintain independent `package.json`, `node_modules`, TypeScript configurations, and environment files.

## 2. Backend Layered Architecture
```text
HTTP Request
  -> Helmet / CORS / Cookie Parser / Rate Limiter
  -> Auth & CSRF Middleware -> RBAC Guard -> Zod Request Validation
  -> Module Controller (HTTP serialization only)
  -> Module Service (Business rules, timezone checks, Prisma $transaction)
  -> Module Repository (Prisma queries & parameterized DB access)
  -> PostgreSQL
```

### Implemented Backend Modules (`backend/src/modules/`)
- `auth`
- `employees`
- `departments`
- `projects`
- `tasks`
- `followups`
- `attendance`
- `leaves`
- `permissions`
- `reports`
- `notifications`
- `audit-logs` (including organization settings)

Each module isolates `routes`, `controller`, `service`, `repository`, `validation`, and `types`.

## 3. Frontend Architecture
- **Route Groups**: `/login`, `/activate`, `/change-password`, `/admin/*` (dashboard, employees, departments, projects, tasks, followups, attendance, leaves, permissions, reports, notifications, settings), and `/employee/*` (dashboard, projects, tasks, attendance, followups, leaves, permissions, reports, notifications, profile).

- **Charts & Forms**: Recharts for dashboard/report visualizations, React Hook Form + Zod for client validation, and centralized `apiClient` in `frontend/src/services/apiClient.ts`.
