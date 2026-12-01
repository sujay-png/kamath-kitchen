import { ORDER_STATUSES, formatINR } from '@kfe/shared';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 px-6">
      <div className="grid size-9 place-items-center rounded-lg bg-brand text-sm font-extrabold text-white">
        K
      </div>
      <h1 className="text-2xl font-bold tracking-tight">Kitchen console</h1>
      <p className="text-zinc-500">
        Scaffold is running. Orders board, menu and billing arrive in the next tasks.
      </p>
      <p className="text-sm text-zinc-400">
        Shared package linked: {ORDER_STATUSES.length} order states · sample {formatINR(24950)}
      </p>
    </main>
  );
}
