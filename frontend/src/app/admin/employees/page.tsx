'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  ShieldPlus,
  Sparkles,
  UserCheck,
  UserX
} from 'lucide-react';
import { authService } from '@/services/authService';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useToast } from '@/hooks/useToast';
import { departmentService } from '@/services/departmentService';
import { employeeService } from '@/services/employeeService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { PaginationMeta } from '@/types/api';
import type { EmployeeStatus, SafeUser } from '@/types/auth';
import type { CreateEmployeeResponse, Department, EmployeeRecord } from '@/types/organization';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';

const strongPasswordClientSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Include at least one uppercase letter')
  .regex(/[a-z]/, 'Include at least one lowercase letter')
  .regex(/[0-9]/, 'Include at least one digit');

const createEmployeeSchema = z
  .object({
    email: z.string().trim().email('Valid email required'),
    employeeCode: z.string().trim().min(2, 'Employee code required'),
    firstName: z.string().trim().min(1, 'First name required'),
    lastName: z.string().trim().min(1, 'Last name required'),
    designation: z.string().trim().min(2, 'Designation required'),
    phone: z.string().trim().optional(),
    departmentId: z.string().optional(),
    joinDate: z.string().min(1, 'Join date required'),
    credentialMode: z.enum(['TEMPORARY_PASSWORD', 'CUSTOM_PASSWORD', 'ACTIVATION_LINK']),
    initialPassword: z.string().optional(),
    mustChangePassword: z.boolean().optional()
  })
  .superRefine((val, ctx) => {
    if (val.credentialMode === 'CUSTOM_PASSWORD') {
      const check = strongPasswordClientSchema.safeParse(val.initialPassword ?? '');
      if (!check.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['initialPassword'],
          message: check.error.issues[0]?.message ?? 'Valid initial password required'
        });
      }
    }
  });

const editEmployeeSchema = z
  .object({
    email: z.string().trim().email('Valid email required'),
    newPassword: z.string().trim().optional(),
    firstName: z.string().trim().min(1, 'First name required'),
    lastName: z.string().trim().min(1, 'Last name required'),
    designation: z.string().trim().min(2, 'Designation required'),
    phone: z.string().trim().optional(),
    departmentId: z.string().optional(),
    joinDate: z.string().min(1, 'Join date required')
  })
  .superRefine((val, ctx) => {
    if (val.newPassword && val.newPassword.length > 0) {
      const check = strongPasswordClientSchema.safeParse(val.newPassword);
      if (!check.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['newPassword'],
          message: check.error.issues[0]?.message ?? 'Invalid password'
        });
      }
    }
  });

const createAdminSchema = z.object({
  email: z.string().trim().email('Valid email required'),
  password: z.string().optional(),
  mustChangePassword: z.boolean().optional()
});

type CreateFormValues = z.infer<typeof createEmployeeSchema>;
type EditFormValues = z.infer<typeof editEmployeeSchema>;
type CreateAdminFormValues = z.infer<typeof createAdminSchema>;

function generateStrongPasswordClient(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)]!;
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

