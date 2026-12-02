-- ══════════════════════════════════════════════════════════════════════════
-- Calendario de Mantenimiento · Aplica / No aplica por colegio
--   maintenance_no_aplica guarda SOLO las excepciones: si un colegio no tiene
--   una fila para una actividad, esa actividad le APLICA (default).
--   La tabla arranca vacía → hoy todo aplica para todos.
--   actividad_ref usa el mismo formato que maintenance_completions
--   ("base:5" o "custom:<uuid>").
-- ══════════════════════════════════════════════════════════════════════════
create table if not exists public.maintenance_no_aplica (
  colegio        text not null,
  actividad_ref  text not null,
  motivo         text,
  marcado_por    text default (auth.jwt() ->> 'email'),
  created_at     timestamptz not null default now(),
  primary key (colegio, actividad_ref)
);

alter table public.maintenance_no_aplica enable row level security;

-- Todos los usuarios del sistema la leen (el calendario de cada colegio la necesita)
drop policy if exists "no_aplica_lee" on public.maintenance_no_aplica;
create policy "no_aplica_lee" on public.maintenance_no_aplica
  for select to authenticated using (true);

-- Solo el administrador marca / desmarca
drop policy if exists "no_aplica_admin_inserta" on public.maintenance_no_aplica;
create policy "no_aplica_admin_inserta" on public.maintenance_no_aplica
  for insert to authenticated with check (public.rcma_es_admin());
drop policy if exists "no_aplica_admin_edita" on public.maintenance_no_aplica;
create policy "no_aplica_admin_edita" on public.maintenance_no_aplica
  for update to authenticated using (public.rcma_es_admin()) with check (public.rcma_es_admin());
drop policy if exists "no_aplica_admin_borra" on public.maintenance_no_aplica;
create policy "no_aplica_admin_borra" on public.maintenance_no_aplica
  for delete to authenticated using (public.rcma_es_admin());

revoke all on public.maintenance_no_aplica from anon;
grant select, insert, update, delete on public.maintenance_no_aplica to authenticated;

-- ══════════════════════════════════════════════════════════════════════════
-- VALIDACIÓN — todas las filas deben decir true
-- ══════════════════════════════════════════════════════════════════════════
select 'tabla creada'                 as revision, to_regclass('public.maintenance_no_aplica') is not null as ok
union all select 'con RLS',           (select relrowsecurity from pg_class where oid = 'public.maintenance_no_aplica'::regclass)
union all select '4 políticas',       (select count(*) from pg_policies where tablename = 'maintenance_no_aplica') = 4
union all select 'arranca vacía (todo aplica)', (select count(*) from public.maintenance_no_aplica) = 0;
