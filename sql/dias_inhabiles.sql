-- ============================================================================
-- Días inhábiles (Calendario de Mantenimiento + notificaciones automáticas)
-- En un día inhábil: no se programan mantenimientos y ningún envío automático
-- (pg_cron) sale. Los reportes del día 1 se recorren al primer día hábil.
-- ============================================================================
begin;

create table if not exists public.dias_inhabiles (
  fecha      date primary key,
  motivo     text not null,
  creado_por text default public.rcma_mi_correo(),
  created_at timestamptz not null default now()
);
alter table public.dias_inhabiles enable row level security;
drop policy if exists dias_inhabiles_select on public.dias_inhabiles;
create policy dias_inhabiles_select on public.dias_inhabiles for select to authenticated using (true);
drop policy if exists dias_inhabiles_admin on public.dias_inhabiles;
create policy dias_inhabiles_admin on public.dias_inhabiles for all to authenticated
  using (public.rcma_es_admin()) with check (public.rcma_es_admin());
grant select, insert, update, delete on public.dias_inhabiles to authenticated;

-- Hoy en hora de México
create or replace function public.rcma_hoy_mx() returns date
language sql stable as $$ select (now() at time zone 'America/Mexico_City')::date $$;

-- ¿La fecha (hoy por default) es inhábil?
create or replace function public.rcma_es_dia_inhabil(p date default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dias_inhabiles where fecha = coalesce(p, public.rcma_hoy_mx()))
$$;

-- Primer día hábil (lunes a viernes, no inhábil) del mes de la fecha
create or replace function public.rcma_primer_dia_habil(p date default null) returns date
language sql stable security definer set search_path = public as $$
  select min(d)::date
  from generate_series(date_trunc('month', coalesce(p, public.rcma_hoy_mx())),
                       date_trunc('month', coalesce(p, public.rcma_hoy_mx())) + interval '14 days',
                       interval '1 day') d
  where extract(isodow from d) between 1 and 5
    and not exists (select 1 from public.dias_inhabiles i where i.fecha = d::date)
$$;

-- Calendario COLEGIOS 2026 y 2027 (Comunicación Institucional)
insert into public.dias_inhabiles (fecha, motivo) values
  ('2026-01-01','Año nuevo'), ('2026-01-02','Asueto interno'),
  ('2026-02-02','Día de la Constitución Mexicana'),
  ('2026-03-16','Aniv. del Natalicio de Benito Juárez'),
  ('2026-03-30','Semana Santa (Lunes Santo)'), ('2026-03-31','Semana Santa (Martes Santo)'),
  ('2026-04-01','Semana Santa (Miércoles Santo)'), ('2026-04-02','Semana Santa (Jueves Santo)'),
  ('2026-04-03','Semana Santa (Viernes Santo)'),
  ('2026-05-01','Día del trabajo'),
  ('2026-09-16','Aniv. de la Independencia de México'),
  ('2026-11-16','Aniv. de la Revolución Mexicana'),
  ('2027-01-01','Año nuevo'),
  ('2027-02-01','Día de la Constitución Mexicana'),
  ('2027-03-15','Aniv. del Natalicio de Benito Juárez'),
  ('2027-09-16','Aniv. de la Independencia de México'),
  ('2027-11-15','Aniv. de la Revolución Mexicana')
on conflict (fecha) do nothing;
insert into public.dias_inhabiles (fecha, motivo)
select d::date, 'Asueto interno (fin de año)' from generate_series('2026-12-21'::date, '2026-12-31'::date, '1 day') d
on conflict (fecha) do nothing;
insert into public.dias_inhabiles (fecha, motivo)
select d::date, 'Semana Santa' from generate_series('2027-03-22'::date, '2027-03-26'::date, '1 day') d
on conflict (fecha) do nothing;
insert into public.dias_inhabiles (fecha, motivo)
select d::date, 'Asueto interno (fin de año)' from generate_series('2027-12-20'::date, '2027-12-31'::date, '1 day') d
on conflict (fecha) do nothing;

-- Envíos automáticos: no salen en día inhábil
select cron.alter_job(jobid, command := regexp_replace(command, ';?\s*$', '') || E'\n  where not public.rcma_es_dia_inhabil();')
from cron.job
where jobname in ('nexus-vencidos-8am-mx','nexus-porvencer-7pm-mx','send-maintenance-reminders-hourly',
                  'send-maintenance-followup-1430','compliance-vencidos-lun-jue','compliance-por-vencer-lunes',
                  'cumplimiento-recordatorios-8am-mx','sol-recordatorios-8-15am-mx','avisos-pc-8-20am-mx')
  and command not like '%rcma_es_dia_inhabil%';

-- Reportes del día 1 (matriz y reporte mensual): el primer día hábil del mes
select cron.alter_job(jobid,
  schedule := regexp_replace(schedule, '^(\S+ \S+) 1 ', '\1 1-7 '),
  command  := regexp_replace(command, ';?\s*$', '') || E'\n  where public.rcma_hoy_mx() = public.rcma_primer_dia_habil();')
from cron.job
where jobname in ('matriz-mensual-dia1-7am-mx','reporte-mtto-mensual-dia1-8am-mx')
  and command not like '%rcma_primer_dia_habil%';

commit;

-- Validación
select count(*) dias_cargados, min(fecha), max(fecha) from public.dias_inhabiles;
select public.rcma_es_dia_inhabil('2026-12-21') dic21_inhabil, public.rcma_es_dia_inhabil('2026-12-18') dic18_inhabil,
       public.rcma_primer_dia_habil('2027-01-01') primer_habil_ene27;
select jobname, schedule,
       command like '%rcma_es_dia_inhabil%' or command like '%rcma_primer_dia_habil%' respeta_inhabiles
from cron.job order by jobname;
