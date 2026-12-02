import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Card, PageHeader } from '@kfe/ui';

export const metadata = { title: 'Settings' };

const GROUPS: { href?: string; title: string; text: string; task?: string }[] = [
  {
    href: '/settings/staff',
    title: 'Staff & roles',
    text: 'Who can sign in and what each person can do.',
  },
  {
    href: '/settings/store',
    title: 'Store details',
    text: 'Name, address, GSTIN, FSSAI and contact numbers — printed on bills.',
  },
  {
    href: '/settings/ordering',
    title: 'Ordering & delivery',
    text: 'Delivery fee, free-delivery limit, minimum order, pickup, opening hours, rounding.',
  },
  { title: 'Payments', text: 'Online payments (Razorpay) and refunds.', task: 'P1-12 / P2' },
  {
    title: 'Notifications',
    text: 'WhatsApp and SMS messages to customers and staff.',
    task: 'P1-15',
  },
];

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Store, delivery, payments, invoices and staff" />
      <Card className="divide-y divide-line-subtle">
        {GROUPS.map((g) => {
          const inner = (
            <>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-ink">{g.title}</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{g.text}</p>
              </div>
              {g.href ? (
                <ChevronRight className="ml-auto size-4 text-ink-faint" />
              ) : (
                <span className="ml-auto text-xs font-medium whitespace-nowrap text-ink-faint">
                  Built in {g.task}
                </span>
              )}
            </>
          );
          return g.href ? (
            <Link
              key={g.title}
              href={g.href}
              className="flex items-center gap-4 px-4 py-3.5 hover:bg-raised"
            >
              {inner}
            </Link>
          ) : (
            <div key={g.title} className="flex items-center gap-4 px-4 py-3.5">
              {inner}
            </div>
          );
        })}
      </Card>
    </>
  );
}
