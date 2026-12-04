'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BarChart3, Clock, FolderKanban, ShieldCheck, UserCheck } from 'lucide-react';

const HIGHLIGHTS = [
  { icon: FolderKanban, label: 'Projects & Tasks' },
  { icon: Clock, label: 'Attendance & Leaves' },
  { icon: BarChart3, label: 'Live Reporting' },
];

export function WelcomePortalCard() {
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);

  useEffect(() => {
    router.prefetch('/admin/login');
    router.prefetch('/employee/login');
  }, [router]);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    cardRef.current.style.setProperty('--spot-x', `${x.toFixed(1)}%`);
    cardRef.current.style.setProperty('--spot-y', `${y.toFixed(1)}%`);
    cardRef.current.style.setProperty('--spot-opacity', '1');
  }

  function handlePointerLeave() {
    if (cardRef.current) {
      cardRef.current.style.setProperty('--spot-opacity', '0');
    }
  }

  return (
    <>
      {navigatingTo && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-[#F4E5E9]"
        >
          <div className="animate-nav-progress h-full w-1/2 rounded-full bg-[#641E32]" />
        </div>
      )}

      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="animate-modal-in relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-[#E8DDD6]/90 bg-[#FFFDFC]/90 p-7 shadow-[0_18px_48px_rgba(48,36,42,0.12)] backdrop-blur-md transition-shadow duration-300 hover:shadow-[0_22px_56px_rgba(100,30,50,0.14)] sm:p-9"
      >
        {/* Interactive cursor spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: 'var(--spot-opacity, 0)',
            background:
              'radial-gradient(320px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(143, 52, 75, 0.09), transparent 72%)',
          }}
        />

        {/* Subtle top highlight edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#D9A6A9]/70 to-transparent"
        />

        <div className="stagger-children relative z-10">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#EAD3D9] bg-[#F4E5E9]/90 px-3.5 py-1 text-xs font-semibold text-[#641E32]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#8F344B] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#641E32]" />
            </span>
            Enterprise Workforce &amp; Project Portal
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-[#30242A] sm:text-[28px] sm:leading-snug">
            Employee, Project &amp; Task Management System
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-[#82747A]">
            Unified portal for project execution, attendance tracking, leave and permission
            workflows, follow-ups, and real-time operational reporting.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8DDD6] bg-[#FAF6F3]/90 px-2.5 py-1 text-xs font-medium text-[#6C5B62]"
                >
                  <Icon className="h-3.5 w-3.5 text-[#8F344B]" />
                  {item.label}
                </span>
              );
            })}
          </div>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/admin/login"
              prefetch={true}
              onMouseEnter={() => router.prefetch('/admin/login')}
              onFocus={() => router.prefetch('/admin/login')}
              onPointerDown={(e) => {
                if (e.button === 0) setNavigatingTo('/admin/login');
              }}
              className="group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl bg-[#641E32] px-5 py-2.5 text-sm font-medium text-white shadow-[0_4px_14px_rgba(73,21,38,0.24)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#491526] hover:shadow-[0_6px_18px_rgba(73,21,38,0.3)] active:scale-[0.98]"
            >
              <ShieldCheck className="h-4 w-4 text-[#F4E5E9]" />
              <span>{navigatingTo === '/admin/login' ? 'Opening Admin...' : 'Admin Login'}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>

            <Link
              href="/employee/login"
              prefetch={true}
              onMouseEnter={() => router.prefetch('/employee/login')}
              onFocus={() => router.prefetch('/employee/login')}
              onPointerDown={(e) => {
                if (e.button === 0) setNavigatingTo('/employee/login');
              }}
              className="group inline-flex items-center justify-center gap-2 rounded-xl border border-[#EAD3D9] bg-[#F4E5E9]/90 px-5 py-2.5 text-sm font-medium text-[#641E32] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#D9A6A9] hover:bg-[#EAD3D9] active:scale-[0.98]"
            >
              <UserCheck className="h-4 w-4 text-[#8F344B]" />
              <span>
                {navigatingTo === '/employee/login' ? 'Opening Employee...' : 'Employee Login'}
              </span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
