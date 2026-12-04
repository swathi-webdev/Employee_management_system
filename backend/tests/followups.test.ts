import { FollowupStatus, Role, TaskPriority } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/config/prisma.js';
import { followupsRepository } from '../src/modules/followups/followups.repository.js';
import { followupsService } from '../src/modules/followups/followups.service.js';

const empActor = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@ems.local',
  role: Role.EMPLOYEE,
  isActive: true,
  mustChangePassword: false,
  employeeId: '22222222-2222-4222-8222-222222222222'
};

describe('Follow-ups Workflow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents an employee from updating a follow-up assigned to someone else', async () => {
    vi.spyOn(followupsRepository, 'findById').mockResolvedValueOnce({
      id: 'f-1',
      assigneeId: 'other-emp-id',
      status: FollowupStatus.OPEN
    } as never);

    await expect(
      followupsService.update(empActor, 'f-1', { status: FollowupStatus.COMPLETED }, {})
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('allows assigned employee to update status and remarks and sets completedAt', async () => {
    vi.spyOn(followupsRepository, 'findById').mockResolvedValueOnce({
      id: 'f-1',
      assigneeId: empActor.employeeId,
      status: FollowupStatus.OPEN,
      remarks: null
    } as never);

    const updateSpy = vi.spyOn(followupsRepository, 'update').mockResolvedValueOnce({
      id: 'f-1',
      status: FollowupStatus.COMPLETED,
      remarks: 'Client confirmed',
      completedAt: new Date()
    } as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValueOnce({} as never);

    const res = await followupsService.update(
      empActor,
      'f-1',
      { status: FollowupStatus.COMPLETED, remarks: 'Client confirmed' },
      {}
    );

    expect(res.status).toBe(FollowupStatus.COMPLETED);
    expect(updateSpy).toHaveBeenCalledWith(
      'f-1',
      expect.objectContaining({
        status: FollowupStatus.COMPLETED,
        remarks: 'Client confirmed',
        completedAt: expect.any(Date)
      })
    );
  });

  it('prevents employee from altering priority or dueDate on follow-ups', async () => {
    vi.spyOn(followupsRepository, 'findById').mockResolvedValueOnce({
      id: 'f-1',
      assigneeId: empActor.employeeId,
      status: FollowupStatus.OPEN
    } as never);

    await expect(
      followupsService.update(empActor, 'f-1', { priority: TaskPriority.CRITICAL }, {})
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });
});
