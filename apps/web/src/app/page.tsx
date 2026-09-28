import HealthStatus from '@/components/health-status';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <div className="text-center">
        <h1 className="text-3xl font-bold">IIHUB AEMS</h1>

        <p className="mt-2 text-gray-600">Frontend initialized successfully.</p>

        <p className="mt-1 text-sm text-gray-500">Next.js 14.2.35</p>
      </div>

      <HealthStatus />
    </main>
  );
}
