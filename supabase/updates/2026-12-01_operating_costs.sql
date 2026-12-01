-- Update for the live project (1 Dec 2026): OPX-01..OPX-03 operating costs (colleagues, salaries and other running costs),
-- seen and entered by admins and the super admin only.
-- Run AFTER 2026-11-30_row_counts_and_case_groups.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "relation colleagues already exists", it has already been applied: nothing to do.
-- Nothing already in the app changes.

-- OPX-01..OPX-03: operating costs. Colleagues and their salaries, and every other running cost (rent, subscriptions,
-- stationery, postage, ...), each with the date paid, the company that pays it, £ or ₹. Seen and entered by admins and the
-- super admin only. ₹ is converted at the daily rate of the date paid (as purchases are); before daily rates began
-- (25 Nov 2026) the month's rate is used.

create table colleagues (
  id            bigint generated always as identity primary key,
  name          text not null check (btrim(name) <> ''),
  job           text,
  company_code  text references companies (code),
  currency      text not null default 'GBP' check (currency in ('GBP', 'INR')),
  active        boolean not null default true,
  left_on       date,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table cost_categories (
  code        text primary key,
  label       text not null unique,
  sort_order  integer not null default 100,
  active      boolean not null default true
);
insert into cost_categories (code, label, sort_order) values
  ('salaries', 'Salaries', 1), ('rent', 'Rent', 2), ('subscriptions', 'Subscriptions', 3), ('stationery', 'Stationery', 4),
  ('postage', 'Postage', 5), ('utilities', 'Utilities', 6), ('accountancy', 'Accountancy & legal', 7), ('insurance', 'Insurance', 8),
  ('bank_fees', 'Bank & card fees', 9), ('travel', 'Travel', 10), ('other', 'Other', 99);

create table operating_costs (
  id               bigint generated always as identity primary key,
  paid_on          date not null,
  month            date not null,                      -- the month of paid_on (set below)
  category         text not null references cost_categories (code),
  colleague_id     bigint references colleagues (id),  -- salaries: whose
  company_code     text not null references companies (code),
  description      text,
  currency         text not null check (currency in ('GBP', 'INR')),
  amount           numeric(14, 2) not null check (amount >= 0),
  fx_inr_per_gbp   numeric(12, 4),                     -- ₹ only: the daily rate locked for the date paid (null = month's rate)
  fx_rate_date     date,
  repeats_monthly  boolean not null default false,     -- copied by "Copy last month"
  copied_from      bigint references operating_costs (id) on delete set null,
  entered_by       uuid references profiles (id) default auth.uid(),
  entered_at       timestamptz not null default now(),
  updated_by       uuid references profiles (id),
  updated_at       timestamptz,
  constraint salary_needs_colleague check ((category = 'salaries') = (colleague_id is not null))
);
create index operating_costs_month_idx on operating_costs (month);

create function operating_cost_before() returns trigger language plpgsql security definer set search_path = public as $$
declare r daily_fx_rates;
begin
  new.month := date_trunc('month', new.paid_on)::date;
  if tg_op = 'UPDATE' then
    new.entered_by := old.entered_by; new.entered_at := old.entered_at;
    new.updated_by := auth.uid(); new.updated_at := now();
  end if;
  -- the day's rate is locked when the date paid, the currency or the amount's currency changes
  if tg_op = 'INSERT' or new.paid_on is distinct from old.paid_on or new.currency is distinct from old.currency then
    new.fx_inr_per_gbp := null; new.fx_rate_date := null;
    if new.currency = 'INR' and new.paid_on >= daily_fx_from() then
      r := daily_rate_for(new.paid_on);
      new.fx_inr_per_gbp := r.inr_per_gbp; new.fx_rate_date := r.rate_date;
    end if;
  end if;
  return new;
end $$;
create trigger b_operating_cost before insert or update on operating_costs for each row execute function operating_cost_before();
create function colleague_touch() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create trigger b_colleague_touch before update on colleagues for each row execute function colleague_touch();

-- admins and the super admin only, for reading and writing
alter table colleagues enable row level security;
alter table cost_categories enable row level security;
alter table operating_costs enable row level security;
create policy admin_all on colleagues for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on cost_categories for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on operating_costs for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on colleagues, cost_categories, operating_costs to authenticated;
create trigger z_audit after insert or update or delete on colleagues for each row execute function write_audit();
create trigger z_audit after insert or update or delete on cost_categories for each row execute function write_audit();
create trigger z_audit after insert or update or delete on operating_costs for each row execute function write_audit();

-- every cost in £, with the rate used
create view v_operating_costs with (security_invoker = true) as
select oc.*, cc.label as category_label, co.name as colleague_name, c.name as company_name,
       case oc.currency when 'INR' then coalesce(oc.fx_inr_per_gbp,
         (select f.inr_per_gbp from fx_rates f where f.month <= oc.month order by f.month desc limit 1), setting_num('default_inr_per_gbp', 125)) end as inr_per_gbp,
       case when oc.currency = 'GBP' then null when oc.fx_inr_per_gbp is not null then 'daily' else 'monthly' end as fx_basis,
       case oc.currency when 'GBP' then oc.amount
         else round(oc.amount / coalesce(oc.fx_inr_per_gbp,
           (select f.inr_per_gbp from fx_rates f where f.month <= oc.month order by f.month desc limit 1), setting_num('default_inr_per_gbp', 125)), 2) end as amount_gbp,
       person_name(oc.entered_by) as entered_by_name, person_name(oc.updated_by) as updated_by_name
  from operating_costs oc
  join cost_categories cc on cc.code = oc.category
  left join colleagues co on co.id = oc.colleague_id
  join companies c on c.code = oc.company_code;
grant select on v_operating_costs to authenticated;

-- OPX-02 AC3: "Copy last month": a month's regular costs (repeats monthly) into another month, on the same day of the
-- month (or its last day); never twice, and not for colleagues who have left. Returns how many were copied.
create function copy_costs_to_month(p_from date, p_to date) returns integer
language plpgsql security definer set search_path = public as $$
declare f date := date_trunc('month', p_from)::date; t date := date_trunc('month', p_to)::date; n integer;
begin
  if not is_admin() then raise exception 'Only an admin can copy costs.' using errcode = 'P0001'; end if;
  if f = t then raise exception 'Choose a different month to copy from.' using errcode = 'P0001'; end if;
  insert into operating_costs (paid_on, category, colleague_id, company_code, description, currency, amount, repeats_monthly, copied_from)
  select least(t + (extract(day from oc.paid_on)::int - 1), (t + interval '1 month - 1 day')::date),
         oc.category, oc.colleague_id, oc.company_code, oc.description, oc.currency, oc.amount, true, oc.id
    from operating_costs oc left join colleagues co on co.id = oc.colleague_id
   where oc.month = f and oc.repeats_monthly
     and (oc.colleague_id is null or (co.active and (co.left_on is null or co.left_on >= t)))
     and not exists (select 1 from operating_costs x where x.month = t and x.copied_from = oc.id);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function copy_costs_to_month(date, date) to authenticated;
