'use client';

import React, { useEffect, useRef } from 'react';

interface FloatingBubbleSpec {
  id: string;
  size: number;
  positionClass: string;
  layer: 'far' | 'mid' | 'near';
  tone: 'ivory' | 'rose' | 'burgundy';
  drift: 'a' | 'b';
  duration: string;
  delay: string;
  hideOnMobile?: boolean;
}

interface RisingBubbleSpec {
  id: string;
  size: number;
  left: string;
  bottom: string;
  sway: string;
  duration: string;
  delay: string;
  tone: 'ivory' | 'rose' | 'burgundy';
  hideOnMobile?: boolean;
}

const FLOATING_BUBBLES: FloatingBubbleSpec[] = [
  // Far depth layer (soft ambient glass bubbles)
  {
    id: 'far-tl',
    size: 54,
    positionClass: 'top-[12%] left-[5%]',
    layer: 'far',
    tone: 'rose',
    drift: 'a',
    duration: '15s',
    delay: '0s',
  },
  {
    id: 'far-tr',
    size: 48,
    positionClass: 'top-[16%] right-[7%]',
    layer: 'far',
    tone: 'ivory',
    drift: 'b',
    duration: '17s',
    delay: '1.8s',
  },
  {
    id: 'far-br',
    size: 58,
    positionClass: 'bottom-[7%] right-[9%]',
    layer: 'far',
    tone: 'burgundy',
    drift: 'a',
    duration: '18s',
    delay: '0.9s',
    hideOnMobile: true,
  },
  {
    id: 'far-bl',
    size: 44,
    positionClass: 'bottom-[9%] left-[7%]',
    layer: 'far',
    tone: 'ivory',
    drift: 'b',
    duration: '16s',
    delay: '2.4s',
  },

  // Mid depth layer (delicate small glassmorphic bubbles)
  {
    id: 'mid-1',
    size: 30,
    positionClass: 'top-[28%] left-[14%]',
    layer: 'mid',
    tone: 'ivory',
    drift: 'b',
    duration: '11.5s',
    delay: '0.4s',
  },
  {
    id: 'mid-2',
    size: 26,
    positionClass: 'top-[22%] right-[19%]',
    layer: 'mid',
    tone: 'burgundy',
    drift: 'a',
    duration: '12.5s',
    delay: '1.5s',
  },
  {
    id: 'mid-3',
    size: 34,
    positionClass: 'bottom-[20%] left-[18%]',
    layer: 'mid',
    tone: 'rose',
    drift: 'a',
    duration: '13s',
    delay: '2.1s',
    hideOnMobile: true,
  },
  {
    id: 'mid-4',
    size: 28,
    positionClass: 'bottom-[19%] right-[19%]',
    layer: 'mid',
    tone: 'ivory',
    drift: 'b',
    duration: '10.8s',
    delay: '0.8s',
  },
  {
    id: 'mid-5',
    size: 24,
    positionClass: 'top-[54%] left-[7%]',
    layer: 'mid',
    tone: 'burgundy',
    drift: 'a',
    duration: '12s',
    delay: '2.9s',
    hideOnMobile: true,
  },
  {
    id: 'mid-6',
    size: 26,
    positionClass: 'top-[50%] right-[8%]',
    layer: 'mid',
    tone: 'rose',
    drift: 'b',
    duration: '11.2s',
    delay: '1.2s',
  },

  // Near depth layer (crisp floating pearl & rose accents)
  {
    id: 'near-1',
    size: 16,
    positionClass: 'top-[20%] left-[33%]',
    layer: 'near',
    tone: 'rose',
    drift: 'a',
    duration: '9.2s',
    delay: '0.3s',
    hideOnMobile: true,
  },
  {
    id: 'near-2',
    size: 14,
    positionClass: 'top-[34%] right-[28%]',
    layer: 'near',
    tone: 'ivory',
    drift: 'b',
    duration: '8.8s',
    delay: '1.7s',
  },
  {
    id: 'near-3',
    size: 18,
    positionClass: 'bottom-[28%] right-[13%]',
    layer: 'near',
    tone: 'burgundy',
    drift: 'a',
    duration: '9.8s',
    delay: '0.9s',
  },
  {
    id: 'near-4',
    size: 15,
    positionClass: 'bottom-[13%] left-[34%]',
    layer: 'near',
    tone: 'ivory',
    drift: 'b',
    duration: '10.4s',
    delay: '2.2s',
    hideOnMobile: true,
  },
  {
    id: 'near-5',
    size: 12,
    positionClass: 'top-[64%] right-[31%]',
    layer: 'near',
    tone: 'rose',
    drift: 'a',
    duration: '8.5s',
    delay: '1.1s',
    hideOnMobile: true,
  },
];

