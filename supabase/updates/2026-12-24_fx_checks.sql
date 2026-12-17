-- =====================================================================================================================
-- CIMS update, 24 Dec 2026: the monthly Wise rate (FX-03) and a check on rupee payments (PAY-13).
-- Paste the whole file into Supabase -> SQL Editor -> New query and press Run, once. No payment is changed; the
-- monthly rates worked out from payments are worked out again from the payments as they are now (hand-set ones stay).
-- =====================================================================================================================
-- 24 Dec 2026: FX-03 / PAY-13. The dashboard showed December's Wise rate as £1 = ₹182.47 (the real rate is about ₹120).
-- PAY-13: a rupee payment whose ₹ per £1 (amount ÷ £ that left the account) is more than 10% away from the ECB rate of
-- that day is refused: Wise is within about 1% of it, so that far out is a typing mistake.
-- FX-03 AC3: the month's Wise rate is worked out again whenever payments change (before, only on import or when the
-- super admin cleared a rate set by hand). A rate set by hand is still never overwritten.

-- the ECB rate published on that day, or the last one before it (weekends, holidays), within a week
create or replace function ecb_rate_on(p_day date) returns numeric
language sql stable security definer set search_path = public as $$
  select inr_per_gbp from daily_fx_rates where rate_date <= p_day and rate_date > p_day - 7 order by rate_date desc limit 1;
$$;
grant execute on function ecb_rate_on(date) to authenticated;

create or replace function payments_rate_check() returns trigger
language plpgsql set search_path = public as $$
declare ecb numeric; rate numeric;
begin
  if is_importing() or is_system() then return new; end if;
  if new.currency <> 'INR' or coalesce(new.amount_gbp, 0) <= 0 or coalesce(new.amount, 0) <= 0 or new.paid_on is null then return new; end if;
  ecb := ecb_rate_on(new.paid_on);
  if ecb is null then return new; end if;
  rate := new.amount / new.amount_gbp;
  if abs(rate / ecb - 1) > 0.10 then
    raise exception '%', format('That is ₹%s per £1, more than 10%% away from the ECB rate of ₹%s on %s. Check the ₹ amount and the £ that left the account.',
      to_char(rate, 'FM999990.00'), to_char(ecb, 'FM999990.00'), to_char(new.paid_on, 'FMDD Mon YYYY')) using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists b_payments_rate_check on payments;
create trigger b_payments_rate_check before insert or update of amount, amount_gbp, currency, paid_on on payments
  for each row execute function payments_rate_check();

create or replace function payments_fx_refresh() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform recompute_fx_from_payments();
  return null;
end $$;
drop trigger if exists z_payments_fx_refresh on payments;
create trigger z_payments_fx_refresh after insert or update or delete on payments
  for each statement execute function payments_fx_refresh();

-- a month's rate is only rewritten when the payments give a different figure (no Audit-log entry for nothing). A rate is never
-- deleted here: the months imported from the sheet keep theirs although their payments carry no £ figure.
create or replace function recompute_fx_from_payments() returns void
language sql security definer set search_path = public as $$
  insert into fx_rates (month, inr_per_gbp, source)
  select period_month, round(sum(amount) / sum(amount_gbp), 4), 'payments'
    from payments
   where currency = 'INR' and confirmed and amount_gbp > 0 and amount > 0
   group by period_month
  on conflict (month) do update set inr_per_gbp = excluded.inr_per_gbp, updated_at = now()
   where fx_rates.source <> 'manual' and fx_rates.inr_per_gbp is distinct from excluded.inr_per_gbp;
$$;

-- work the monthly rates out once from the payments as they are now (no rate is deleted; hand-set ones stay)
select recompute_fx_from_payments();
