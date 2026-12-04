import Link from 'next/link';
import { AnimatedBackground } from '@/components/ui/AnimatedBackground';

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F8F3EF] px-6 py-16">
      <AnimatedBackground variant="auth" />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E8DDD6] bg-[#FFFDFC]/95 p-8 text-center shadow-[0_12px_32px_rgba(48,36,42,0.08)] backdrop-blur-xs">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#641E32]">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#30242A]">Page Not Found</h1>
        <p className="mt-2 text-sm text-[#82747A]">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#641E32] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#491526]"
        >
          Return Home
        </Link>
      </div>
    </main>
  );
}
