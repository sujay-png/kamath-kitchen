import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-md bg-brand text-base font-extrabold text-white">
            K
          </div>
          <div className="leading-tight">
            <p className="text-[15px] font-bold">Kamath Food Express</p>
            <p className="text-xs text-ink-muted">Kitchen console</p>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}
