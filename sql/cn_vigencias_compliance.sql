-- ══════════════════════════════════════════════════════════════════════════
-- Cumplimiento Normativo → módulo de SEGUIMIENTO DE VIGENCIAS
--   El sistema deja de guardar documentos: ahora se carga la "Descarga masiva"
--   del compliance y el sistema muestra cómo va cada colegio.
--
--   1) Limpieza total: se borran los documentos y sus archivos registrados
--      (compliance_archivos, compliance_documentos). Se empieza de cero.
--   2) compliance_equivalencias: "Tipo de documento" del compliance → concepto
--      del catálogo (35 equivalencias confirmadas).
--   3) compliance_cargas + compliance_cargas_detalle: historial de cada carga.
--   4) rcma_cn_cargar_vigencias(): guarda una carga y deja compliance_documentos
--      con el estado actual (uno por colegio y concepto). Los avisos de 90/30/7
--      días se reinician solo cuando cambia "Vigente hasta".
-- ══════════════════════════════════════════════════════════════════════════

-- 1) Limpieza --------------------------------------------------------------
delete from public.compliance_archivos;
delete from public.compliance_documentos;

create unique index if not exists compliance_documentos_colegio_tipo
  on public.compliance_documentos (colegio, tipo_documento);

-- 2) Equivalencias ------------------------------------------------------------
create table if not exists public.compliance_equivalencias (
  tipo_compliance text primary key,          -- tal como viene en el Excel (sin espacios extra)
  concepto_id     uuid not null references public.compliance_conceptos(id) on delete cascade,
  created_at      timestamptz not null default now()
);
alter table public.compliance_equivalencias enable row level security;
drop policy if exists "cn_equiv_lee" on public.compliance_equivalencias;
create policy "cn_equiv_lee" on public.compliance_equivalencias for select to authenticated using (true);
drop policy if exists "cn_equiv_admin" on public.compliance_equivalencias;
create policy "cn_equiv_admin" on public.compliance_equivalencias for all to authenticated
  using (public.rcma_es_admin()) with check (public.rcma_es_admin());

insert into public.compliance_equivalencias (tipo_compliance, concepto_id)
select v.tipo, c.id
from (values
  ('Acuerdo de Incorporación RVOE Iniciales', 'Acuerdo de Incorporación RVOE Iniciales'),
  ('Convenio de apoyo económico', 'Convenio de Apoyo Económico'),
  ('Refrendo de incorporación de RVOE', 'Refrendo de Incorporación de RVOE'),
  ('Opinión de cumplimiento de Obligaciones Fiscales', 'Opinión de Cumplimiento de Obligaciones Fiscales (32-D)'),
  ('Constancia de identificación fiscal', 'Constancia de Situación Fiscal (RFC)'),
  ('Póliza de seguro escolar (Alumnos)', 'Póliza de Seguro Escolar (Alumnos)'),
  ('Registro Patronal IMSS con grado y clase de riesgo', 'Registro Patronal IMSS con Grado de Riesgo'),
  ('Comprobante de Luz', 'Comprobante de Domicilio (CFE o Agua)'),
  ('Licencia de funcionamiento', 'Licencia de Funcionamiento Municipal'),
  ('Predial', 'Boleta Predial Vigente'),
  ('Uso de suelo', 'Dictamen / Licencia de Uso de Suelo Educativo'),
  ('Acta constitutiva', 'Acta Constitutiva de la Sociedad / Asociación'),
  ('Contrato de comodato', 'Contrato de Comodato o Arrendamiento'),
  ('Escrituras del Inmueble', 'Escrituras del Inmueble'),
  ('Identificación Representante Legal', 'Identificación Oficial del Representante Legal'),
  ('Poder Notarial', 'Poder Notarial del Representante Legal'),
  ('Reglamento interior de trabajo depositado ante El Centro de Conciliación y Registro Laboral', 'Reglamento Interior de Trabajo Depositado'),
  ('Comité interno de protección civil', 'Comité Interno de Protección Civil'),
  ('Cronograma de mantenimiento en las Instalaciones', 'Cronograma de Mantenimiento en Instalaciones'),
  ('Diagrama Unifilar de las Instalaciones Eléctricas', 'Diagrama Unifilar de Instalaciones Eléctricas'),
  ('Dictamen de gas', 'Dictamen de Gas (LP / Natural)'),
  ('Dictamen Eléctrico', 'Dictamen Eléctrico (UVIE)'),
  ('Plan de continuidad de operaciones', 'Plan de Continuidad de Operaciones'),
  ('Plano: Accesibilidad de personas con discapacidad', 'Plano: Accesibilidad para Personas con Discapacidad'),
  ('Plano: Cajones de estacionamiento', 'Plano: Cajones de Estacionamiento y Ascenso/Descenso'),
  ('Plano: Rutas de evacuación y equipos de emergencia', 'Plano: Rutas de Evacuación y Equipos de Emergencia'),
  ('Plano: Ubicación botiquines de primeros auxilios', 'Plano: Ubicación de Botiquines de Primeros Auxilios'),
  ('Programa Interno de Protección Civil', 'Programa Interno de Protección Civil (PIPC)'),
  ('Registro de Constancia Estructural', 'Registro de Constancia Estructural'),
  ('Sistema de alerta sísmica', 'Sistema de Alerta Sísmica (Bitacora de Pruebas y Mantenimiento)'),
  ('Visto bueno de Programa de protección civil', 'Visto Bueno de Programa de Protección Civil (Municipal o Estatal)'),
  ('Visto Bueno de Seguridad y Operación', 'Visto Bueno de Seguridad y Operación (Visto Bueno de Bomberos)'),
  ('Visto Bueno de Seguridad y Operación ( Visto bueno Bomberos)', 'Visto Bueno de Seguridad y Operación (Visto Bueno de Bomberos)'),
  ('Autorización / Nombramiento del Director', 'Autorización / Nombramiento del Director'),
  ('Clave de Centro de Trabajo (CCT)', 'Clave de Centro de Trabajo (CCT)')
) as v(tipo, concepto)
join public.compliance_conceptos c on c.nombre = v.concepto
on conflict (tipo_compliance) do update set concepto_id = excluded.concepto_id;

