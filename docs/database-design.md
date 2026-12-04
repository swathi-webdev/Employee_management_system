# Database Design & Entity-Relationship Diagram

Database engine: **PostgreSQL** managed via **Prisma ORM** (`backend/prisma/schema.prisma`).
All primary keys are UUIDs (`@db.Uuid`). All timestamps are stored in UTC (`timestamptz`), and attendance cutoffs are evaluated in the configured organization timezone (default `Asia/Kolkata`).

## Mermaid ER Diagram

```mermaid
erDiagram
    departments ||--o{ employees : "contains"
    employees ||--o| users : "linked_account"
    employees ||--o{ departments : "manages"
    users ||--o{ projects : "creates"
    projects ||--o{ project_members : "has_members"
    employees ||--o{ project_members : "assigned_to"
    projects ||--o{ tasks : "owns"
    users ||--o{ tasks : "creates"
    employees ||--o{ tasks : "assigned_to"
    tasks ||--o{ task_comments : "has"
    tasks ||--o{ task_status_history : "tracks"
    projects ||--o{ followups : "linked_to"
    employees ||--o{ followups : "assigned_to"
    employees ||--o{ attendance : "records"
    employees ||--o{ attendance_permissions : "requests_late_punch"
    attendance_permissions ||--o| attendance : "authorizes"
    leave_types ||--o{ leave_balances : "defines"
    employees ||--o{ leave_balances : "holds"
    leave_types ||--o{ leave_requests : "categorizes"
    employees ||--o{ leave_requests : "submits"
    employees ||--o{ permission_requests : "submits"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "performs"
    users ||--o{ organization_settings : "updates"

    organization_settings {
        uuid id PK
        string organizationName
        string timezone
        string punchInCutoffTime
        int lateGraceMinutes
        uuid updatedByUserId FK
    }
    users {
        uuid id PK
        string email UK
        string passwordHash
        enum role
        boolean isActive
        boolean mustChangePassword
        string activationTokenHash
        datetime activationExpiresAt
        datetime lastLoginAt
    }
    departments {
        uuid id PK
        string name UK
        string code UK
        uuid managerId FK
        boolean isActive
    }
    employees {
        uuid id PK
        uuid userId FK,UK
        uuid departmentId FK
        string employeeCode UK
        string firstName
        string lastName
        enum status
        datetime deletedAt
    }
    projects {
        uuid id PK
        string code UK
        string name
        enum status
        date startDate
        date endDate
        datetime deletedAt
    }
    project_members {
        uuid id PK
        uuid projectId FK
        uuid employeeId FK
        string projectRole
    }
    tasks {
        uuid id PK
        uuid projectId FK
        uuid creatorId FK
        uuid assigneeId FK
        string title
        enum priority
        enum status
        date startDate
        date dueDate
        datetime completedAt
    }
    task_comments {
        uuid id PK
        uuid taskId FK
        uuid authorId FK
        string content
    }
    task_status_history {
        uuid id PK
        uuid taskId FK
        enum fromStatus
        enum toStatus
        uuid changedById FK
        datetime changedAt
    }
    followups {
        uuid id PK
        uuid projectId FK
        uuid assigneeId FK
        string title
        enum priority
        enum status
        date dueDate
    }
    attendance {
        uuid id PK
        uuid employeeId FK
        date attendanceDate
        datetime punchInAt
        datetime punchOutAt
        int workMinutes
        boolean isLate
        uuid latePermissionId FK,UK
        enum status
    }
    attendance_permissions {
        uuid id PK
        uuid employeeId FK
        date targetDate
        datetime requestedWindowStart
        datetime requestedWindowEnd
        enum status
        datetime approvedUntil
        boolean consumed
    }
    leave_types {
        uuid id PK
        string code UK
        string name UK
        decimal defaultDaysPerYear
    }
    leave_balances {
        uuid id PK
        uuid employeeId FK
        uuid leaveTypeId FK
        int year
        decimal allocatedDays
        decimal usedDays
    }
    leave_requests {
        uuid id PK
        uuid employeeId FK
        uuid leaveTypeId FK
        date startDate
        date endDate
        decimal totalDays
        enum status
    }
    permission_requests {
        uuid id PK
        uuid employeeId FK
        date requestDate
        string startTime
        string endTime
        int durationMinutes
        enum status
    }
    notifications {
        uuid id PK
        uuid userId FK
        string type
        string title
        boolean isRead
    }
    audit_logs {
        uuid id PK
        uuid actorUserId FK
        string action
        string entityType
        uuid entityId
        datetime createdAt
    }
```

## Database Integrity & Check Constraints
Applied in `backend/prisma/migrations/20261202000000_init/migration.sql`:
- `projects_date_range_check`: `endDate IS NULL OR endDate >= startDate`
- `tasks_date_range_check`: `dueDate >= startDate`
- `leave_requests_date_range_check`: `endDate >= startDate AND totalDays > 0`
- `leave_balances_non_negative_check`: `allocatedDays >= 0 AND usedDays >= 0 AND pendingDays >= 0`
- `attendance_punch_order_check`: `punchOutAt IS NULL OR punchOutAt > punchInAt`
- `attendance_permissions_window_check`: `requestedWindowEnd > requestedWindowStart`
- `permission_requests_duration_check`: `durationMinutes > 0`
