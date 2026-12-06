// PAY-08: on every box or purchase, what has been paid shows in green and what is left to pay in red.
export const PAID_TONE = 'font-semibold text-emerald-700 dark:text-emerald-400';
export const LEFT_TONE = 'font-semibold text-red-600 dark:text-red-400';

/** The colour for a paid amount (green once anything is paid) and a left-to-pay amount (red while anything is left). */
export function payTone(kind: 'paid' | 'left', amount: number | string | null | undefined): string {
  const n = Number(amount ?? 0);
  if (kind === 'paid') return n > 0.005 ? PAID_TONE : '';
  return n > 0.005 ? LEFT_TONE : PAID_TONE;
}
