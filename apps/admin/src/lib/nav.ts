import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  ReceiptText,
  Settings,
  Tag,
  UtensilsCrossed,
  Users,
  Bike,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown muted with a hint when the feature belongs to a later phase. */
  soon?: string;
};

export const NAV: { section?: string; items: NavItem[] }[] = [
  { items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    section: 'Operations',
    items: [
      { href: '/orders', label: 'Orders', icon: ClipboardList },
      { href: '/quick-bill', label: 'Quick bill', icon: ReceiptText },
      { href: '/deliveries', label: 'Deliveries', icon: Bike, soon: 'P3' },
    ],
  },
  {
    section: 'Store',
    items: [
      { href: '/menu', label: 'Menu', icon: UtensilsCrossed },
      { href: '/customers', label: 'Customers', icon: Users },
      { href: '/offers', label: 'Offers & banners', icon: Tag },
      { href: '/reports', label: 'Reports', icon: BarChart3 },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV.flatMap((g) => g.items);

export function titleFor(pathname: string): string {
  const hit = ALL_NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + '/'));
  return hit?.label ?? 'Kitchen console';
}
