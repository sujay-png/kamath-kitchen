import { ComingUp } from '@/components/coming-up';

export const metadata = { title: 'Menu' };

export default function MenuPage() {
  return (
    <ComingUp
      title="Menu"
      description="One dish, many sizes — weights and portions live under each dish."
      emptyTitle="17 dishes and 27 sizes are already in the database"
      emptyText="This screen lists them with prices, stock and a sold-out switch once the API is connected."
      task="P1-07"
    />
  );
}
