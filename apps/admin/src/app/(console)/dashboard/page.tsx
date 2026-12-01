import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Dashboard' };

export default function DashboardPage() {
  return (
    <ComingUp
      title="Dashboard"
      description="Today's sales, orders and what needs attention"
      emptyTitle="Numbers appear once orders flow in"
      emptyText="Net sales, order count, average order value, cash to collect, revenue by hour, top dishes and low stock."
      task="P1-17"
    />
  );
}