const RISING_BUBBLES: RisingBubbleSpec[] = [
  { id: 'rise-1', size: 10, left: '12%', bottom: '4%', sway: '16px', duration: '11s', delay: '0s', tone: 'ivory' },
  { id: 'rise-2', size: 14, left: '24%', bottom: '2%', sway: '-12px', duration: '13.5s', delay: '2.2s', tone: 'rose', hideOnMobile: true },
  { id: 'rise-3', size: 8, left: '38%', bottom: '6%', sway: '10px', duration: '10.2s', delay: '4.1s', tone: 'burgundy' },
  { id: 'rise-4', size: 12, left: '62%', bottom: '3%', sway: '-14px', duration: '12.4s', delay: '1.4s', tone: 'ivory', hideOnMobile: true },
  { id: 'rise-5', size: 9, left: '76%', bottom: '5%', sway: '13px', duration: '11.6s', delay: '3.6s', tone: 'rose' },
  { id: 'rise-6', size: 14, left: '88%', bottom: '2%', sway: '-16px', duration: '14s', delay: '0.7s', tone: 'ivory' },
];

const TONE_STYLES: Record<
  FloatingBubbleSpec['tone'],
  {
    background: string;
    border: string;
    shadow: string;
  }
> = {
  ivory: {
    background:
      'radial-gradient(circle at 28% 26%, rgba(255, 255, 255, 0.72) 0%, rgba(255, 253, 252, 0.34) 38%, rgba(244, 229, 233, 0.16) 74%, rgba(217, 166, 169, 0.14) 100%)',
    border: '1px solid rgba(255, 255, 255, 0.56)',
    shadow: 'inset -4px -6px 14px rgba(143, 52, 75, 0.05), 0 6px 18px rgba(100, 30, 50, 0.04)',
  },
  rose: {
    background:
      'radial-gradient(circle at 30% 24%, rgba(255, 255, 255, 0.64) 0%, rgba(244, 229, 233, 0.3) 42%, rgba(217, 166, 169, 0.2) 76%, rgba(143, 52, 75, 0.1) 100%)',
    border: '1px solid rgba(217, 166, 169, 0.42)',
    shadow: 'inset -4px -6px 12px rgba(100, 30, 50, 0.06), 0 8px 20px rgba(143, 52, 75, 0.05)',
  },
  burgundy: {
    background:
      'radial-gradient(circle at 28% 25%, rgba(255, 253, 252, 0.58) 0%, rgba(217, 166, 169, 0.24) 44%, rgba(143, 52, 75, 0.13) 78%, rgba(100, 30, 50, 0.09) 100%)',
    border: '1px solid rgba(143, 52, 75, 0.2)',
    shadow: 'inset -4px -6px 12px rgba(100, 30, 50, 0.07), 0 6px 18px rgba(100, 30, 50, 0.06)',
  },
};

const LAYER_PARALLAX: Record<FloatingBubbleSpec['layer'], number> = {
  far: 0.35,
  mid: 0.75,
  near: 1.2,
};

