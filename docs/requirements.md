# Functional & Non-Functional Requirements

## 1. Roles
- **ADMIN**: Full organizational visibility and management across employees, departments, projects, tasks, follow-ups, attendance, late punch approvals, leaves, permissions, reports, notifications, audit logs, and organization settings.
- **EMPLOYEE**: Scoped access to assigned projects, tasks within assigned projects, self attendance punch-in/punch-out, late punch-in requests, assigned follow-ups, leave/permission applications, own performance report, profile, and notifications.

## 2. Core Rules
1. **No Public Registration**: Only Admin can create employee accounts and issue a temporary password or activation token.
2. **First-Login Password Change**: Employees created with a temporary password must change it before accessing domain modules.
3. **Project & Task Scoping**: Employees can access only assigned projects and create tasks only inside assigned projects.
4. **Task Creation vs. Attendance Cutoff**: The 10:00 AM attendance punch-in cutoff does **not** disable task creation. Task entry remains available throughout the day.
5. **Attendance & Late Punch-In**:
   - Default cutoff: `10:00` in configured organization timezone (default `Asia/Kolkata`), evaluated using server UTC clock.
   - Ordinary punch-in is blocked after cutoff.
   - Admin approval of a late punch-in request grants authorization strictly for the requested employee, date, and approved time window.
   - Punch-out requires an open attendance session and remains available after 10:00 AM.
   - Duplicate punch-in and invalid/duplicate punch-out are prevented via database transactions and unique constraints.
6. **Leave & Permission Workflows**:
   - Leave balance changes occur transactionally **only** upon approval (never on submission or rejection).
   - Permission approvals are scoped to requested date and time range.
7. **Security**:
   - Passwords hashed with bcryptjs (cost >= 12); hashes and secrets never returned in API responses.
   - HTTP-only JWT session cookies, double-submit CSRF protection, explicit CORS, login rate limiting, Zod validation, and IDOR checks.
