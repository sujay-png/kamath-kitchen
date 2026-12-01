/** All money is stored and computed as integer paise. 1 rupee = 100 paise. */
export type Paise = number;

export const rupeesToPaise = (rupees: number): Paise => Math.round(rupees * 100);

/** Formats paise as Indian rupees, e.g. 123456 -> "₹1,234.56"; whole rupees drop the decimals. */
export function formatINR(paise: Paise): string {
  const rupees = paise / 100;
  const whole = Number.isInteger(rupees);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}
