'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateCost } from '@/lib/costs';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const done = () => { revalidatePath('/costs', 'layout'); };

/** OPX-02 AC1/AC2: add or correct a cost (a salary needs whose it is). The database only accepts it from an admin or the super admin. */
export async function saveCost(_: unknown, f: FormData): Promise<Result> {
  const v = { paid_on: text(f, 'paid_on'), category: text(f, 'category'), colleague: text(f, 'colleague'), company: text(f, 'company'),
    currency: text(f, 'currency'), amount: text(f, 'amount') };
  const err = validateCost(v);
  if (err) return { error: err };
  const row = {
    paid_on: v.paid_on, category: v.category, colleague_id: v.category === 'salaries' ? Number(v.colleague) : null, company_code: v.company,
    description: text(f, 'description') || null, currency: v.currency, amount: Number(v.amount.replace(/[£₹,\s]/g, '')),
    repeats_monthly: f.get('repeats') === 'on',
  };
  const id = Number(f.get('id')) || null;
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from('operating_costs').update(row).eq('id', id).select('id')
    : await supabase.from('operating_costs').insert(row).select('id');
  if (error) return { error: /row-level security/i.test(error.message) ? 'Only an admin can enter costs.' : friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can enter costs.' };
  done();
  return { ok: true, status: id ? 'Cost corrected.' : 'Cost added.' };
}

export async function deleteCost(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from('operating_costs').delete().eq('id', Number(f.get('id')));
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Removed.' };
}

/** OPX-02 AC3: copy last month's regular costs (salaries, rent, subscriptions marked "repeats monthly") into this month. */
export async function copyLastMonth(_: unknown, f: FormData): Promise<Result> {
  const month = text(f, 'month');
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: 'Choose a month.' };
  const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('copy_costs_to_month', { p_from: d.toISOString().slice(0, 10), p_to: month });
  if (error) return { error: friendlyError(error) };
  done();
  const n = Number(data);
  return { ok: true, status: n ? `Copied ${n} regular cost${n === 1 ? '' : 's'} from last month. Check the amounts and correct any that changed.` : 'Nothing to copy: last month\'s regular costs are already here, or none are marked "repeats monthly".' };
}

/** OPX-01 AC2: add or edit a colleague; marking someone as left keeps their past salaries. */
export async function saveColleague(_: unknown, f: FormData): Promise<Result> {
  const name = text(f, 'name');
  if (!name) return { error: 'Enter the name.' };
  const currency = text(f, 'currency');
  if (currency !== 'GBP' && currency !== 'INR') return { error: 'Choose £ or ₹.' };
  // an unticked box sends nothing, so the edit form says it has the box; a new colleague is active
  const active = f.get('has_active') ? f.get('active') === 'on' : true;
  const row = { name, job: text(f, 'job') || null, company_code: text(f, 'company') || null, currency, active,
    left_on: active ? null : (text(f, 'left_on') || new Date().toISOString().slice(0, 10)), notes: text(f, 'notes') || null };
  const id = Number(f.get('id')) || null;
  const supabase = await createClient();
  const { data, error } = id ? await supabase.from('colleagues').update(row).eq('id', id).select('id') : await supabase.from('colleagues').insert(row).select('id');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can change colleagues.' };
  done();
  return { ok: true, status: id ? 'Saved.' : `${name} added.` };
}

/** OPX-02: an admin adds a category of their own (e.g. "Cleaning"). */
export async function addCategory(_: unknown, f: FormData): Promise<Result> {
  const label = text(f, 'label');
  if (!label) return { error: 'Enter the category name.' };
  const code = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'category';
  const supabase = await createClient();
  const { error } = await supabase.from('cost_categories').insert({ code, label, sort_order: 50 });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: `“${label}” added.` };
}
