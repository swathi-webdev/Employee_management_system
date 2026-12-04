'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

type ConfirmTone = 'danger' | 'warning' | 'primary';

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const iconWrap =
    tone === 'danger'
      ? 'bg-[#FEE2E2] text-[#DC3545]'
      : tone === 'warning'
        ? 'bg-[#FEF3C7] text-[#B45309]'
        : 'bg-[#F4E5E9] text-[#641E32]';

  const Icon =
    tone === 'danger' ? AlertTriangle : tone === 'warning' ? Info : CheckCircle2;

  return (
    <Modal open={open} title={title} size="sm" onClose={onCancel}>
      <div className="space-y-5">
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrap}`}
          >
            <Icon className="h-5 w-5" />
          </div>
          <p className="pt-0.5 text-sm leading-relaxed text-[#30242A]">{message}</p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[#E8DDD6] pt-3.5 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={onCancel}
            className="w-full sm:w-auto"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === 'danger' ? 'danger' : tone === 'warning' ? 'warning' : 'primary'}
            loading={loading}
            onClick={() => void onConfirm()}
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