function GlassBubble({ spec, subtle }: { spec: FloatingBubbleSpec; subtle?: boolean }) {
  const toneStyle = TONE_STYLES[spec.tone];
  const opacity = subtle
    ? spec.layer === 'far'
      ? 0.28
      : 0.38
    : spec.layer === 'far'
      ? 0.46
      : spec.layer === 'mid'
        ? 0.58
        : 0.64;

  return (
    <div
      className={`absolute ${spec.positionClass} ${spec.hideOnMobile ? 'hidden md:block' : ''}`}
      style={{
        width: spec.size,
        height: spec.size,
        opacity,
      }}
    >
      <div
        className={`relative h-full w-full rounded-full ${
          spec.drift === 'a' ? 'animate-bubble-drift-a' : 'animate-bubble-drift-b'
        }`}
        style={{
          animationDuration: spec.duration,
          animationDelay: spec.delay,
          background: toneStyle.background,
          border: toneStyle.border,
          boxShadow: toneStyle.shadow,
        }}
      >
        {/* Top-left specular light highlight */}
        <span
          className="animate-bubble-breathe pointer-events-none absolute top-[14%] left-[18%] rounded-full"
          style={{
            width: '32%',
            height: '20%',
            transform: 'rotate(-28deg)',
            background:
              'radial-gradient(ellipse at center, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0) 75%)',
            animationDelay: spec.delay,
          }}
        />
        {/* Secondary bottom-right rim reflection */}
        {spec.size >= 28 && (
          <span
            className="pointer-events-none absolute right-[16%] bottom-[14%] rounded-full"
            style={{
              width: '22%',
              height: '12%',
              transform: 'rotate(-24deg)',
              background:
                'radial-gradient(ellipse at center, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0) 75%)',
            }}
          />
        )}
      </div>
    </div>
  );
}

function FloatingBubblesComponent({ subtle = false }: { subtle?: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    if (prefersReduced || !finePointer) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;

    const applyParallax = () => {
      rafId = 0;
      if (containerRef.current) {
        containerRef.current.style.setProperty('--bx', `${targetX.toFixed(1)}px`);
        containerRef.current.style.setProperty('--by', `${targetY.toFixed(1)}px`);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      targetX = nx * 24;
      targetY = ny * 20;
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyParallax);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const visibleBubbles = subtle
    ? FLOATING_BUBBLES.filter((b) => b.layer !== 'near')
    : FLOATING_BUBBLES;

  const layers: Array<FloatingBubbleSpec['layer']> = ['far', 'mid', 'near'];

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
      style={{ contain: 'layout style paint', transform: 'translateZ(0)' }}
    >
      {layers.map((layer) => {
        const layerBubbles = visibleBubbles.filter((b) => b.layer === layer);
        if (layerBubbles.length === 0) return null;
        const factor = LAYER_PARALLAX[layer];
        return (
          <div
            key={layer}
            className="absolute inset-0 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(calc(var(--bx, 0px) * ${factor}), calc(var(--by, 0px) * ${factor}), 0)`,
            }}
          >
            {layerBubbles.map((spec) => (
              <GlassBubble key={spec.id} spec={spec} subtle={subtle} />
            ))}
          </div>
        );
      })}

      {/* Rising stream micro-bubbles */}
      {!subtle && (
        <div className="pointer-events-none absolute inset-0 opacity-65">
          {RISING_BUBBLES.map((rb) => {
            const tone = TONE_STYLES[rb.tone];
            return (
              <span
                key={rb.id}
                className={`animate-bubble-rise absolute rounded-full ${
                  rb.hideOnMobile ? 'hidden sm:block' : ''
                }`}
                style={
                  {
                    width: rb.size,
                    height: rb.size,
                    left: rb.left,
                    bottom: rb.bottom,
                    background: tone.background,
                    border: tone.border,
                    boxShadow: tone.shadow,
                    animationDuration: rb.duration,
                    animationDelay: rb.delay,
                    '--bubble-sway': rb.sway,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export const FloatingBubbles = React.memo(FloatingBubblesComponent);
