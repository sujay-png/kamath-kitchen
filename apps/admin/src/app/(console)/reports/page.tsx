import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Reports' };

export default function ReportsPage() {
  return (
    <ComingUp
      title="Reports"
      description="Export orders, payments and GST as CSV, Excel or PDF"
      emptyTitle="No reports generated yet"
      emptyText="Orders, order items, daily sales, payments and GST (HSN-wise) reports."
      task="P1-18"
    />
  );
}
