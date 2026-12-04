# Business Workflows

## 1. Account Onboarding & Authentication
1. Admin creates an employee account with a temporary password or activation token.
2. Employee logs in at `/login` and is redirected to `/change-password` when `mustChangePassword === true`.
3. Once updated, the employee gains access to employee modules.

## 2. Project & Task Execution
1. Admin creates projects and assigns employees (`project_members`).
2. Employees see only assigned projects and can create tasks only within assigned projects.
3. Task creation is always available throughout the day (independent of the 10:00 AM attendance cutoff).
4. Every task status transition (`TODO`, `IN_PROGRESS`, `PENDING_REVIEW`, `COMPLETED`, `ON_HOLD`, `REJECTED`) appends an entry to `task_status_history` and sets `completedAt` when marked `COMPLETED`.

## 3. Attendance & Scoped Late Punch-In
1. Punch-in uses server UTC time converted to the organization timezone (`Asia/Kolkata` by default).
2. Before or at `10:00`: punch-in is allowed if no attendance record exists for today.
3. After `10:00`: ordinary punch-in is blocked.
4. Employee submits a late punch-in request (`targetDate`, `requestedWindowStart`, `requestedWindowEnd`, `reason`).
5. Admin approves or rejects. Approval authorizes punch-in strictly for that employee, date, and approved window; once used, `consumed = true`.
6. Punch-out requires an open session and remains available after `10:00`.

## 4. Leave & Permission Approvals
- Leave balances are deducted transactionally **only** when Admin approves a leave request.
- Permission requests track exact date, start/end time, duration, and admin decision remarks.
