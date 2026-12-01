import type { ReactNode } from 'react';
import { ConsoleShell } from '@/components/console-shell';
import { LiveOrdersProvider } from '@/components/live-orders';
import { StaffProvider } from '@/components/staff-provider';

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <StaffProvider>
      <LiveOrdersProvider>
        <ConsoleShell>{children}</ConsoleShell>
      </LiveOrdersProvider>
    </StaffProvider>
  );
}
