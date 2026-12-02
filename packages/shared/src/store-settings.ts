/**
 * Store settings kept in `stores.settings` (JSON). The zod schema fills defaults, so old or
 * partial JSON always parses into a complete object.
 */
import { z } from 'zod';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export const DAY_LABEL: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM, e.g. 07:00');
const paise = z.number().int().min(0).max(10_000_000);

const DayHoursSchema = z
  .object({
    closed: z.boolean().default(false),
    open: hhmm.default('07:00'),
    close: hhmm.default('21:30'),
  })
  .refine((d) => d.closed || d.open < d.close, {
    message: 'Closing time must be after opening time',
    path: ['close'],
  });
export type DayHours = z.infer<typeof DayHoursSchema>;

const defaultDay = { closed: false, open: '07:00', close: '21:30' };

export const StoreSettingsSchema = z.object({
  delivery: z
    .object({
      enabled: z.boolean().default(true),
      feePaise: paise.default(3000),
      /** 0 = never free */
      freeAbovePaise: paise.default(49_900),
      minOrderPaise: paise.default(0),
      /** Free text shown to staff/customers, e.g. "Kadri, Bejai, Kodialbail…" */
      areas: z.string().trim().max(300).default(''),
    })
    .default({
      enabled: true,
      feePaise: 3000,
      freeAbovePaise: 49_900,
      minOrderPaise: 0,
      areas: '',
    }),
  pickup: z.object({ enabled: z.boolean().default(true) }).default({ enabled: true }),
  billing: z
    .object({
      roundToRupee: z.boolean().default(false),
      footerNote: z.string().trim().max(120).default('Thank you! Order again on WhatsApp'),
    })
    .default({ roundToRupee: false, footerNote: 'Thank you! Order again on WhatsApp' }),
  hours: z
    .object(
      Object.fromEntries(DAYS.map((d) => [d, DayHoursSchema.default(defaultDay)])) as Record<
        Day,
        z.ZodDefault<typeof DayHoursSchema>
      >,
    )
    .default(Object.fromEntries(DAYS.map((d) => [d, defaultDay])) as Record<Day, DayHours>),
});
export type StoreSettings = z.infer<typeof StoreSettingsSchema>;
export type StoreSettingsInput = z.input<typeof StoreSettingsSchema>;

/** Parse stored JSON leniently: anything invalid falls back to defaults. */
export function readSettings(raw: unknown): StoreSettings {
  const r = StoreSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : StoreSettingsSchema.parse({});
}

/** Delivery fee for an item subtotal under these settings. */
export function deliveryFeeFor(s: StoreSettings, subtotalPaise: number): number {
  if (s.delivery.freeAbovePaise > 0 && subtotalPaise >= s.delivery.freeAbovePaise) return 0;
  return s.delivery.feePaise;
}

/** Today's hours in IST and whether the store is open right now. */
export function openNow(
  s: StoreSettings,
  now = new Date(),
): { open: boolean; today: DayHours; closesAt: string | null } {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const day = DAYS[(ist.getUTCDay() + 6) % 7]!;
  const today = s.hours[day];
  const hm = `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`;
  const open = !today.closed && hm >= today.open && hm < today.close;
  return { open, today, closesAt: today.closed ? null : today.close };
}

/** "21:30" → "9:30 PM" */
export function formatHHMM(t: string): string {
  const [h, m] = t.split(':').map(Number) as [number, number];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}
