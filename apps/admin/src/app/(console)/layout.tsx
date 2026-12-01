import type { ReactNode } from 'react';
import { ConsoleShell } from '@/components/console-shell';
import { StaffProvider } from '@/components/staff-provider';

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <StaffProvider>
      <ConsoleShell>{children}</ConsoleShell>
    </StaffProvider>
  );
}
