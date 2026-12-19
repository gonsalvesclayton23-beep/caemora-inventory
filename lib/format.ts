export type Currency = 'INR' | 'GBP' | 'USD' | 'CNY';
const SYMBOL: Record<Currency, string> = { INR: '₹', GBP: '£', USD: '$', CNY: '¥' };

export function money(amount: number | string | null | undefined, currency: Currency = 'INR', dp?: number) {
  if (amount == null || amount === '') return '—';
  const n = Number(amount);
  // PAY-09: paise and pence are always shown when there are any (only whole rupees of ₹100+ drop the .00)
  const hasFraction = Math.round(Math.abs(n) * 100) % 100 !== 0;
  const digits = dp ?? (currency === 'INR' && Math.abs(n) >= 100 && !hasFraction ? 0 : 2);
  const locale = currency === 'INR' ? 'en-IN' : 'en-GB';
  return `${n < 0 ? '−' : ''}${SYMBOL[currency]}${Math.abs(n).toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** PAY-09 AC2: an amount as typed ("1,234.56", "₹12,00,000.75"): commas and signs dropped, decimals kept. Blank → null. */
export function parseAmount(raw: string | null | undefined): number | null {
  const s = String(raw ?? '').replace(/[₹£$,\s]/g, '');
  return s === '' ? null : Number(s);
}

export const monthLabel = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export const dateLabel = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }) : '—';

export const RULE_LABELS: Record<string, string> = {
  chase_return: 'Chase return', removal_short: 'Raise Amazon case (removal short)', platform_case: 'Open platform case (SAFE-T claim / eBay case)',
  check_amazon_reimbursement: 'Check Amazon reimbursement', product_not_in_catalogue: 'Product not in catalogue', frequent_returns: 'Frequent returns',
  removal_in_process: 'Removal still in process', removal_not_received: 'Raise Amazon case (removal not received)',
  price_change: 'Price changed',
  courier_change: 'Courier changed',
  courier_above_price: 'Courier > product price',
  courier_above_rate_card: 'Courier above rate card',
  price_above_agreed: 'Price above agreed cost',
  not_as_agreed: 'Not as agreed in the catalogue',   // PUR-22
  missing_invoice_no: 'Missing invoice no.',
  missing_invoice_date: 'Missing invoice date',
  blank_price: 'Blank price',
  suspect_currency: 'Looks like £ entered as ₹',
  receipt_discrepancy: 'Short/defective, no remark',
  long_in_transit: 'In transit too long',
  duplicate_tracking: 'Duplicate tracking no.',
  missing_tracking: 'No tracking number',
  amazon_units_mismatch: "Units sent don't match Amazon",   // SHP-06 AC3
  amazon_unreachable: 'Amazon not answering',              // SHP-06 AC4
  unconfirmed_payment: 'Unconfirmed payment',
  payment_missing_reference: 'Payment without reference',
  settled_month_edit: 'Edit to settled month',
  check_with_supplier: 'Check with supplier',
  missing_invoice_file: 'No invoice attached',
  not_in_shipment: 'Not in a shipment',
  dispatch_not_entered: 'Daily dispatch not entered',
  reorder_needed: 'Reorder needed',
  stock_count_overdue: 'Stock count overdue',
  raise_amazon_case: 'Raise Amazon case',
};
