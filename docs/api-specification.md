# API Specification (`/api/v1`)

Base URL (development): `http://localhost:4000/api/v1`
Interactive Swagger UI: `http://localhost:4000/api/v1/docs`
OpenAPI JSON: `http://localhost:4000/api/v1/docs.json`

## Authentication & CSRF
- Authentication uses an `HttpOnly`, `SameSite=Lax` JWT cookie (`ems_session`).
- State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) on authenticated routes require `X-CSRF-Token` matching the `ems_csrf` cookie.
- Users with `mustChangePassword = true` are blocked with `403 PASSWORD_CHANGE_REQUIRED` on domain endpoints until `/auth/change-password` completes.

## Response Envelopes

### Success
```json
{
  "success": true,
  "message": "Success",
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 }
}
```

### Error
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": {}
  }
}
```

## Endpoint Inventory

### Health & Docs
- `GET /health` — Database readiness check (`SELECT 1`).
- `GET /docs` — Swagger UI.
- `GET /docs.json` — OpenAPI 3.0.3 JSON specification.

### Auth (`/auth`)
- `POST /auth/login` — Rate-limited login; sets `ems_session` and `ems_csrf` cookies.
- `POST /auth/activate` — Rate-limited account activation via 24h token.
- `POST /auth/logout` — Clears session cookies.
- `GET /auth/me` — Returns current authenticated user & employee profile.
- `POST /auth/change-password` — Updates password and clears `mustChangePassword`.
- `POST /auth/reset-password` (`ADMIN`) — Issues temporary password or 24h activation token.

### Departments (`/departments`)
- `GET /departments`, `GET /departments/:id`
- `POST /departments`, `PATCH /departments/:id`, `DELETE /departments/:id` (`ADMIN`)

### Employees (`/employees`)
- `GET /employees/me/profile`, `PATCH /employees/me/profile`
- `GET /employees`, `POST /employees`, `PATCH /employees/:id`, `PATCH /employees/:id/status` (`ADMIN`)
- `GET /employees/:id` (`ADMIN` or own `employeeId`)

### Projects & Members (`/projects`)
- `GET /projects`, `GET /projects/:id`, `GET /projects/:id/members` (Employee scoped to assigned projects)
- `POST /projects`, `PATCH /projects/:id`, `DELETE /projects/:id`, `POST /projects/:id/members`, `DELETE /projects/:id/members/:employeeId` (`ADMIN`)

### Tasks & Comments (`/tasks`)
- `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PATCH /tasks/:id`, `PATCH /tasks/:id/status`, `GET /tasks/:id/history`, `GET /tasks/:id/comments`, `POST /tasks/:id/comments`
  - Employees are scoped to assigned projects. Task entry is always enabled throughout the day regardless of attendance cutoff.

### Follow-ups (`/followups`)
- `GET /followups`, `GET /followups/:id`, `PATCH /followups/:id`
- `POST /followups` (`ADMIN`)

### Attendance & Late Punch Requests (`/attendance`)
- `GET /attendance/today`, `POST /attendance/punch-in`, `POST /attendance/punch-out`, `GET /attendance`
- `POST /attendance/late-requests`, `GET /attendance/late-requests`
- `PATCH /attendance/late-requests/:id/approve`, `PATCH /attendance/late-requests/:id/reject` (`ADMIN`)

### Leaves (`/leaves`)
- `GET /leaves/types`, `POST /leaves/types` (`ADMIN`)
- `GET /leaves/balances`
- `GET /leaves/requests`, `POST /leaves/requests`, `PATCH /leaves/requests/:id/cancel`
- `PATCH /leaves/requests/:id/approve`, `PATCH /leaves/requests/:id/reject` (`ADMIN`)

### Permissions (`/permissions`)
- `GET /permissions`, `POST /permissions`, `PATCH /permissions/:id/cancel`
- `PATCH /permissions/:id/approve`, `PATCH /permissions/:id/reject` (`ADMIN`)

### Reports (`/reports`)
- `GET /reports/admin-dashboard` (`ADMIN`)
- `GET /reports/employee-dashboard` (`EMPLOYEE`)
- `GET /reports/projects/:projectId` (`ADMIN`)
- `GET /reports/employees/:employeeId?period=daily|weekly|monthly|custom&from=YYYY-MM-DD&to=YYYY-MM-DD` (`ADMIN` or own `employeeId`)

### Notifications, Audit Logs & Settings
- `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`
- `GET /audit-logs` (`ADMIN`)
- `GET /settings`, `PATCH /settings` (`ADMIN`)
