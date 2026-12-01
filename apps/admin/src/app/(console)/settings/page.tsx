import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Settings' };

export default function SettingsPage() {
  return (
    <ComingUp
      title="Settings"
      description="Store, delivery, payments, invoices and notifications"
      emptyTitle="Settings come one group at a time"
      emptyText="Store details, opening hours, delivery zones and fees, payment methods, invoice layout, staff and roles."
      task="P1-15"
    />
  );
}
