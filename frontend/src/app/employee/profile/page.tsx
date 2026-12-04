'use client';

import React, { useEffect, useState } from 'react';
import { employeeService } from '@/services/employeeService';
import { ApiClientError, peekApiCache } from '@/services/apiClient';
import type { EmployeeRecord } from '@/types/organization';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

export default function EmployeeProfilePage() {
  const initialProfile = peekApiCache<EmployeeRecord>('/employees/me/profile')?.data ?? null;
  const [profile, setProfile] = useState<EmployeeRecord | null>(initialProfile);
  const [phone, setPhone] = useState(initialProfile?.phone ?? '');
  const [loading, setLoading] = useState(!initialProfile);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await employeeService.getMyProfile();
        setProfile(res.data);
        setPhone(res.data.phone ?? '');
      } catch (err) {
        if (!initialProfile) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load profile');
        }
      } finally {
        setLoading(false);
      }
    }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await employeeService.updateMyProfile({ phone: phone || null });
      setProfile(res.data);
      setSuccess('Contact phone updated');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#30242A]">My Profile</h1>
        <p className="text-sm text-[#82747A]">View your employment details and update contact info.</p>
      </div>

      <ErrorAlert message={error} />
      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success}
        </div>
      )}

      {profile && (
        <Card title={`${profile.firstName} ${profile.lastName}`} subtitle={profile.user.email}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-[#82747A]">Employee Code</p>
              <p className="font-mono text-sm font-semibold text-[#641E32]">
                {profile.employeeCode}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#82747A]">Status</p>
              <Badge tone={profile.status === 'ACTIVE' ? 'green' : 'red'}>{profile.status}</Badge>
            </div>
            <div>
              <p className="text-xs text-[#82747A]">Designation</p>
              <p className="text-sm font-medium text-[#30242A]">{profile.designation}</p>
            </div>
            <div>
              <p className="text-xs text-[#82747A]">Department</p>
              <p className="text-sm font-medium text-[#30242A]">
                {profile.department?.name ?? 'Unassigned'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#82747A]">Join Date</p>
              <p className="text-sm font-medium text-[#30242A]">
                {profile.joinDate.slice(0, 10)}
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="mt-6 max-w-sm space-y-3 border-t border-[#E8DDD6] pt-5">
            <Input
              label="Contact Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91-9876543210"
            />
            <Button type="submit" loading={saving}>
              Save Phone Number
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