-- 3) Historial de cargas ------------------------------------------------------
create table if not exists public.compliance_cargas (
  id           uuid primary key default gen_random_uuid(),
  archivo      text,
  fecha_corte  date not null default current_date,
  renglones    integer not null default 0,     -- renglones del Excel
  documentos   integer not null default 0,     -- colegio × concepto guardados
  resumen      jsonb,                          -- conteos y % por colegio al momento de la carga
  cargado_por  text,
  created_at   timestamptz not null default now()
);
create table if not exists public.compliance_cargas_detalle (
  id                      bigserial primary key,
  carga_id                uuid not null references public.compliance_cargas(id) on delete cascade,
  colegio                 text not null,
  concepto_id             uuid references public.compliance_conceptos(id) on delete set null,
  tipo_compliance         text,
  estado                  text,
  vigente                 text,
  fecha_limite_recepcion  date,
  vigente_desde           date,
  vigente_hasta           date,
  año                     integer
);
create index if not exists compliance_cargas_detalle_carga on public.compliance_cargas_detalle (carga_id, colegio);

alter table public.compliance_cargas enable row level security;
alter table public.compliance_cargas_detalle enable row level security;
drop policy if exists "cn_cargas_lee" on public.compliance_cargas;
create policy "cn_cargas_lee" on public.compliance_cargas for select to authenticated using (true);
drop policy if exists "cn_cargas_det_lee" on public.compliance_cargas_detalle;
create policy "cn_cargas_det_lee" on public.compliance_cargas_detalle for select to authenticated using (true);
drop policy if exists "cn_cargas_admin_borra" on public.compliance_cargas;
create policy "cn_cargas_admin_borra" on public.compliance_cargas for delete to authenticated using (public.rcma_es_admin());
revoke all on public.compliance_cargas, public.compliance_cargas_detalle, public.compliance_equivalencias from anon;

