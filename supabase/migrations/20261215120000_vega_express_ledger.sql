-- Independent manual ledger. No changes to Mercáu order finances.
create table public.vega_express_businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120)
);
create unique index vega_business_name_unique on public.vega_express_businesses (lower(trim(name)));
create table public.vega_express_couriers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120)
);
create unique index vega_courier_name_unique on public.vega_express_couriers (lower(trim(name)));
create table public.vega_express_entries (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  business_id uuid not null references public.vega_express_businesses(id),
  courier_id uuid not null references public.vega_express_couriers(id),
  service_date date not null,
  quantity integer not null check (quantity between 1 and 10000),
  unit_fee integer not null default 4000 check (unit_fee between 1 and 1000000),
  courier_bps integer not null default 7000 check (courier_bps = 7000),
  created_by text not null check (created_by in ('ISAI', 'YEISON')),
  created_at timestamptz not null default now()
);
create table public.vega_express_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  courier_id uuid not null references public.vega_express_couriers(id),
  payment_date date not null,
  amount bigint not null check (amount > 0),
  note text not null default '' check (length(note) <= 250),
  created_by text not null check (created_by in ('ISAI', 'YEISON')),
  created_at timestamptz not null default now()
);
alter table public.vega_express_businesses enable row level security;
alter table public.vega_express_couriers enable row level security;
alter table public.vega_express_entries enable row level security;
alter table public.vega_express_payments enable row level security;
revoke all on public.vega_express_businesses, public.vega_express_couriers, public.vega_express_entries, public.vega_express_payments from anon, authenticated;
grant all on public.vega_express_businesses, public.vega_express_couriers, public.vega_express_entries, public.vega_express_payments to service_role;

create function public.vega_express_record_payment(p_courier uuid, p_date date, p_amount bigint, p_note text, p_request uuid, p_actor text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare balance bigint; payment_id uuid;
begin
  perform 1 from public.vega_express_couriers where id = p_courier for update;
  if not found then raise exception 'Domiciliario no encontrado'; end if;
  select id into payment_id from public.vega_express_payments where request_id = p_request;
  if found then return payment_id; end if;
  select coalesce(sum(quantity::bigint * unit_fee - round(quantity::numeric * unit_fee * courier_bps / 10000)::bigint),0)
    into balance from public.vega_express_entries where courier_id = p_courier;
  select balance - coalesce(sum(amount),0) into balance from public.vega_express_payments where courier_id = p_courier;
  if p_amount <= 0 or p_amount > balance then raise exception 'El abono supera el saldo pendiente o no es válido'; end if;
  insert into public.vega_express_payments(request_id,courier_id,payment_date,amount,note,created_by)
    values(p_request,p_courier,p_date,p_amount,coalesce(p_note,''),p_actor) returning id into payment_id;
  return payment_id;
end $$;
revoke all on function public.vega_express_record_payment(uuid,date,bigint,text,uuid,text) from public, anon, authenticated;
grant execute on function public.vega_express_record_payment(uuid,date,bigint,text,uuid,text) to service_role;
