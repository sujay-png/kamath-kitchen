import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Quick bill' };

export default function QuickBillPage() {
  return (
    <ComingUp
      title="Quick bill"
      description="Counter and phone orders. Saved bills go straight to the Orders board."
      emptyTitle="Billing screen is next in line"
      emptyText="Search or tap dishes, pick sizes, take cash, UPI or card, then save and print on the thermal printer."
      task="P1-11"
    />
  );
}
