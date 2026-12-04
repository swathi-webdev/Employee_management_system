'use client';

import React, { useEffect, useRef, useState } from 'react';

function parseNumericDisplay(raw: number | string): {
  num: number;
  decimals: number;
  suffix: string;
} | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const str = String(raw);
    const dotIdx = str.indexOf('.');
    return { num: raw, decimals: dotIdx >= 0 ? str.length - dotIdx - 1 : 0, suffix: '' };
  }
  if (typeof raw === 'string') {
    const match = raw.trim().match(/^(-?\d+(?:\.\d+)?)(.*)$/);
    if (!match) return null;
    const numStr = match[1]!;
    const suffix = match[2] ?? '';
    const parsed = Number(numStr);
    if (!Number.isFinite(parsed)) return null;
    const dotIdx = numStr.indexOf('.');
    return {
      num: parsed,
      decimals: dotIdx >= 0 ? numStr.length - dotIdx - 1 : 0,
      suffix
    };
  }
  return null;
}

export function AnimatedNumber({ value }: { value: React.ReactNode }) {
  const parsed =
    typeof value === 'number' || typeof value === 'string'
      ? parseNumericDisplay(value)
      : null;

  const targetNum = parsed?.num ?? 0;
  const decimals = parsed?.decimals ?? 0;
  const suffix = parsed?.suffix ?? '';

  const [displayNum, setDisplayNum] = useState(targetNum);
  const prevTargetRef = useRef<number | null>(null);

  useEffect(() => {
    if (!parsed) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setDisplayNum(targetNum);
      prevTargetRef.current = targetNum;
      return;
    }

    const from = prevTargetRef.current ?? 0;
    const to = targetNum;
    prevTargetRef.current = targetNum;

    if (from === to) {
      setDisplayNum(to);
      return;
    }

    const duration = 620;
    const start = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * eased;
      setDisplayNum(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayNum(to);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetNum]);

  if (!parsed) {
    return <span className="animate-num-flip inline-block">{value}</span>;
  }

  const formatted =
    decimals > 0 ? displayNum.toFixed(decimals) : Math.round(displayNum).toLocaleString();

  return (
    <span key={String(value)} className="animate-num-flip inline-block tabular-nums">
      {formatted}
      {suffix}
    </span>
  );
}
