const IST = 'Asia/Kolkata';

export const timeIST = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: IST }).format(
    new Date(iso),
  );

export const dateTimeIST = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: IST,
  }).format(new Date(iso));

/** Whole minutes between `iso` and now (never negative). */
export const minutesSince = (iso: string, now = Date.now()) =>
  Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));

export const ageLabel = (mins: number) =>
  mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;

/** Today's date in IST as YYYY-MM-DD. */
export const todayIST = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const waHref = (phone: string) => `https://wa.me/${phone.replace(/[^\d]/g, '')}`;

export const dateIST = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    timeZone: IST,
  }).format(new Date(iso));

/** +919845012345 → +91 98450 12345 (other numbers unchanged). */
export const phoneLabel = (phone: string) => {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
};