-- 4) Guardar una carga --------------------------------------------------------
-- p_filas: [{colegio, territorio, concepto_id, tipo_compliance, estado, vigente,
--            fecha_limite_recepcion, vigente_desde, vigente_hasta, año}]  (ya depuradas: una por colegio × concepto)
create or replace function public.rcma_cn_cargar_vigencias(
  p_archivo text, p_fecha_corte date, p_renglones integer, p_resumen jsonb, p_filas jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_carga uuid;
begin
  if not public.rcma_es_admin() then
    raise exception 'Solo el administrador puede cargar la descarga masiva';
  end if;

  insert into compliance_cargas (archivo, fecha_corte, renglones, documentos, resumen, cargado_por)
  values (p_archivo, coalesce(p_fecha_corte, current_date), coalesce(p_renglones, 0),
          jsonb_array_length(p_filas), p_resumen, auth.jwt() ->> 'email')
  returning id into v_carga;

  insert into compliance_cargas_detalle (carga_id, colegio, concepto_id, tipo_compliance, estado, vigente,
                                         fecha_limite_recepcion, vigente_desde, vigente_hasta, año)
  select v_carga, f.colegio, f.concepto_id, f.tipo_compliance, f.estado, f.vigente,
         f.fecha_limite_recepcion, f.vigente_desde, f.vigente_hasta, f.año
  from jsonb_to_recordset(p_filas) as f(colegio text, territorio text, concepto_id uuid, tipo_compliance text,
       estado text, vigente text, fecha_limite_recepcion date, vigente_desde date, vigente_hasta date, año integer);

  -- Estado actual: un registro por colegio × concepto
  insert into compliance_documentos (colegio, territorio, materia, tipo_documento, norma, estado, vigente,
                                     fecha_limite_recepcion, vigente_desde, vigente_hasta, año, activo, updated_at)
  select f.colegio, coalesce(f.territorio, ''), c.materia, c.nombre, c.norma, coalesce(f.estado, 'Pendiente'), f.vigente,
         f.fecha_limite_recepcion, f.vigente_desde, f.vigente_hasta, coalesce(f.año, extract(year from current_date)::int), true, now()
  from jsonb_to_recordset(p_filas) as f(colegio text, territorio text, concepto_id uuid, tipo_compliance text,
       estado text, vigente text, fecha_limite_recepcion date, vigente_desde date, vigente_hasta date, año integer)
  join compliance_conceptos c on c.id = f.concepto_id
  on conflict (colegio, tipo_documento) do update set
    territorio = excluded.territorio, materia = excluded.materia, norma = excluded.norma,
    estado = excluded.estado, vigente = excluded.vigente,
    fecha_limite_recepcion = excluded.fecha_limite_recepcion,
    vigente_desde = excluded.vigente_desde, vigente_hasta = excluded.vigente_hasta,
    año = excluded.año, activo = true, updated_at = now(),
    -- Si cambió la vigencia (se renovó), los avisos de 90/30/7 días vuelven a empezar
    recordatorio_90_at = case when compliance_documentos.vigente_hasta is distinct from excluded.vigente_hasta then null else compliance_documentos.recordatorio_90_at end,
    recordatorio_30_at = case when compliance_documentos.vigente_hasta is distinct from excluded.vigente_hasta then null else compliance_documentos.recordatorio_30_at end,
    recordatorio_7_at  = case when compliance_documentos.vigente_hasta is distinct from excluded.vigente_hasta then null else compliance_documentos.recordatorio_7_at end;

  -- Lo que ya no viene en la descarga deja de mostrarse
  delete from compliance_documentos d
  where not exists (
    select 1 from jsonb_to_recordset(p_filas) as f(colegio text, concepto_id uuid)
    join compliance_conceptos c on c.id = f.concepto_id
    where f.colegio = d.colegio and c.nombre = d.tipo_documento
  );

  return v_carga;
end $$;
revoke all on function public.rcma_cn_cargar_vigencias(text, date, integer, jsonb, jsonb) from public, anon;
grant execute on function public.rcma_cn_cargar_vigencias(text, date, integer, jsonb, jsonb) to authenticated;

-- ══════════════════════════════════════════════════════════════════════════
-- VALIDACIÓN — todas las filas deben decir true
-- ══════════════════════════════════════════════════════════════════════════
select 'documentos y archivos en cero'        as revision, (select count(*) from public.compliance_documentos) = 0 and (select count(*) from public.compliance_archivos) = 0 as ok
union all select 'equivalencias cargadas (35)', (select count(*) from public.compliance_equivalencias) = 35
union all select 'tablas de historial creadas', to_regclass('public.compliance_cargas') is not null and to_regclass('public.compliance_cargas_detalle') is not null
union all select 'un registro por colegio y concepto', exists (select 1 from pg_indexes where indexname = 'compliance_documentos_colegio_tipo')
union all select 'función de carga lista', exists (select 1 from pg_proc where proname = 'rcma_cn_cargar_vigencias');
