import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 text-center">
          <img
            src="/kfe-logo.png"
            alt="Kamath Food Express"
            width={164}
            height={64}
            className="mx-auto h-16 w-auto"
          />
          <p className="mt-1.5 text-xs text-ink-muted">Kitchen console</p>
        </div>
        {children}
      </div>
    </main>
  );
}
