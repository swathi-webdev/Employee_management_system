import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { PrismaClient, Role, EmployeeStatus, ProjectStatus, TaskPriority, TaskStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const envCandidates = [
  path.resolve(__dirname, '../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend/.env')
];
const envPath = envCandidates.find((p) => fs.existsSync(p));
if (envPath) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

const prisma = new PrismaClient();

class SeedConfigError extends Error { }

async function main() {
  if (
    !process.env.DATABASE_URL ||
    process.env.DATABASE_URL.includes('DB_USER') ||
    process.env.DATABASE_URL.includes('DB_PASSWORD')
  ) {
    throw new SeedConfigError(
      'backend/.env DATABASE_URL still contains placeholder DB_USER:DB_PASSWORD. Replace DB_USER and DB_PASSWORD with your PostgreSQL 18 credentials (port 5434) before running the seed.'
    );
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@ems.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@12345';
  const employeeEmail = process.env.SEED_EMPLOYEE_EMAIL ?? 'employee@ems.local';
  const employeePassword = process.env.SEED_EMPLOYEE_PASSWORD ?? 'TempPass@123';
 

  //test admin
  //   Portal Role: Admin
  //  Login Email: ktg@admin.com
  //  Password: 3010@Swathi


  if (process.env.NODE_ENV === 'production' && (!process.env.SEED_ADMIN_PASSWORD || !process.env.SEED_EMPLOYEE_PASSWORD)) {
    throw new Error('SEED_ADMIN_PASSWORD and SEED_EMPLOYEE_PASSWORD must be provided in production');
  }

  // 1. Organization settings (default Asia/Kolkata, 10:00 AM cutoff)
  const existingSettings = await prisma.organizationSetting.findFirst();
  if (!existingSettings) {
    await prisma.organizationSetting.create({
      data: {
        organizationName: 'Enterprise Corp',
        timezone: process.env.ORG_TIMEZONE ?? 'Asia/Kolkata',
        punchInCutoffTime: process.env.PUNCH_IN_CUTOFF_TIME ?? '10:00',
        lateGraceMinutes: 0
      }
    });
  }

  // 2. Departments
  const engineeringDept = await prisma.department.upsert({
    where: { code: 'ENG' },
    update: {},
    create: {
      code: 'ENG',
      name: 'Engineering',
      description: 'Software Engineering & Platform Architecture'
    }
  });

  await prisma.department.upsert({
    where: { code: 'OPS' },
    update: {},
    create: {
      code: 'OPS',
      name: 'Operations',
      description: 'Business & People Operations'
    }
  });

  // 3. Admin account
  const adminPasswordHash = await bcrypt.hash(adminPassword, 12);
  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: adminPasswordHash,
      role: Role.ADMIN,
      isActive: true,
      mustChangePassword: false
    }
  });

  // 4. Leave types
  const leaveTypesData = [
    { code: 'CL', name: 'Casual Leave', defaultDaysPerYear: 12, isPaid: true },
    { code: 'SL', name: 'Sick Leave', defaultDaysPerYear: 10, isPaid: true },
    { code: 'EL', name: 'Earned Leave', defaultDaysPerYear: 15, isPaid: true },
    { code: 'LOP', name: 'Loss of Pay', defaultDaysPerYear: 30, isPaid: false },
    { code: 'OTH', name: 'Others', defaultDaysPerYear: 15, isPaid: false }
  ];

  const leaveTypes = [];
  for (const lt of leaveTypesData) {
    const record = await prisma.leaveType.upsert({
      where: { code: lt.code },
      update: {},
      create: lt
    });
    leaveTypes.push(record);
  }

  // 5. Sample Employee account (must change temporary password on first login)
  const empPasswordHash = await bcrypt.hash(employeePassword, 12);
  let empCredentialEncrypted: string | null = null;
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    const key = crypto.createHash('sha256').update(process.env.JWT_SECRET).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(employeePassword, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    empCredentialEncrypted = `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
  }
  const empUser = await prisma.user.upsert({
    where: { email: employeeEmail },
    update: empCredentialEncrypted ? { credentialEncrypted: empCredentialEncrypted } : {},
    create: {
      email: employeeEmail,
      passwordHash: empPasswordHash,
      credentialEncrypted: empCredentialEncrypted,
      role: Role.EMPLOYEE,
      isActive: true,
      mustChangePassword: false
    }
  });

  const sampleEmployee = await prisma.employee.upsert({
    where: { userId: empUser.id },
    update: {},
    create: {
      userId: empUser.id,
      departmentId: engineeringDept.id,
      employeeCode: 'EMP-0001',
      firstName: 'Aarav',
      lastName: 'Sharma',
      designation: 'Senior Software Engineer',
      phone: '+91-9876543210',
      joinDate: new Date('2025-01-15T00:00:00.000Z'),
      status: EmployeeStatus.ACTIVE
    }
  });

  // 6. Initialize current year leave balances for sample employee
  const currentYear = new Date().getUTCFullYear();
  for (const lt of leaveTypes) {
    await prisma.leaveBalance.upsert({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: sampleEmployee.id,
          leaveTypeId: lt.id,
          year: currentYear
        }
      },
      update: {},
      create: {
        employeeId: sampleEmployee.id,
        leaveTypeId: lt.id,
        year: currentYear,
        allocatedDays: lt.defaultDaysPerYear,
        usedDays: 0,
        pendingDays: 0
      }
    });
  }

  // 7. Sample Project & Task assignment
  const project = await prisma.project.upsert({
    where: { code: 'PRJ-EMS-01' },
    update: {},
    create: {
      code: 'PRJ-EMS-01',
      name: 'Enterprise Portal Rollout',
      description: 'Core internal workforce, task & attendance portal rollout.',
      status: ProjectStatus.ACTIVE,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      createdById: adminUser.id
    }
  });

  await prisma.projectMember.upsert({
    where: {
      projectId_employeeId: {
        projectId: project.id,
        employeeId: sampleEmployee.id
      }
    },
    update: {},
    create: {
      projectId: project.id,
      employeeId: sampleEmployee.id,
      projectRole: 'LEAD_ENGINEER',
      assignedById: adminUser.id
    }
  });

  const existingTask = await prisma.task.findFirst({
    where: { projectId: project.id, title: 'Configure API health & monitoring' }
  });
  if (!existingTask) {
    const task = await prisma.task.create({
      data: {
        projectId: project.id,
        title: 'Configure API health & monitoring',
        description: 'Set up health checks, structured logs, and readiness alerts.',
        creatorId: adminUser.id,
        assigneeId: sampleEmployee.id,
        priority: TaskPriority.HIGH,
        status: TaskStatus.IN_PROGRESS,
        startDate: new Date('2026-02-01T00:00:00.000Z'),
        dueDate: new Date('2026-12-20T00:00:00.000Z')
      }
    });

    await prisma.taskStatusHistory.create({
      data: {
        taskId: task.id,
        fromStatus: null,
        toStatus: TaskStatus.IN_PROGRESS,
        changedById: adminUser.id,
        remarks: 'Initial task seeded'
      }
    });
  }

  console.log('Seed completed successfully.');
  if (process.env.NODE_ENV !== 'production') {
    console.log(`Seeded ADMIN login:    ${adminEmail} / ${adminPassword}`);
    console.log(`Seeded EMPLOYEE login: ${employeeEmail} / ${employeePassword}`);
  }
}

main()
  .catch((err: unknown) => {
    if (err instanceof SeedConfigError) {
      console.error(`Seed configuration required: ${err.message}`);
      process.exit(1);
    }

    const prismaErr = err as { code?: string; message?: string };
    if (prismaErr?.code === 'P1001') {
      console.error(
        'Database server is unreachable. Verify PostgreSQL is running and check host/port in backend/.env (PostgreSQL 18 on this machine uses port 5434).'
      );
    } else if (prismaErr?.code === 'P1000') {
      console.error(
        'PostgreSQL authentication failed. Verify the username and password in backend/.env DATABASE_URL.'
      );
    } else if (prismaErr?.code === 'P1003') {
      console.error(
        'Target database does not exist. Create the "task_management" database in PostgreSQL, then run "npx prisma migrate deploy".'
      );
    } else if (prismaErr?.code === 'P2021') {
      console.error(
        'Database tables are missing. Run "npx prisma migrate deploy" inside backend/ before seeding.'
      );
    } else {
      console.error('Seed error:', err);
    }
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
