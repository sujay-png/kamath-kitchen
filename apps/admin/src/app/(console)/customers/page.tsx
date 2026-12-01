import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Customers' };

export default function CustomersPage() {
  return (
    <ComingUp
      title="Customers"
      description="Everyone who has ordered, with their orders and addresses"
      emptyTitle="No customers yet"
      emptyText="Customers are added automatically from orders and from the legacy import."
      task="P1-14"
    />
  );
}
