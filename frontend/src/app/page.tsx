import { AnimatedBackground } from '@/components/ui/AnimatedBackground';
import { FloatingBubbles } from '@/components/ui/FloatingBubbles';
import { WelcomePortalCard } from '@/components/auth/WelcomePortalCard';

export default function HomePage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F8F3EF] px-6 py-16">
      <AnimatedBackground variant="auth" />
      <FloatingBubbles />
      <WelcomePortalCard />
    </main>
  );
}
