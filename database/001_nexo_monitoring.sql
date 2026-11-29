begin;

create table if not exists public.nexo_devices (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  label text not null check (char_length(label) between 1 and 80),
  location text not null check (char_length(location) between 1 and 80),
  kind text not null check (kind in ('ambiental', 'vehicular')),
  enabled boolean not null default true,
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$')
);

create table if not exists public.nexo_readings (
  device_id text not null references public.nexo_devices(id),
  event_id uuid not null,
  metric text not null check (metric in ('temperatura', 'humedad', 'co2', 'movimiento', 'corriente', 'cruce')),
  value jsonb not null,
  location text not null,
  measured_at timestamptz not null,
  received_at timestamptz not null,
  primary key (device_id, event_id, metric)
);

alter table public.nexo_readings add column if not exists location text;
update public.nexo_readings as r set location = d.location from public.nexo_devices as d
where d.id = r.device_id and r.location is null;
alter table public.nexo_readings alter column location set not null;

create index if not exists nexo_readings_time on public.nexo_readings(measured_at desc);
create index if not exists nexo_readings_metric_time on public.nexo_readings(metric, measured_at desc);
create index if not exists nexo_readings_device_time on public.nexo_readings(device_id, measured_at desc);

create table if not exists public.nexo_demo (
  id integer primary key check (id = 1),
  running boolean not null,
  cursor_ms bigint not null,
  generation integer not null
);

alter table public.nexo_devices enable row level security;
alter table public.nexo_readings enable row level security;
alter table public.nexo_demo enable row level security;
revoke all on public.nexo_devices, public.nexo_readings, public.nexo_demo from public;
do $$
begin
  if exists (select from pg_roles where rolname = 'anon') then
    revoke all on public.nexo_devices, public.nexo_readings, public.nexo_demo from anon;
  end if;
  if exists (select from pg_roles where rolname = 'authenticated') then
    revoke all on public.nexo_devices, public.nexo_readings, public.nexo_demo from authenticated;
  end if;
  if exists (select from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.nexo_devices to service_role;
    grant select, insert on public.nexo_readings to service_role;
  end if;
end $$;
notify pgrst, 'reload schema';

commit;
