'use client';

import React from 'react';

interface AnimatedBackgroundProps {
  variant?: 'workspace' | 'auth';
  showBottomWaves?: boolean;
}

interface FloatingParticle {
  className: string;
  direction: 'up' | 'down';
  duration: string;
  delay: string;
  tone: 'rose' | 'blush' | 'burgundy';
}

const FLOATING_PARTICLES: FloatingParticle[] = [
  { className: 'top-[12%] left-[10%] h-2.5 w-2.5', direction: 'up', duration: '9s', delay: '0s', tone: 'rose' },
  { className: 'top-[22%] left-[27%] h-1.5 w-1.5', direction: 'down', duration: '11s', delay: '1.2s', tone: 'blush' },
  { className: 'top-[16%] right-[20%] h-2 w-2', direction: 'up', duration: '10.5s', delay: '0.6s', tone: 'rose' },
  { className: 'top-[32%] right-[11%] h-3 w-3', direction: 'down', duration: '12.5s', delay: '2.1s', tone: 'blush' },
  { className: 'top-[48%] left-[16%] h-2 w-2', direction: 'up', duration: '9.5s', delay: '1.7s', tone: 'burgundy' },
  { className: 'top-[58%] right-[24%] h-1.5 w-1.5', direction: 'down', duration: '8.8s', delay: '0.4s', tone: 'rose' },
  { className: 'top-[68%] left-[38%] h-2.5 w-2.5', direction: 'up', duration: '11.4s', delay: '2.8s', tone: 'blush' },
  { className: 'top-[40%] left-[48%] h-1.5 w-1.5 hidden md:block', direction: 'down', duration: '10.2s', delay: '3.2s', tone: 'rose' },
  { className: 'bottom-[24%] left-[21%] h-2 w-2', direction: 'up', duration: '12s', delay: '1.5s', tone: 'rose' },
  { className: 'bottom-[20%] right-[32%] h-2.5 w-2.5 hidden sm:block', direction: 'down', duration: '9.8s', delay: '2.5s', tone: 'blush' },
  { className: 'top-[26%] right-[41%] h-2 w-2 hidden lg:block', direction: 'up', duration: '13s', delay: '0.9s', tone: 'burgundy' },
];

const PARTICLE_TONES: Record<FloatingParticle['tone'], string> = {
  rose: 'bg-[#D9A6A9]/65',
  blush: 'bg-[#F4E5E9]/90 ring-1 ring-[#D9A6A9]/35',
  burgundy: 'bg-[#8F344B]/30',
};