export default function AdminEmployeesPage() {
  const { showToast } = useToast();
  const initialEmpsRes = peekApiCache<EmployeeRecord[]>('/employees?page=1&limit=15');
  const initialDeptsRes = peekApiCache<Department[]>('/departments?limit=100');
  const initialAdminsRes = peekApiCache<SafeUser[]>('/auth/admin-users');
  const hasInitialCache = Boolean(initialEmpsRes && initialDeptsRes && initialAdminsRes);

  const [employees, setEmployees] = useState<EmployeeRecord[]>(initialEmpsRes?.data ?? []);
  const [adminUsers, setAdminUsers] = useState<SafeUser[]>(initialAdminsRes?.data ?? []);
  const [departments, setDepartments] = useState<Department[]>(initialDeptsRes?.data ?? []);
  const [meta, setMeta] = useState<PaginationMeta>(
    initialEmpsRes?.meta ?? {
      page: 1,
      limit: 15,
      total: 0,
      totalPages: 1
    }
  );
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus | ''>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!hasInitialCache);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createAdminOpen, setCreateAdminOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRecord | null>(null);
  const [showEditCurrentPwd, setShowEditCurrentPwd] = useState(true);
  const [copiedEditCreds, setCopiedEditCreds] = useState(false);
  const [resetTarget, setResetTarget] = useState<EmployeeRecord | null>(null);
  const [resetMode, setResetMode] = useState<
    'TEMPORARY_PASSWORD' | 'CUSTOM_PASSWORD' | 'ACTIVATION_LINK'
  >('TEMPORARY_PASSWORD');
  const [resetCustomPassword, setResetCustomPassword] = useState('');
  const [resetMustChange, setResetMustChange] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [statusTarget, setStatusTarget] = useState<EmployeeRecord | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [copiedBanner, setCopiedBanner] = useState(false);
  const [issuedBanner, setIssuedBanner] = useState<{
    roleLabel: 'Employee' | 'Admin';
    email: string;
    temporaryPassword?: string;
    activationToken?: string;
  } | null>(null);

  const createForm = useForm<CreateFormValues>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      credentialMode: 'TEMPORARY_PASSWORD',
      mustChangePassword: false,
      joinDate: new Date().toISOString().slice(0, 10)
    }
  });

  const editForm = useForm<EditFormValues>({
    resolver: zodResolver(editEmployeeSchema)
  });

  const createAdminForm = useForm<CreateAdminFormValues>({
    resolver: zodResolver(createAdminSchema),
    defaultValues: {
      mustChangePassword: false
    }
  });

  const selectedCredentialMode = createForm.watch('credentialMode');

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [empRes, deptRes, admins] = await Promise.all([
        employeeService.list({
          search: debouncedSearch || undefined,
          departmentId: departmentFilter || undefined,
          status: statusFilter,
          page,
          limit: 15
        }),
        departmentService.list({ limit: 100 }),
        authService.listAdminUsers()
      ]);
      setEmployees(empRes.data);
      if (empRes.meta) setMeta(empRes.meta);
      setDepartments(deptRes.data);
      setAdminUsers(admins);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load employees');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [debouncedSearch, departmentFilter, statusFilter, page]);

  useEffect(() => {
    void loadData(hasInitialCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  function suggestNextEmployeeCode() {
    const nextNum = meta.total + 1;
    const padded = String(nextNum).padStart(4, '0');
    createForm.setValue('employeeCode', `EMP-${padded}`);
  }

  function suggestWorkEmail() {
    const first = createForm
      .getValues('firstName')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const last = createForm
      .getValues('lastName')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (!first) return;
    const local = last ? `${first}.${last}` : first;
    createForm.setValue('email', `${local}@ems.local`);
  }

  async function onCreateSubmit(values: CreateFormValues) {
    setFormError(null);
    try {
      const res = await employeeService.create({
        email: values.email,
        employeeCode: values.employeeCode.toUpperCase(),
        firstName: values.firstName,
        lastName: values.lastName,
        designation: values.designation,
        phone: values.phone || null,
        departmentId: values.departmentId || null,
        joinDate: values.joinDate,
        credentialMode: values.credentialMode,
        initialPassword:
          values.credentialMode === 'CUSTOM_PASSWORD' ? values.initialPassword : undefined,
        mustChangePassword:
          values.credentialMode === 'CUSTOM_PASSWORD' ? Boolean(values.mustChangePassword) : false
      });
      const data: CreateEmployeeResponse = res.data;
      setIssuedBanner({
        roleLabel: 'Employee',
        email: data.employee.user.email,
        temporaryPassword: data.issuedCredentials.temporaryPassword,
        activationToken: data.issuedCredentials.activationToken
      });
      setCopiedBanner(false);
      setCreateOpen(false);
      createForm.reset({
        credentialMode: 'TEMPORARY_PASSWORD',
        mustChangePassword: false,
        joinDate: new Date().toISOString().slice(0, 10)
      });
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to create employee');
    }
  }

  async function onCreateAdminSubmit(values: CreateAdminFormValues) {
    setFormError(null);
    const trimmedPwd = values.password?.trim();
    if (trimmedPwd) {
      const pwdCheck = strongPasswordClientSchema.safeParse(trimmedPwd);
      if (!pwdCheck.success) {
        setFormError(pwdCheck.error.issues[0]?.message ?? 'Invalid password');
        return;
      }
    }

    try {
      const res = await authService.createAdminUser({
        email: values.email,
        password: trimmedPwd || undefined,
        mustChangePassword: trimmedPwd ? Boolean(values.mustChangePassword) : true
      });
      setIssuedBanner({
        roleLabel: 'Admin',
        email: res.user.email,
        temporaryPassword: res.temporaryPassword ?? trimmedPwd
      });
      setCopiedBanner(false);
      setCreateAdminOpen(false);
      createAdminForm.reset({ mustChangePassword: true });
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to create admin account');
    }
  }

  function openEdit(emp: EmployeeRecord) {
    setEditing(emp);
    setShowEditCurrentPwd(true);
    setCopiedEditCreds(false);
    setFormError(null);
    editForm.reset({
      email: emp.user.email,
      newPassword: '',
      firstName: emp.firstName,
      lastName: emp.lastName,
      designation: emp.designation,
      phone: emp.phone ?? '',
      departmentId: emp.departmentId ?? '',
      joinDate: emp.joinDate.slice(0, 10)
    });
  }

  async function onEditSubmit(values: EditFormValues) {
    if (!editing) return;
    setFormError(null);
    try {
      await employeeService.update(editing.id, {
        email: values.email,
        ...(values.newPassword?.trim() ? { newPassword: values.newPassword.trim() } : {}),
        firstName: values.firstName,
        lastName: values.lastName,
        designation: values.designation,
        phone: values.phone || null,
        departmentId: values.departmentId || null,
        joinDate: values.joinDate
      });
      setEditing(null);
      showToast({
        title: 'Employee Updated',
        message: `${values.firstName} ${values.lastName}`,
        tone: 'success'
      });
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to update employee');
    }
  }

  async function handleConfirmToggleStatus() {
    if (!statusTarget) return;
    setError(null);
    setStatusUpdating(true);
    const nextStatus = statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await employeeService.updateStatus(statusTarget.id, nextStatus);
      showToast({
        title: nextStatus === 'ACTIVE' ? 'Employee Activated' : 'Employee Deactivated',
        message: `${statusTarget.firstName} ${statusTarget.lastName}`,
        tone: nextStatus === 'ACTIVE' ? 'success' : 'warning'
      });
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update status');
    } finally {
      setStatusUpdating(false);
    }
  }

  function openResetModal(emp: EmployeeRecord) {
    setResetTarget(emp);
    setResetMode('TEMPORARY_PASSWORD');
    setResetCustomPassword('');
    setResetMustChange(false);
    setFormError(null);
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setFormError(null);

    if (resetMode === 'CUSTOM_PASSWORD') {
      const check = strongPasswordClientSchema.safeParse(resetCustomPassword);
      if (!check.success) {
        setFormError(check.error.issues[0]?.message ?? 'Invalid password');
        return;
      }
    }

    setResetSubmitting(true);
    try {
      const res = await employeeService.resetCredentials(resetTarget.userId, resetMode, {
        newPassword: resetMode === 'CUSTOM_PASSWORD' ? resetCustomPassword : undefined,
        mustChangePassword: resetMode === 'CUSTOM_PASSWORD' ? resetMustChange : false
      });
      setIssuedBanner({
        roleLabel: 'Employee',
        email: res.data.email,
        temporaryPassword: res.data.temporaryPassword,
        activationToken: res.data.activationToken
      });
      setCopiedBanner(false);
      setResetTarget(null);
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to reset credentials');
    } finally {
      setResetSubmitting(false);
    }
  }

  async function copyIssuedCredentials() {
    if (!issuedBanner) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const lines = [
      `Portal Role: ${issuedBanner.roleLabel}`,
      `Login Email: ${issuedBanner.email}`
    ];
    if (issuedBanner.temporaryPassword) {
      lines.push(`Password: ${issuedBanner.temporaryPassword}`);
      lines.push(`Login URL: ${origin}/login`);
    }
    if (issuedBanner.activationToken) {
      lines.push(`Activation URL: ${origin}/activate?token=${issuedBanner.activationToken}`);
    }
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopiedBanner(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30242A]">Accounts &amp; Employees</h1>
          <p className="text-sm text-[#82747A]">
            Create employee login credentials, provision admin accounts, and manage access status.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setFormError(null);
              setCreateAdminOpen(true);
            }}
          >
            <ShieldPlus className="h-4 w-4" />
            Create Admin
          </Button>
          <Button
            onClick={() => {
              setFormError(null);
              suggestNextEmployeeCode();
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </Button>
        </div>
      </div>

      <ErrorAlert message={error} />

      {issuedBanner && (
        <div className="rounded-xl border border-[#D9A6A9] bg-[#F4E5E9] p-4 text-sm text-[#491526]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold">
                {issuedBanner.roleLabel} Login Credentials for {issuedBanner.email}
              </p>
              <p className="mt-1">
                Login Email (Username):{' '}
                <code className="rounded bg-[#FFFDFC] px-2 py-0.5 font-mono font-semibold text-[#30242A]">
                  {issuedBanner.email}
                </code>
              </p>
              {issuedBanner.temporaryPassword && (
                <p className="mt-1">
                  Password:{' '}
                  <code className="rounded bg-[#FFFDFC] px-2 py-0.5 font-mono font-bold text-[#30242A]">
                    {issuedBanner.temporaryPassword}
                  </code>
                </p>
              )}
              {issuedBanner.activationToken && (
                <p className="mt-1 break-all">
                  Activation Link:{' '}
                  <code className="rounded bg-[#FFFDFC] px-2 py-0.5 font-mono text-xs text-[#30242A]">
                    /activate?token={issuedBanner.activationToken}
                  </code>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={copyIssuedCredentials}>
                {copiedBanner ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Credentials
                  </>
                )}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setIssuedBanner(null)}>
                Dismiss
              </Button>
            </div>
          </div>
        </div>
      )}

      {adminUsers.length > 0 && (
        <Card title={`Admin Accounts (${adminUsers.length})`}>
          <div className="flex flex-wrap gap-2">
            {adminUsers.map((admin) => (
              <div
                key={admin.id}
                className="flex items-center gap-2 rounded-lg border border-[#E8DDD6] bg-[#F8F3EF] px-3 py-1.5 text-xs"
              >
                <Badge tone="indigo">ADMIN</Badge>
                <span className="font-medium text-[#30242A]">{admin.email}</span>
                {admin.mustChangePassword && <Badge tone="amber">Pending Password</Badge>}
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div className="mb-4 grid gap-3 md:grid-cols-4">
          <SearchInput
            id="employee-search"
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search name, code, email, designation..."
            ariaLabel="Search employees"
            className="md:col-span-2"
          />
          <Select
            id="employee-department-filter"
            aria-label="Filter employees by department"
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </Select>
          <Select
            id="employee-status-filter"
            aria-label="Filter employees by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as EmployeeStatus | '');
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : employees.length === 0 ? (
          <EmptyState
            title="No employees match filters"
            description="Add an employee account or adjust your search criteria."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-[#E8DDD6] bg-[#F4E5E9] text-xs font-semibold uppercase text-[#641E32]">
                  <tr>
                    <th className="px-3 py-3">Employee</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-3 py-3">Designation</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD6]">
                  {employees.map((emp) => (
                    <tr key={emp.id} className="transition-colors hover:bg-[#FAF0F1]">
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#30242A]">
                          {emp.firstName} {emp.lastName}
                        </div>
                        <div className="text-xs text-[#82747A]">
                          {emp.employeeCode} &middot; {emp.user.email}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[#30242A]">
                        {emp.department ? (
                          <Badge tone="indigo">{emp.department.name}</Badge>
                        ) : (
                          <span className="text-xs text-[#82747A]">Unassigned</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-[#30242A]">{emp.designation}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={emp.status === 'ACTIVE' ? 'green' : 'red'}>
                            {emp.status}
                          </Badge>
                          {emp.user.mustChangePassword && (
                            <Badge tone="amber">Pending Password</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="warning"
                            onClick={() => openEdit(emp)}
                            aria-label={`Edit ${emp.firstName}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openResetModal(emp)}
                            title="Manage or reset login credentials"
                            aria-label={`Reset credentials for ${emp.firstName}`}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant={emp.status === 'ACTIVE' ? 'danger' : 'success'}
                            onClick={() => setStatusTarget(emp)}
                          >
                            {emp.status === 'ACTIVE' ? (
                              <>
                                <UserX className="h-3.5 w-3.5" /> Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" /> Activate
                              </>
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {/* Create Employee Modal */}
      <Modal
        open={createOpen}
        title="Provision Employee Account & Login Credentials"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={createForm.handleSubmit(onCreateSubmit)} className="space-y-3.5">
          <ErrorAlert message={formError} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="First Name"
              error={createForm.formState.errors.firstName?.message}
              {...createForm.register('firstName')}
            />
            <Input
              label="Last Name"
              error={createForm.formState.errors.lastName?.message}
              {...createForm.register('lastName')}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Input
                label="Employee Code"
                placeholder="EMP-0002"
                error={createForm.formState.errors.employeeCode?.message}
                {...createForm.register('employeeCode')}
              />
              <button
                type="button"
                onClick={suggestNextEmployeeCode}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#641E32] hover:underline"
              >
                <Sparkles className="h-3 w-3" /> Auto-generate code
              </button>
            </div>
            <div>
              <Input
                label="Work Email (Login Username)"
                type="email"
                placeholder="employee@ems.local"
                error={createForm.formState.errors.email?.message}
                {...createForm.register('email')}
              />
              <button
                type="button"
                onClick={suggestWorkEmail}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#641E32] hover:underline"
              >
                <Sparkles className="h-3 w-3" /> Suggest from name
              </button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Designation"
              error={createForm.formState.errors.designation?.message}
              {...createForm.register('designation')}
            />
            <Input
              label="Phone"
              error={createForm.formState.errors.phone?.message}
              {...createForm.register('phone')}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Department" {...createForm.register('departmentId')}>
              <option value="">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Input
              label="Join Date"
              type="date"
              error={createForm.formState.errors.joinDate?.message}
              {...createForm.register('joinDate')}
            />
          </div>
          <Select label="Login Credential Mode" {...createForm.register('credentialMode')}>
            <option value="TEMPORARY_PASSWORD">
              Auto-Generate Password
            </option>
            <option value="CUSTOM_PASSWORD">Set Custom Password</option>
            <option value="ACTIVATION_LINK">Secure Activation Link (24h)</option>
          </Select>

          {selectedCredentialMode === 'CUSTOM_PASSWORD' && (
            <div className="space-y-2 rounded-lg border border-[#E8DDD6] bg-[#F8F3EF] p-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label="Initial Password"
                    type="text"
                    placeholder="Min 8 chars, upper, lower & digit"
                    error={createForm.formState.errors.initialPassword?.message}
                    {...createForm.register('initialPassword')}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    createForm.setValue('initialPassword', generateStrongPasswordClient(12), {
                      shouldValidate: true
                    })
                  }
                >
                  Generate
                </Button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#82747A]">
                <input
                  type="checkbox"
                  className="rounded border-[#E8DDD6] accent-[#641E32]"
                  {...createForm.register('mustChangePassword')}
                />
                Require employee to change password on first sign-in
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createForm.formState.isSubmitting}>
              Create Employee Account
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Admin Account Modal */}
      <Modal
        open={createAdminOpen}
        title="Create Admin Account"
        onClose={() => setCreateAdminOpen(false)}
      >
        <form onSubmit={createAdminForm.handleSubmit(onCreateAdminSubmit)} className="space-y-3.5">
          <ErrorAlert message={formError} />
          <Input
            label="Admin Work Email (Login Username)"
            type="email"
            placeholder="newadmin@ems.local"
            error={createAdminForm.formState.errors.email?.message}
            {...createAdminForm.register('email')}
          />
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Password (leave blank to auto-generate)"
                type="text"
                placeholder="Optional custom password"
                error={createAdminForm.formState.errors.password?.message}
                {...createAdminForm.register('password')}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                createAdminForm.setValue('password', generateStrongPasswordClient(12))
              }
            >
              Generate
            </Button>
          </div>
          <label className="flex items-center gap-2 text-xs text-[#82747A]">
            <input
              type="checkbox"
              className="rounded border-[#E8DDD6] accent-[#641E32]"
              {...createAdminForm.register('mustChangePassword')}
            />
            Require password change on first sign-in (always enforced when auto-generated)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateAdminOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createAdminForm.formState.isSubmitting}>
              Create Admin
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Employee Credentials Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={`Reset Login Credentials${resetTarget ? ` — ${resetTarget.firstName} ${resetTarget.lastName}` : ''}`}
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={handleResetSubmit} className="space-y-3.5">
          <ErrorAlert message={formError} />
          <p className="text-xs text-[#82747A]">
            Login Email: <strong className="text-[#30242A]">{resetTarget?.user.email}</strong>
          </p>
          <Select
            label="Credential Mode"
            value={resetMode}
            onChange={(e) =>
              setResetMode(
                e.target.value as 'TEMPORARY_PASSWORD' | 'CUSTOM_PASSWORD' | 'ACTIVATION_LINK'
              )
            }
          >
            <option value="TEMPORARY_PASSWORD">Auto-Generate Temporary Password</option>
            <option value="CUSTOM_PASSWORD">Set Custom Password</option>
            <option value="ACTIVATION_LINK">Issue 24h Activation Link</option>
          </Select>

          {resetMode === 'CUSTOM_PASSWORD' && (
            <div className="space-y-2 rounded-lg border border-[#E8DDD6] bg-[#F8F3EF] p-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label="New Password"
                    type="text"
                    value={resetCustomPassword}
                    onChange={(e) => setResetCustomPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower & digit"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setResetCustomPassword(generateStrongPasswordClient(12))}
                >
                  Generate
                </Button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#82747A]">
                <input
                  type="checkbox"
                  className="rounded border-[#E8DDD6] accent-[#641E32]"
                  checked={resetMustChange}
                  onChange={(e) => setResetMustChange(e.target.checked)}
                />
                Require employee to change password on next sign-in
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={resetSubmitting}>
              Issue Credentials
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Employee Modal */}
      <Modal
        open={Boolean(editing)}
        title={`Edit Employee${editing ? ` — ${editing.employeeCode}` : ''}`}
        onClose={() => setEditing(null)}
      >
        <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-3.5">
          <ErrorAlert message={formError} />
          {editing && (
            <div className="space-y-2.5 rounded-xl border border-[#E8DDD6] bg-[#F4E5E9]/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#641E32]">
                  Current Login Credentials
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const pwdText = editing.user.currentPassword ?? '(not recorded yet)';
                    await navigator.clipboard.writeText(
                      `Username: ${editForm.getValues('email')}\nPassword: ${pwdText}`
                    );
                    setCopiedEditCreds(true);
                  }}
                >
                  {copiedEditCreds ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#15803D]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
              <Input
                label="Username (Login Email)"
                type="email"
                error={editForm.formState.errors.email?.message}
                {...editForm.register('email')}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#30242A]">
                  Current Password
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type={showEditCurrentPwd ? 'text' : 'password'}
                    readOnly
                    value={editing.user.currentPassword ?? 'Not recorded (set new password below)'}
                    className="w-full rounded-lg border border-[#E8DDD6] bg-[#FFFDFC] px-3 py-2 font-mono text-sm text-[#30242A] focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowEditCurrentPwd((prev) => !prev)}
                    aria-label={showEditCurrentPwd ? 'Hide password' : 'Show password'}
                  >
                    {showEditCurrentPwd ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              <div className="flex items-end gap-2 pt-1">
                <div className="flex-1">
                  <Input
                    label="Update Password (Optional)"
                    type="text"
                    placeholder="Leave blank to keep current password"
                    error={editForm.formState.errors.newPassword?.message}
                    {...editForm.register('newPassword')}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    editForm.setValue('newPassword', generateStrongPasswordClient(12), {
                      shouldValidate: true
                    })
                  }
                >
                  Generate
                </Button>
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="First Name"
              error={editForm.formState.errors.firstName?.message}
              {...editForm.register('firstName')}
            />
            <Input
              label="Last Name"
              error={editForm.formState.errors.lastName?.message}
              {...editForm.register('lastName')}
            />
          </div>
          <Input
            label="Designation"
            error={editForm.formState.errors.designation?.message}
            {...editForm.register('designation')}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Department" {...editForm.register('departmentId')}>
              <option value="">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Input
              label="Join Date"
              type="date"
              error={editForm.formState.errors.joinDate?.message}
              {...editForm.register('joinDate')}
            />
          </div>
          <Input
            label="Phone"
            error={editForm.formState.errors.phone?.message}
            {...editForm.register('phone')}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={editForm.formState.isSubmitting}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.status === 'ACTIVE' ? 'Deactivate Employee' : 'Activate Employee'}
        message={
          statusTarget?.status === 'ACTIVE'
            ? `Deactivate "${statusTarget.firstName} ${statusTarget.lastName}"? They will not be able to sign in until reactivated.`
            : `Activate "${statusTarget?.firstName ?? ''} ${statusTarget?.lastName ?? ''}" and restore workspace access?`
        }
        confirmLabel={statusTarget?.status === 'ACTIVE' ? 'Yes, Deactivate' : 'Yes, Activate'}
        tone={statusTarget?.status === 'ACTIVE' ? 'danger' : 'primary'}
        loading={statusUpdating}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
