import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Deliveries' };

export default function DeliveriesPage() {
  return (
    <ComingUp
      title="Deliveries"
      description="Riders, live locations and cash collected"
      emptyTitle="Arrives with the delivery app"
      emptyText="Until then, assign a rider by name and phone from the order panel."
      task="P3"
    />
  );
}