function AnimatedBackgroundComponent({
  variant = 'workspace',
  showBottomWaves,
}: AnimatedBackgroundProps) {
  const isAuth = variant === 'auth';
  const shouldShowBottomWaves = showBottomWaves ?? !isAuth;

  return (
    <div
      aria-hidden="true"
      data-animated-bg={variant}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      style={{ contain: 'layout style paint', transform: 'translateZ(0)' }}
    >
      {/* Warm cream / ivory base */}
      <div
        className="absolute inset-0"
        style={{
          background: isAuth
            ? 'linear-gradient(155deg, #FBF6F2 0%, #F8F3EF 48%, #F4E7EB 100%)'
            : 'linear-gradient(160deg, #FAF6F3 0%, #F8F3EF 56%, #F5E9EC 100%)',
        }}
      />

      {/* Auth liquid wave subtle layer */}
      {isAuth && (
        <div
          className="animate-liquid-zoom absolute -inset-[6%] opacity-30"
          style={{
            backgroundImage: "url('/images/burgundy-liquid-bg.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'saturate(0.85) contrast(0.95)',
          }}
        />
      )}

      {/* Drifting soft blush & rose radial ambient glows */}
      <div
        className="animate-glow-wander-a absolute -top-28 -left-24 h-[440px] w-[440px] rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(217,166,169,0.42) 0%, rgba(244,229,233,0.22) 52%, transparent 74%)',
        }}
      />
      <div
        className="animate-glow-wander-b absolute top-[18%] -right-28 h-[460px] w-[460px] rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(143,52,75,0.16) 0%, rgba(217,166,169,0.24) 48%, transparent 74%)',
        }}
      />
      <div
        className="animate-glow-wander-a absolute -bottom-24 left-[26%] hidden h-[360px] w-[460px] rounded-full blur-3xl md:block"
        style={{
          animationDuration: '24s',
          animationDelay: '3s',
          background:
            'radial-gradient(circle, rgba(244,229,233,0.62) 0%, rgba(217,166,169,0.2) 55%, transparent 75%)',
        }}
      />

      {/* Corner decorative dotted pattern: top-right */}
      <svg
        viewBox="0 0 140 120"
        className="animate-dot-breath absolute top-6 right-8 h-24 w-28 text-[#8F344B]/24 sm:h-28 sm:w-32"
        fill="currentColor"
      >
        <g className="animate-dot-group-drift">
          {[0, 1, 2, 3, 4, 5].map((col) =>
            [0, 1, 2, 3].map((row) => (
              <circle key={`tr-${col}-${row}`} cx={12 + col * 20} cy={12 + row * 20} r="2.2" />
            )),
          )}
        </g>
        <g className="animate-dot-group-drift" style={{ animationDelay: '2.2s', animationDuration: '12s' }}>
          {[0, 1, 2].map((col) =>
            [0, 1].map((row) => (
              <circle key={`tr-sub-${col}-${row}`} cx={72 + col * 20} cy={88 + row * 16} r="1.8" opacity="0.65" />
            )),
          )}
        </g>
      </svg>

      {/* Corner decorative dotted pattern: middle-left */}
      <svg
        viewBox="0 0 110 120"
        className="animate-dot-breath absolute top-[38%] left-6 hidden h-24 w-24 text-[#641E32]/16 lg:block"
        style={{ animationDelay: '2.8s' }}
        fill="currentColor"
      >
        <g className="animate-dot-group-drift" style={{ animationDelay: '1.2s' }}>
          {[0, 1, 2, 3].map((col) =>
            [0, 1, 2, 3, 4].map((row) => (
              <circle key={`ml-${col}-${row}`} cx={12 + col * 20} cy={12 + row * 20} r="2" />
            )),
          )}
        </g>
      </svg>

      {/* Corner decorative dotted pattern: bottom-left accent */}
      <svg
        viewBox="0 0 96 72"
        className="animate-dot-breath absolute bottom-20 left-8 h-16 w-20 text-[#8F344B]/20"
        style={{ animationDelay: '1.5s', animationDuration: '13s' }}
        fill="currentColor"
      >
        <g className="animate-dot-group-drift" style={{ animationDelay: '0.8s' }}>
          {[0, 1, 2, 3].map((col) =>
            [0, 1, 2].map((row) => (
              <circle key={`bl-${col}-${row}`} cx={10 + col * 18} cy={10 + row * 18} r="1.8" />
            )),
          )}
        </g>
      </svg>

      {/* Botanical leaf sprig: top-left with individual leaf sway */}
      <svg
        viewBox="0 0 220 220"
        className="animate-leaf-sway-slow absolute -top-6 -left-6 h-44 w-44 text-[#8F344B]/18 sm:h-56 sm:w-56"
        fill="none"
      >
        <path
          d="M16 196C44 136 88 86 164 34"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M58 144C36 124 32 100 44 82C62 94 72 118 58 144Z"
          fill="#D9A6A9"
          fillOpacity="0.34"
          className="animate-leaf-sway"
          style={{ transformOrigin: '58px 144px', animationDelay: '0s' }}
        />
        <path
          d="M92 106C70 84 68 58 84 40C102 56 108 82 92 106Z"
          fill="#8F344B"
          fillOpacity="0.18"
          className="animate-leaf-sway-alt"
          style={{ transformOrigin: '92px 106px', animationDelay: '1.3s' }}
        />
        <path
          d="M126 74C138 50 162 42 184 52C170 72 148 82 126 74Z"
          fill="#D9A6A9"
          fillOpacity="0.38"
          className="animate-leaf-sway"
          style={{ transformOrigin: '126px 74px', animationDelay: '2.1s', animationDuration: '11s' }}
        />
        <path
          d="M84 128C108 118 134 122 152 140C128 150 102 146 84 128Z"
          fill="#641E32"
          fillOpacity="0.13"
          className="animate-leaf-sway-alt"
          style={{ transformOrigin: '84px 128px', animationDelay: '0.7s', animationDuration: '12.5s' }}
        />
      </svg>

      {/* Botanical leaf sprig: bottom-right */}
      <svg
        viewBox="0 0 220 220"
        className="animate-leaf-sway-slow absolute right-2 bottom-4 hidden h-48 w-48 text-[#641E32]/16 md:block"
        fill="none"
      >
        <path
          d="M196 206C164 148 122 104 54 52"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M150 150C172 130 176 106 164 88C146 100 136 124 150 150Z"
          fill="#D9A6A9"
          fillOpacity="0.32"
          className="animate-leaf-sway-alt"
          style={{ transformOrigin: '150px 150px', animationDelay: '0.5s' }}
        />
        <path
          d="M114 114C134 92 136 68 120 50C102 66 98 92 114 114Z"
          fill="#8F344B"
          fillOpacity="0.18"
          className="animate-leaf-sway"
          style={{ transformOrigin: '114px 114px', animationDelay: '1.8s' }}
        />
        <path
          d="M126 138C102 128 78 132 60 150C84 160 108 156 126 138Z"
          fill="#641E32"
          fillOpacity="0.13"
          className="animate-leaf-sway-alt"
          style={{ transformOrigin: '126px 138px', animationDelay: '2.7s', animationDuration: '11.5s' }}
        />
      </svg>

      {/* Floating Calendar + Animated Clock Illustration (workspace dashboards) */}
      {!isAuth && (
        <div className="animate-calendar-float absolute right-8 bottom-20 hidden opacity-70 lg:block xl:right-12 xl:bottom-24">
          <div className="relative flex items-end gap-3">
            {/* Ambient blush glow behind illustration */}
            <div
              className="pointer-events-none absolute -inset-4 rounded-full blur-2xl"
              style={{
                background:
                  'radial-gradient(circle, rgba(217,166,169,0.34) 0%, rgba(244,229,233,0.16) 60%, transparent 80%)',
              }}
            />

            {/* Floating Calendar card */}
            <svg
              viewBox="0 0 112 104"
              className="relative h-24 w-28 drop-shadow-[0_10px_18px_rgba(100,30,50,0.1)]"
              fill="none"
            >
              <rect
                x="10"
                y="18"
                width="92"
                height="76"
                rx="14"
                fill="#FFFDFC"
                fillOpacity="0.88"
                stroke="#D9A6A9"
                strokeOpacity="0.65"
                strokeWidth="1.8"
              />
              <path
                d="M10 32C10 24.268 16.268 18 24 18H88C95.732 18 102 24.268 102 32V42H10V32Z"
                fill="#F4E5E9"
                fillOpacity="0.92"
              />
              <line x1="34" y1="11" x2="34" y2="25" stroke="#8F344B" strokeOpacity="0.6" strokeWidth="3" strokeLinecap="round" />
              <line x1="78" y1="11" x2="78" y2="25" stroke="#8F344B" strokeOpacity="0.6" strokeWidth="3" strokeLinecap="round" />
              {[0, 1, 2, 3].map((col) =>
                [0, 1, 2].map((row) => (
                  <rect
                    key={`cal-cell-${col}-${row}`}
                    x={22 + col * 18}
                    y={52 + row * 12}
                    width="12"
                    height="7"
                    rx="2"
                    fill={col === 2 && row === 1 ? '#641E32' : '#D9A6A9'}
                    fillOpacity={col === 2 && row === 1 ? 0.55 : 0.42}
                  />
                )),
              )}
            </svg>

            {/* Animated Clock with subtle sweeping hands */}
            <svg
              viewBox="0 0 84 84"
              className="relative -ml-7 mb-1 h-16 w-16 drop-shadow-[0_8px_14px_rgba(100,30,50,0.12)]"
              fill="none"
            >
              <circle
                cx="42"
                cy="42"
                r="34"
                fill="#FFFDFC"
                fillOpacity="0.92"
                stroke="#8F344B"
                strokeOpacity="0.45"
                strokeWidth="2.2"
              />
              <circle cx="42" cy="42" r="28" stroke="#F4E5E9" strokeWidth="2" />
              <circle cx="42" cy="14" r="1.5" fill="#8F344B" fillOpacity="0.55" />
              <circle cx="70" cy="42" r="1.5" fill="#8F344B" fillOpacity="0.55" />
              <circle cx="42" cy="70" r="1.5" fill="#8F344B" fillOpacity="0.55" />
              <circle cx="14" cy="42" r="1.5" fill="#8F344B" fillOpacity="0.55" />
              <line
                x1="42"
                y1="42"
                x2="42"
                y2="25"
                stroke="#641E32"
                strokeOpacity="0.72"
                strokeWidth="2.6"
                strokeLinecap="round"
                className="animate-clock-hour"
                style={{ transformOrigin: '42px 42px' }}
              />
              <line
                x1="42"
                y1="42"
                x2="58"
                y2="42"
                stroke="#8F344B"
                strokeOpacity="0.65"
                strokeWidth="2"
                strokeLinecap="round"
                className="animate-clock-minute"
                style={{ transformOrigin: '42px 42px' }}
              />
              <circle cx="42" cy="42" r="3" fill="#641E32" fillOpacity="0.8" />
            </svg>
          </div>
        </div>
      )}

      {/* Floating rose, blush & subtle burgundy particles */}
      {FLOATING_PARTICLES.map((particle, idx) => (
        <span
          key={idx}
          className={`absolute rounded-full ${particle.className} ${PARTICLE_TONES[particle.tone]} ${
            particle.direction === 'up' ? 'animate-particle-up' : 'animate-particle-down'
          }`}
          style={{
            animationDuration: particle.duration,
            animationDelay: particle.delay,
          }}
        />
      ))}

      {/* 4 overlapping seamless curved waves at the bottom */}
      {shouldShowBottomWaves && (
        <div className="absolute inset-x-0 bottom-0 h-[170px] overflow-hidden sm:h-[210px]">
          {/* Wave 1: Deep soft cream-blush back wave (slow right) */}
          <svg
            viewBox="0 0 2880 220"
            preserveAspectRatio="none"
            className="animate-wave-flow-1 absolute bottom-0 left-0 h-full w-[200%]"
          >
            <defs>
              <linearGradient id="emsWaveGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#F4E5E9" stopOpacity="0.68" />
                <stop offset="50%" stopColor="#EED6DC" stopOpacity="0.78" />
                <stop offset="100%" stopColor="#F4E5E9" stopOpacity="0.68" />
              </linearGradient>
            </defs>
            <path
              d="M0,126 C240,74 480,178 720,126 C960,74 1200,178 1440,126 C1680,74 1920,178 2160,126 C2400,74 2640,178 2880,126 L2880,220 L0,220 Z"
              fill="url(#emsWaveGrad1)"
            />
          </svg>

          {/* Wave 2: Soft rose-blush mid wave (left) */}
          <svg
            viewBox="0 0 2880 220"
            preserveAspectRatio="none"
            className="animate-wave-flow-2 absolute bottom-0 left-0 h-[86%] w-[200%]"
          >
            <defs>
              <linearGradient id="emsWaveGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#E9C8CE" stopOpacity="0.46" />
                <stop offset="50%" stopColor="#D9A6A9" stopOpacity="0.54" />
                <stop offset="100%" stopColor="#E9C8CE" stopOpacity="0.46" />
              </linearGradient>
            </defs>
            <path
              d="M0,140 C280,192 520,84 720,140 C920,196 1160,84 1440,140 C1720,196 1960,84 2160,140 C2360,196 2600,84 2880,140 L2880,220 L0,220 Z"
              fill="url(#emsWaveGrad2)"
            />
          </svg>

          {/* Wave 3: Warm rose accent wave (slow right, gentle opacity shift) */}
          <svg
            viewBox="0 0 2880 220"
            preserveAspectRatio="none"
            className="animate-wave-flow-3 absolute bottom-0 left-0 h-[72%] w-[200%]"
          >
            <defs>
              <linearGradient id="emsWaveGrad3" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#D9A6A9" stopOpacity="0.32" />
                <stop offset="50%" stopColor="#B86B7D" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#D9A6A9" stopOpacity="0.32" />
              </linearGradient>
            </defs>
            <path
              d="M0,152 C240,104 480,196 720,152 C960,104 1200,196 1440,152 C1680,104 1920,196 2160,152 C2400,104 2640,196 2880,152 L2880,220 L0,220 Z"
              fill="url(#emsWaveGrad3)"
            />
          </svg>

          {/* Wave 4: Subtle burgundy crest ribbon (faster left) */}
          <svg
            viewBox="0 0 2880 220"
            preserveAspectRatio="none"
            className="animate-wave-flow-4 absolute bottom-0 left-0 h-[56%] w-[200%]"
          >
            <defs>
              <linearGradient id="emsWaveGrad4" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#8F344B" stopOpacity="0.14" />
                <stop offset="50%" stopColor="#641E32" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#8F344B" stopOpacity="0.14" />
              </linearGradient>
            </defs>
            <path
              d="M0,168 C260,132 460,204 720,168 C980,132 1180,204 1440,168 C1700,132 1900,204 2160,168 C2420,132 2620,204 2880,168 L2880,220 L0,220 Z"
              fill="url(#emsWaveGrad4)"
            />
          </svg>
        </div>
      )}
    </div>
  );
}

export const AnimatedBackground = React.memo(AnimatedBackgroundComponent);
