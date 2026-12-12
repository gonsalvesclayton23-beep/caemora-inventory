-- CIMS update, 14 Dec 2026: live tracking of a box's UK tracking number (SHP-15).
-- Paste all of this into Supabase -> SQL Editor -> New query and Run once. Then add TRACK17_API_KEY in Vercel (see docs/how-it-works.md).

-- SHP-15 (12 Dec 2026): live tracking of a box's UK tracking number (Royal Mail, Parcelforce, Evri, DPD, DX, UPS, Yodel,
-- InPost, DHL, FedEx ...) through the 17TRACK service. One row per box with the carrier's latest status and its updates.
-- Only the server writes it (with the service key, after checking the user may edit boxes); everyone who can see a box reads it.

create table shipment_tracking (
  shipment_id    bigint primary key references shipments (id) on delete cascade,
  tracking_no    text not null,
  carrier        text,
  status         text not null default 'pending'
                 check (status in ('pending', 'not_found', 'info_received', 'in_transit', 'ready_for_pickup', 'out_for_delivery',
                                   'failed_attempt', 'delivered', 'exception', 'expired', 'unknown')),
  status_text    text,
  last_event     text,
  last_location  text,
  last_event_at  timestamptz,
  delivered_at   timestamptz,
  events         jsonb not null default '[]',
  error          text,
  registered_at  timestamptz not null default now(),
  checked_at     timestamptz not null default now()
);
create index shipment_tracking_status on shipment_tracking (status);

alter table shipment_tracking enable row level security;
create policy read_all on shipment_tracking for select to authenticated using (is_active_user());
revoke insert, update, delete, truncate on shipment_tracking from anon, authenticated;
grant select on shipment_tracking to authenticated;

-- The server's tracking refresh: rows [{shipment_id, tracking_no, carrier, status, status_text, last_event, last_location,
-- last_event_at, delivered_at, events, error}]. A row for a number the box no longer has is ignored.
create function store_tracking(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into shipment_tracking as t (shipment_id, tracking_no, carrier, status, status_text, last_event, last_location,
                                      last_event_at, delivered_at, events, error, checked_at)
  select s.id, x ->> 'tracking_no', nullif(x ->> 'carrier', ''), coalesce(nullif(x ->> 'status', ''), 'unknown'), x ->> 'status_text',
         x ->> 'last_event', x ->> 'last_location', (x ->> 'last_event_at')::timestamptz, (x ->> 'delivered_at')::timestamptz,
         coalesce(x -> 'events', '[]'::jsonb), x ->> 'error', now()
    from jsonb_array_elements(p_rows) x
    join shipments s on s.id = (x ->> 'shipment_id')::bigint and upper(btrim(s.tracking_no)) = upper(btrim(x ->> 'tracking_no'))
  on conflict (shipment_id) do update
     set tracking_no = excluded.tracking_no, carrier = coalesce(excluded.carrier, t.carrier), status = excluded.status,
         status_text = excluded.status_text, last_event = coalesce(excluded.last_event, t.last_event),
         last_location = coalesce(excluded.last_location, t.last_location), last_event_at = coalesce(excluded.last_event_at, t.last_event_at),
         delivered_at = coalesce(excluded.delivered_at, t.delivered_at),
         events = case when jsonb_array_length(excluded.events) > 0 then excluded.events else t.events end,
         error = excluded.error, checked_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function store_tracking(jsonb) from public, anon, authenticated;
grant execute on function store_tracking(jsonb) to service_role;
grant select on shipments, shipment_tracking to service_role;

-- a new or removed tracking number starts tracking again
create function tracking_number_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tracking_no is distinct from old.tracking_no then delete from shipment_tracking where shipment_id = new.id; end if;
  return null;
end $$;
create trigger y_tracking_number_changed after update of tracking_no on shipments
  for each row execute function tracking_number_changed();
