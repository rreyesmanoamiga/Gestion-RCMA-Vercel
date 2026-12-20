// ============================================================================
// matriz-mensual — Foto mensual de la Matriz RCMA en OneDrive
//
// La llama pg_cron el día 1 de cada mes a las 7:00 (hora de Monterrey).
// Arma la misma Matriz del botón de Reportes (mismas hojas, columnas y diseño)
// y la guarda en:
//   Sistema RCMA Doc/Reportes/Matriz Mensual/{AAAA}/{AAAA-MM} Matriz RCMA.xlsx
// El mes del archivo es el que acaba de cerrar (el 1 de noviembre se guarda
// "2026-10"). No borra nada: cada mes queda como historial.
//
// Quién la puede llamar:
//   · pg_cron, con el encabezado x-matriz-secret (secreto guardado en Vault)
//   · el administrador con su sesión (para probar o regenerar un mes)
// Cuerpo opcional: { "mes": "2026-10" }  → regenera ese mes
//                  { "muestra": true }   → regresa el Excel, no lo sube
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import ExcelJS from 'npm:exceljs@4.4.0';

const ADMIN_EMAIL = (Deno.env.get('ADMIN_EMAIL') ?? 'rreyes@manoamiga.edu.mx').toLowerCase();
const ONEDRIVE_USER = 'rreyes@manoamiga.edu.mx';
const CARPETA_BASE = 'Reportes/Matriz Mensual';
const TZ = 'America/Monterrey';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-matriz-secret' };


// ─── Catálogos copiados del sistema (no cambian seguido) ─────────────────────
const COLEGIOS: { colegio: string; territorio: string }[] = [
  ['MA AGS','NORTE'],['MA GDL','NORTE'],['MA CIM','NORTE'],['MA LEO','NORTE'],['MA MTY','NORTE'],['MA PIE','NORTE'],
  ['MA SCA','NORTE'],['MA TIJ','NORTE'],['MA TOR','NORTE'],['MA VSJ','NORTE'],['MA ACA','MEXICO'],['MA CAN','MEXICO'],
  ['MA CHA','MEXICO'],['MA CON','MEXICO'],['MA LER','MEXICO'],['MA MOR','MEXICO'],['MA PUE','MEXICO'],['MA QRO','MEXICO'],
  ['MA TAP','MEXICO'],['MA ZOM','MEXICO'],['CLIN COT','MEXICO'],['CLIN LER','MEXICO'],['OF. MTY','FMA'],['OF. CDMX','FMA'],['GENERAL','FMA'],
].map(([colegio, territorio]) => ({ colegio, territorio }));

interface Actividad { id: number | string; frecuenciaDias: number; base_id?: number; eliminado?: boolean }
// Calendario de Mantenimiento: id y frecuencia en días de ACTIVIDADES_BASE
const ACTIVIDADES_BASE: Actividad[] = ([
  [1,180],[2,180],[3,730],[4,1825],[5,7],[6,180],[7,7],[8,90],[9,90],[10,120],[11,365],[12,30],[13,90],[14,180],
  [15,365],[16,365],[17,1],[18,1825],[19,180],[20,365],[21,180],[22,365],[23,180],[24,1095],[25,180],[26,365],
  [27,30],[28,30],[29,90],[30,365],[31,30],[32,7],[33,180],[34,180],[35,90],[36,30],[37,90],
] as [number, number][]).map(([id, frecuenciaDias]) => ({ id, frecuenciaDias }));
const FECHA_BASE = new Date(2025, 0, 1);

/** Igual que mergeActividadesConCustom de CalendarioMantenimiento.tsx */
function todasLasActividades(customRaw: any[]): Actividad[] {
  const custom: Actividad[] = (customRaw ?? []).map((r: any) => ({
    id: r.base_id ?? r.id, frecuenciaDias: r.frecuencia_dias, base_id: r.base_id ?? undefined, eliminado: !!r.eliminado,
  }));
  const overrides: Record<number, Actividad> = {};
  custom.filter(a => a.base_id != null).forEach(a => { overrides[a.base_id!] = a; });
  const base = ACTIVIDADES_BASE.filter(a => !overrides[a.id as number]?.eliminado).map(a => overrides[a.id as number] ?? a);
  return [...base, ...custom.filter(a => a.base_id == null)];
}

/** Días inhábiles (tabla dias_inhabiles): ese día no se programa nada */
let INHABILES = new Set<string>();
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Igual que calcularFechasEnMes de CalendarioMantenimiento.tsx */
function fechasEnMes(act: Actividad, año: number, mes: number): number {
  let n = 0;
  const inicioMes = new Date(año, mes, 1), finMes = new Date(año, mes + 1, 0);
  let fecha = new Date(FECHA_BASE);
  while (fecha <= finMes) {
    const esDomingo = fecha.getDay() === 0;
    if (!(esDomingo && act.frecuenciaDias === 1)) {
      const mostrar = esDomingo ? new Date(fecha.getTime() + 86400000) : fecha;
      if (mostrar >= inicioMes && mostrar <= finMes && !INHABILES.has(isoLocal(mostrar))) n++;
    }
    fecha = new Date(fecha.getTime() + act.frecuenciaDias * 86400000);
  }
  return n;
}

// ─── Datos ───────────────────────────────────────────────────────────────────
export interface DatosMatriz {
  projects: any[]; checklists: any[]; tickets: any[]; anteproyectos: any[]; solicitudes: any[];
  minimos: any[]; ticketsMas: any[]; customMaintenance: any[]; completions: { colegio: string; actividad_ref: string; fecha_programada: string }[]; noAplica: { colegio: string; actividad_ref: string }[];
  requisiciones: any[]; planteles: any[]; pagosLev: any[]; reportesLev: any[];
  nexusNotas: any[]; nexusPendientes: any[];
  complianceDocs: any[]; compliancePendientes: any[]; complianceNotas: any[]; complianceSeguimientos: any[];
}

async function leerDatos(db: any, año: number, mes: number): Promise<DatosMatriz> {
  // Trae todas las filas por bloques de 1000 (Supabase corta en 1000 por default)
  const todo = async (tabla: string, cols = '*', orden?: [string, boolean], filtro?: (q: any) => any) => {
    let filas: any[] = [];
    for (let desde = 0; ; desde += 1000) {
      let q = db.from(tabla).select(cols);
      if (filtro) q = filtro(q);
      if (orden) q = q.order(orden[0], { ascending: orden[1] });
      const { data, error } = await q.range(desde, desde + 999);
      if (error) throw new Error(`${tabla}: ${error.message}`);
      filas = filas.concat(data ?? []);
      if (!data || data.length < 1000) break;
    }
    return filas;
  };
  const ini = `${año}-${String(mes + 1).padStart(2, '0')}-01`;
  const fin = `${año}-${String(mes + 1).padStart(2, '0')}-${String(new Date(año, mes + 1, 0).getDate()).padStart(2, '0')}`;
  const desc: [string, boolean] = ['created_at', false];
  const [projects, checklists, tickets, anteproyectos, solicitudes, minimos, ticketsMas, customMaintenance, completions,
    requisiciones, planteles, pagosLev, reportesLev, nexusNotas, nexusPendientes,
    complianceDocs, compliancePendientes, complianceNotas, complianceSeguimientos] = await Promise.all([
    todo('projects', '*', desc), Promise.resolve([] as any[]) /* checklists: módulo retirado (nov 2026) */, todo('tickets', '*', desc),
    todo('anteproyectos', '*', desc), todo('solicitudes', '*', desc), Promise.resolve([] as any[]) /* minimos_indispensables: retirado */,
    todo('tickets_mas', '*', desc), todo('custom_maintenance'),
    todo('maintenance_completions', 'colegio, actividad_ref, fecha_programada', undefined, q => q.gte('fecha_programada', ini).lte('fecha_programada', fin)),
    todo('insumos_requisiciones', '*', desc), todo('levantamiento_planteles', '*', ['colegio_nombre', true]),
    todo('levantamiento_pagos'), todo('levantamiento_reportes', '*', ['fecha_reporte', false]),
    todo('nexus_notas', '*', ['updated_at', false]), todo('nexus_pendientes', '*', desc),
    todo('compliance_documentos', 'colegio, territorio, materia, tipo_documento, estado, vigente, fecha_limite_recepcion, vigente_hasta, responsable', undefined, q => q.eq('activo', true)),
    todo('compliance_pendientes', '*', desc), todo('compliance_notas', '*', ['updated_at', false]),
    todo('compliance_seguimientos', '*', desc),
  ]);
  const noAplica = await todo('maintenance_no_aplica', 'colegio, actividad_ref');
  INHABILES = new Set((await todo('dias_inhabiles', 'fecha')).map((r: any) => String(r.fecha).slice(0, 10)));
  return { projects, checklists, tickets, anteproyectos, solicitudes, minimos, ticketsMas, customMaintenance, completions,
    requisiciones, planteles, pagosLev, reportesLev, nexusNotas, nexusPendientes,
    complianceDocs, compliancePendientes, complianceNotas, complianceSeguimientos, noAplica };
}

// ─── Hojas (mismo contenido que exportMatrizExcel de Reports.tsx) ────────────
type Celda = string | number | null | undefined;
interface Hoja { name: string; title: string; headers: string[]; rows: Celda[][]; widths: number[]; moneyCol?: number | number[] }
const ORDEN_MATRIZ = [
  '📊 Resumen Ejecutivo', '📁 Proyectos', '💰 Presupuesto vs Real', '🎫 Tickets TCMM', '🎫 Ticket MAS',
  '📐 Anteproyectos', '📩 Solicitudes',
  '🔧 Cumplimiento Mtto.', '📦 Requisiciones', '🏫 Levant. Planteles', '💵 Levant. Pagos', '📄 Levant. Reportes',
  '📝 Nexus Notas', '✅ Nexus Pendientes',
  '📋 Cumpl. Documentos', '✅ Cumpl. Pendientes', '📝 Cumpl. Notas', '📌 Cumpl. Seguim.',
];

/** Fecha corta como en el sistema; las fechas sin hora no se recorren de día */
const fmt = (d?: string | null) => {
  if (!d) return '—';
  const s = String(d);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T12:00:00Z').toLocaleDateString('es-MX', { timeZone: 'UTC' });
  const f = new Date(s);
  return isNaN(f.getTime()) ? '—' : f.toLocaleDateString('es-MX', { timeZone: TZ });
};
const num = (n?: number | null) => (n != null ? Number(n) : 0);

function construirHojas(data: DatosMatriz, año: number, mes: number) {
  const hojas: Hoja[] = [];
  const buildSheet = (name: string, title: string, headers: string[], rows: Celda[][], widths: number[], moneyCol?: number | number[]) =>
    hojas.push({ name, title, headers, rows, widths, moneyCol });

  buildSheet('📁 Proyectos', 'Proyectos — Sistema RCMA', ['Folio', 'Nombre del Proyecto', 'Estatus', 'Avance %', 'Territorio', 'Colegio', 'Responsable', 'Tipo', 'Prioridad', 'Fecha Inicio'],
    data.projects.map(p => [p.folio ?? '—', p.name ?? '—', p.status ?? '—', p.progress ?? 0, p.territorio ?? '—', p.colegio ?? '—', p.responsible ?? '—', p.tipo_proyecto ?? '—', p.priority ?? '—', fmt(p.start_date)]),
    [12, 36, 14, 10, 12, 14, 26, 22, 12, 14]);

  buildSheet('🎫 Tickets TCMM', 'Tickets TCMM — Sistema RCMA', ['Folio', 'Territorio', 'Colegio', 'ECO', 'Tipo', 'Estatus', 'Proveedor', 'Presupuesto', 'Plan Financ.', 'Ticket Físico', 'Fecha'],
    data.tickets.map(t => [t.folio ?? '—', t.territorio ?? '—', t.colegio ?? '—', t.eco ?? '—', t.tipo_proyecto ?? '—', t.estatus ?? '—', t.nombre_proveedor ?? '—', num(t.presupuesto), t.plan_financiamiento ?? '—', t.ticket_fisico ? 'Sí' : 'No', fmt(t.fecha)]),
    [14, 12, 14, 26, 18, 12, 24, 16, 16, 13, 14], 7);

  buildSheet('📐 Anteproyectos', 'Anteproyectos — Sistema RCMA', ['Territorio', 'Colegio', 'Proyecto', 'ECO', 'Tipo', 'Prioridad', 'Estatus', 'Asignación', 'Presupuesto', 'Última Actualiz.'],
    data.anteproyectos.map(a => [a.territorio ?? '—', a.colegio ?? '—', a.nombre_proyecto ?? '—', a.eco ?? '—', a.tipo_proyecto ?? '—', a.prioridad ?? '—', a.estatus ?? '—', a.asignacion ?? '—', num(a.presupuesto), fmt(a.fecha_actualizacion)]),
    [12, 14, 34, 26, 18, 12, 14, 24, 16, 18], 8);

  buildSheet('💰 Presupuesto vs Real', 'Presupuesto vs Real — Sistema RCMA',
    ['Folio', 'Proyecto', 'Territorio', 'Colegio', 'Estatus', 'Presupuesto Inicial', 'Costo Real', 'Diferencia', '% Ahorro/Sobrecosto'],
    data.projects.map(p => {
      const budget = Number(p.budget ?? 0), real = Number(p.costo_real ?? 0), diff = budget - real;
      const pct = budget > 0 ? (((diff / budget) * 100).toFixed(1) + '%') : '—';
      return [String(p.folio ?? '—'), String(p.name ?? '—'), String(p.territorio ?? '—'), String(p.colegio ?? '—'), String(p.status ?? '—'), num(budget), num(real), num(diff), pct];
    }),
    [12, 36, 14, 16, 14, 20, 18, 18, 20], [5, 6, 7]);

  buildSheet('📩 Solicitudes', 'Solicitudes de Proyecto — Sistema RCMA', ['Centro', 'Proyecto', 'Solicitante', 'Puesto', 'Tipo Iniciativa', 'Costo Aprox.', 'Estatus', 'Fecha Solicitud', 'Fecha Inicio Prop.'],
    data.solicitudes.map(s => [s.nombre_centro ?? '—', s.nombre_proyecto ?? '—', s.nombre_solicitante ?? '—', s.puesto_solicitante ?? '—', s.tipo_iniciativa ?? '—', num(s.costo_aproximado), s.estatus ?? '—', fmt(s.created_at), fmt(s.fecha_inicio_propuesta)]),
    [22, 34, 24, 20, 22, 16, 14, 18, 20], 5);

  // ── Ticket MAS ──
  const tmasLbl: Record<string, string> = { autorizado:'Autorizado', pendiente:'Pendiente', en_revision:'En Revisión', cancelado:'Cancelado' };
  buildSheet('🎫 Ticket MAS', 'Ticket MAS — Sistema RCMA',
    ['Folio', 'Colegio', 'Territorio', 'Clasificación', 'Solicitante', 'Estatus', 'Fecha'],
    data.ticketsMas.map(t => [t.folio ?? '—', t.colegio ?? '—', t.territorio ?? '—', t.clasificacion ?? '—', t.nombre_solicitante ?? '—', tmasLbl[t.estatus] ?? (t.estatus ?? '—'), fmt(t.created_at)]),
    [14, 24, 12, 18, 22, 14, 14]);

  // ── Cumplimiento de Mantenimiento (del mes que cerró) ──
  // Programado por colegio: el catálogo menos lo que no le aplica (maintenance_no_aplica)
  const acts = todasLasActividades(data.customMaintenance);
  const refDe = (a: Actividad) => (typeof a.id === 'number' ? `base:${a.id}` : `custom:${a.id}`);
  const na = new Set(data.noAplica.map(e => `${e.colegio}|${e.actividad_ref}`));
  const cumplimiento = COLEGIOS.filter(c => c.colegio.startsWith('MA ')).map(c => { // solo colegios
    let totalInstancias = 0;
    acts.filter(a => !na.has(`${c.colegio}|${refDe(a)}`)).forEach(a => { totalInstancias += fechasEnMes(a, año, mes); });
    const completados = data.completions.filter(r => r.colegio === c.colegio && !na.has(`${c.colegio}|${r.actividad_ref}`)
      && !INHABILES.has(String(r.fecha_programada).slice(0, 10))).length;
    const pct = totalInstancias > 0 ? Math.round((completados / totalInstancias) * 100) : 0;
    return { ...c, completados, total: totalInstancias, pct };
  });
  buildSheet('🔧 Cumplimiento Mtto.', 'Cumplimiento de Mantenimiento por Colegio — Sistema RCMA',
    ['Colegio', 'Territorio', 'Completados', 'Total Programado', '% Cumplimiento'],
    cumplimiento.slice().sort((a, b) => a.pct - b.pct).map(c => [c.colegio, c.territorio, c.completados, c.total, `${c.pct}%`]),
    [16, 12, 14, 18, 16]);

  // ── Insumos — Requisiciones ──
  const reqLbl: Record<string, string> = { pendiente_cotizacion:'Pend. Cotización', cotizacion_recibida:'Cotización Recibida', en_autorizacion:'En Autorización', autorizado:'Autorizado', surtido:'Surtido' };
  buildSheet('📦 Requisiciones', 'Insumos — Requisiciones — Sistema RCMA',
    ['Folio', 'Proveedor(es)', 'Departamento', 'Prioridad', 'Estatus', 'Total (s/IVA)', 'Total (c/IVA)', 'Fecha'],
    data.requisiciones.map(r => [r.folio ?? '—', (r.proveedores_nombres ?? []).join(', ') || 'Sin proveedor', r.departamento ?? '—', r.prioridad ?? '—', reqLbl[r.estatus] ?? (r.estatus ?? '—'), num(r.total_cotizado), num(r.total_con_iva), fmt(r.created_at)]),
    [14, 30, 18, 12, 18, 16, 16, 14], [5, 6]);

  // ── Levantamiento Nacional ──
  buildSheet('🏫 Levant. Planteles', 'Levantamiento Nacional — Planteles — Sistema RCMA',
    ['Colegio', 'Zona', 'ECO', 'Asignación', 'Fase', 'Fecha Inicio', 'Fecha Término'],
    data.planteles.map(p => [p.colegio_nombre ?? '—', p.zona ?? '—', p.eco_nombre ?? '—', p.asignacion ?? '—', p.fase ?? '—', fmt(p.fecha_inicio), fmt(p.fecha_termino)]),
    [30, 12, 22, 18, 16, 16, 16]);

  const plantelNombre: Record<string, string> = Object.fromEntries(data.planteles.map(p => [p.id, p.colegio_nombre]));
  buildSheet('💵 Levant. Pagos', 'Levantamiento Nacional — Pagos — Sistema RCMA',
    ['Colegio', 'Mes', 'Concepto', 'Monto Programado', 'Monto Pagado', 'Pagado', 'Fecha de Pago'],
    data.pagosLev.map(p => [plantelNombre[p.plantel_id] ?? '—', p.mes_etiqueta ?? '—', p.concepto ?? '—', num(p.monto_programado), num(p.monto_pagado), p.pagado ? 'Sí' : 'No', fmt(p.fecha_pago)]),
    [28, 14, 22, 18, 16, 10, 16], [3, 4]);

  buildSheet('📄 Levant. Reportes', 'Levantamiento Nacional — Reportes Diarios — Sistema RCMA',
    ['Colegio', 'Colegio 2', 'Fecha del Reporte', 'Archivo', 'Notas'],
    data.reportesLev.map(r => [plantelNombre[r.plantel_id] ?? 'General', r.plantel_id_2 ? (plantelNombre[r.plantel_id_2] ?? '—') : '—', fmt(r.fecha_reporte), r.archivo_nombre ?? '—', r.notas ?? '—']),
    [26, 26, 16, 30, 36]);

  // ── NEXUS ──
  buildSheet('📝 Nexus Notas', 'NEXUS — Notas — Sistema RCMA',
    ['Título', 'Categoría', 'Colegio', 'Territorio', 'Fijada', 'Última Actualización'],
    data.nexusNotas.map(n => [n.titulo ?? '—', n.categoria ?? '—', n.colegio ?? '—', n.territorio ?? '—', n.fijada ? 'Sí' : 'No', fmt(n.updated_at)]),
    [32, 16, 22, 14, 10, 18]);

  buildSheet('✅ Nexus Pendientes', 'NEXUS — Pendientes — Sistema RCMA',
    ['Título', 'Tipo', 'Asignado a', 'Compartido con', 'Prioridad', 'Estatus', 'Fecha Límite', 'Colegio', 'Territorio'],
    data.nexusPendientes.map(p => [p.titulo ?? '—', p.tipo ?? '—', p.asignado_nombre ?? '—', p.asignado_cc_nombre ?? (p.asignado_cc ? 'Sí' : '—'), p.prioridad ?? '—', p.estatus ?? '—', fmt(p.fecha_limite), p.colegio ?? '—', p.territorio ?? '—']),
    [32, 14, 22, 22, 12, 14, 16, 18, 12]);

  // ── Cumplimiento Normativo ──
  const sinMA = (c?: string | null) => (c ? c.replace('Mano Amiga ', '') : '');
  buildSheet('📋 Cumpl. Documentos', 'Cumplimiento Normativo — Documentos — Sistema RCMA',
    ['Colegio', 'Territorio', 'Materia', 'Documento', 'Estado', 'Vigente', 'Fecha Límite', 'Vigente Hasta', 'Responsable'],
    data.complianceDocs.map(d => [sinMA(d.colegio), d.territorio, d.materia ?? 'Sin categoría', d.tipo_documento, d.estado, d.vigente ?? '—', fmt(d.fecha_limite_recepcion), fmt(d.vigente_hasta), d.responsable ?? 'Sin asignar']),
    [22, 12, 20, 34, 14, 12, 14, 14, 20]);

  buildSheet('✅ Cumpl. Pendientes', 'Cumplimiento Normativo — Pendientes — Sistema RCMA',
    ['Título', 'Colegio', 'Territorio', 'Tipo', 'Prioridad', 'Estatus', 'Fecha Límite', 'Asignado a'],
    data.compliancePendientes.map(p => [p.titulo ?? '—', p.colegio ? sinMA(p.colegio) : 'General', p.territorio ?? '—', p.tipo === 'compartido' ? 'Compartido' : 'Personal', p.prioridad ?? '—', p.estatus ?? '—', fmt(p.fecha_limite), p.asignado_a ?? '—']),
    [30, 20, 12, 14, 12, 14, 16, 24]);

  buildSheet('📝 Cumpl. Notas', 'Cumplimiento Normativo — Notas — Sistema RCMA',
    ['Título', 'Categoría', 'Colegio', 'Territorio', 'Fijada', 'Última Actualización'],
    data.complianceNotas.map(n => [n.titulo ?? '—', n.categoria ?? '—', n.colegio ? sinMA(n.colegio) : '—', n.territorio ?? '—', n.fijada ? 'Sí' : 'No', fmt(n.updated_at)]),
    [32, 16, 20, 14, 10, 18]);

  buildSheet('📌 Cumpl. Seguim.', 'Cumplimiento Normativo — Seguimientos — Sistema RCMA',
    ['Colegio', 'Territorio', 'Resumen', 'Estatus', 'Fecha Inicio'],
    data.complianceSeguimientos.map(s => [s.colegio ? sinMA(s.colegio) : '—', s.territorio ?? '—', s.resumen ?? '—', s.estatus === 'activo' ? 'Activo' : 'Completado', fmt(s.created_at)]),
    [20, 12, 44, 14, 16]);

  const resRows = [
    { label: 'Proyectos', count: data.projects.length },
    { label: 'Tickets Registrados (TCMM + TMAS)', count: data.tickets.length + data.ticketsMas.length },
    { label: 'Presupuesto vs Real', count: data.projects.filter(p => p.budget != null).length },
    { label: 'Anteproyectos', count: data.anteproyectos.length },
    { label: 'Solicitudes', count: data.solicitudes.length },
    { label: 'Mantenimiento — Colegios al Día', count: cumplimiento.filter(c => c.pct >= 80).length },
    { label: 'Requisiciones (Insumos)', count: data.requisiciones.length },
    { label: 'Planteles Levantamiento Nacional', count: data.planteles.length },
    { label: 'Pagos Levantamiento Nacional', count: data.pagosLev.length },
    { label: 'Reportes Diarios Levantamiento Nacional', count: data.reportesLev.length },
    { label: 'NEXUS — Notas', count: data.nexusNotas.length },
    { label: 'NEXUS — Pendientes', count: data.nexusPendientes.length },
    { label: 'NEXUS — Pendientes Compartidos', count: data.nexusPendientes.filter(p => !!p.asignado_cc).length },
    { label: 'Cumplimiento Normativo — Documentos', count: data.complianceDocs.length },
    { label: 'Cumplimiento Normativo — Pendientes', count: data.compliancePendientes.length },
    { label: 'Cumplimiento Normativo — Notas', count: data.complianceNotas.length },
    { label: 'Cumplimiento Normativo — Seguimientos', count: data.complianceSeguimientos.length },
  ];
  const totalGeneral = resRows.filter(r => r.label !== 'NEXUS — Pendientes Compartidos').reduce((a, r) => a + r.count, 0);
  return { hojas, resRows, totalGeneral };
}

// ─── Diseño (mismo que renderMatrizPro de Reports.tsx) ───────────────────────
export async function construirMatriz(data: DatosMatriz, año: number, mes: number, corte: string): Promise<Uint8Array> {
  const { hojas, resRows, totalGeneral } = construirHojas(data, año, mes);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistema RCMA'; wb.created = new Date();

  const NAVY = 'FF1F4E79', NAVY2 = 'FF1F4E79', ORANGE = 'FFE87722', ZEBRA = 'FFF8FAFC', LINEA = 'FFE2E8F0';
  const relleno = (argb: string): any => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const borde: any = { top: { style: 'thin', color: { argb: LINEA } }, bottom: { style: 'thin', color: { argb: LINEA } }, left: { style: 'thin', color: { argb: LINEA } }, right: { style: 'thin', color: { argb: LINEA } } };
  const colorEstatus = (v: string): [string, string] | null => {
    const t = v.toLowerCase();
    if (/autoriz|aprob|complet|surtid|verific|sí cumple|si cumple|^cumple|entregad|^sí$|activo/.test(t)) return ['FFDCFCE7', 'FF15803D'];
    if (/cancel|rechaz|no cumple|retraso|vencid|^no$/.test(t)) return ['FFFEE2E2', 'FFB91C1C'];
    if (/pend|revisi|proceso|espera|pausad|recibid|por expirar|cotiz/.test(t)) return ['FFFEF3C7', 'FFB45309'];
    return null;
  };

  const hojaDe: Record<string, any> = {};
  ORDEN_MATRIZ.forEach(n => { hojaDe[n] = wb.addWorksheet(n, { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }] }); });

  // Encabezado institucional (mismo diseño que Ticket MAS / Solicitud de Proyecto)
  const logoTarjeta = wb.addImage({ base64: LOGO_TARJETA_B64, extension: 'png' });
  const encabezado = (ws: any, nCols: number, titulo: string, detalle: string) => {
    const n = Math.max(nCols, 6);
    ws.getRow(1).height = 30; ws.getRow(2).height = 20; ws.getRow(3).height = 4;
    for (let c = 1; c <= n; c++) {
      const fondo = c > n - 2 ? ORANGE : NAVY;
      ws.getCell(1, c).fill = relleno(fondo); ws.getCell(2, c).fill = relleno(fondo); ws.getCell(3, c).fill = relleno(ORANGE);
    }
    ws.mergeCells(1, 1, 1, n - 2); ws.mergeCells(2, 1, 2, n - 2);
    const t = ws.getCell(1, 1);
    t.value = titulo; t.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    t.alignment = { vertical: 'middle', indent: 1 };
    const s2 = ws.getCell(2, 1);
    s2.value = `${detalle}  ·  Matriz Sistema RCMA`; s2.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
    s2.alignment = { vertical: 'top', indent: 1 };
    // Logo completo: las 2 últimas columnas se ensanchan lo necesario para que quepa la tarjeta
    const logoAncho = Math.round(38 * LOGO_TARJETA_RATIO), minCol = Math.ceil((logoAncho + 24) / 6 / 2);
    for (const c of [n - 1, n]) { const col = ws.getColumn(c); if (!col.width || col.width < minCol) col.width = minCol; }
    ws.addImage(logoTarjeta, { tl: { col: n - 2 + 0.05, row: 0.15 }, ext: { width: logoAncho, height: 38 } });
    ws.headerFooter.oddFooter = '&L&8Colegios Mano Amiga — Juntos Transformando Vidas.&R&8Sistema RCMA · Pág. &P de &N';
  };

  hojas.forEach(h => {
    const ws = hojaDe[h.name] ?? wb.addWorksheet(h.name);
    const nCols = h.headers.length;
    const money = h.moneyCol === undefined ? [] : Array.isArray(h.moneyCol) ? h.moneyCol : [h.moneyCol];
    ws.properties.tabColor = { argb: NAVY2 };
    ws.columns = h.widths.map(w => ({ width: w + 2 }));
    encabezado(ws, nCols, h.title.replace(/\s+—\s+Sistema RCMA$/, ''), `Corte al ${corte}  ·  ${h.rows.length} registro${h.rows.length !== 1 ? 's' : ''}`);

    const hr = ws.getRow(4); hr.height = 26;
    h.headers.forEach((t, c) => {
      const cell = hr.getCell(c + 1);
      cell.value = t; cell.fill = relleno(NAVY2);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = { left: { style: 'thin', color: { argb: 'FF3B6A97' } }, right: { style: 'thin', color: { argb: 'FF3B6A97' } } };
    });
    const iFolio = h.headers.findIndex(x => /^folio$/i.test(x));
    const iEstatus = h.headers.findIndex(x => /^(estatus|estado|resultado|estado general|pagado)$/i.test(x));

    h.rows.forEach((row, ri) => {
      const r = ws.getRow(ri + 5); r.height = 19;
      row.forEach((val, ci) => {
        const cell = r.getCell(ci + 1);
        const esMoneda = money.includes(ci);
        cell.value = val === null || val === undefined ? '—' : val;
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
        cell.border = borde;
        cell.alignment = { vertical: 'middle', horizontal: esMoneda ? 'right' : typeof val === 'number' ? 'center' : 'left' };
        if (ri % 2 === 1) cell.fill = relleno(ZEBRA);
        if (esMoneda) cell.numFmt = '"$"#,##0.00';
        if (ci === iFolio && typeof val === 'string' && val !== '—') cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFDC2626' } };
        if (ci === iEstatus && typeof val === 'string') {
          const col = colorEstatus(val);
          if (col) { cell.fill = relleno(col[0]); cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: col[1] } }; cell.alignment = { horizontal: 'center', vertical: 'middle' }; }
        }
      });
    });

    const tr = ws.getRow(h.rows.length + 5); tr.height = 22;
    for (let c = 1; c <= nCols; c++) {
      const cell = tr.getCell(c);
      cell.fill = relleno('FFFFF3E8');
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFC2410C' } };
      cell.border = { top: { style: 'medium', color: { argb: ORANGE } } };
      cell.alignment = { vertical: 'middle', horizontal: money.includes(c - 1) ? 'right' : 'left', indent: c === 1 ? 1 : 0 };
      if (money.includes(c - 1)) {
        cell.value = h.rows.reduce((s, row) => s + (typeof row[c - 1] === 'number' ? (row[c - 1] as number) : 0), 0);
        cell.numFmt = '"$"#,##0.00';
      }
    }
    tr.getCell(1).value = `TOTAL  ·  ${h.rows.length} registro${h.rows.length !== 1 ? 's' : ''}`;
    if (nCols > 0) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: nCols } };
  });

  // Resumen ejecutivo
  const ws = hojaDe['📊 Resumen Ejecutivo'];
  ws.properties.tabColor = { argb: ORANGE };
  ws.columns = [{ width: 46 }, { width: 22 }];
  encabezado(ws, 2, 'Resumen Ejecutivo', `Corte al ${corte}`);
  const hr = ws.getRow(4); hr.height = 24;
  ([['MÓDULO', 'left'], ['TOTAL DE REGISTROS', 'right']] as [string, string][]).forEach(([t, al], i) => {
    const c = hr.getCell(i + 1); c.value = t; c.fill = relleno(NAVY2);
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.alignment = { horizontal: al, vertical: 'middle', indent: i === 0 ? 1 : 0 };
  });
  resRows.forEach((row, i) => {
    const r = ws.getRow(i + 5); r.height = 21;
    const a = r.getCell(1), b = r.getCell(2);
    a.value = row.label; b.value = row.count;
    a.font = { name: 'Calibri', size: 11, color: { argb: 'FF1E293B' } }; a.alignment = { vertical: 'middle', indent: 1 };
    b.font = { name: 'Calibri', size: 12, bold: true, color: { argb: NAVY } }; b.alignment = { horizontal: 'right', vertical: 'middle' };
    [a, b].forEach(c => { c.border = borde; if (i % 2 === 1) c.fill = relleno(ZEBRA); });
  });
  const tr = ws.getRow(resRows.length + 5); tr.height = 26;
  const ta = tr.getCell(1), tb = tr.getCell(2);
  ta.value = 'TOTAL GENERAL'; tb.value = totalGeneral;
  [ta, tb].forEach(c => { c.fill = relleno(NAVY); c.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } }; c.border = { top: { style: 'medium', color: { argb: ORANGE } } }; });
  ta.alignment = { vertical: 'middle', indent: 1 }; tb.alignment = { horizontal: 'right', vertical: 'middle' };

  return new Uint8Array(await wb.xlsx.writeBuffer());
}

// ─── OneDrive ────────────────────────────────────────────────────────────────
async function tokenGraph(): Promise<string> {
  const res = await fetch(`https://login.microsoftonline.com/${Deno.env.get('AZURE_TENANT_ID')}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials', client_id: Deno.env.get('AZURE_CLIENT_ID') ?? '',
      client_secret: Deno.env.get('AZURE_CLIENT_SECRET') ?? '', scope: 'https://graph.microsoft.com/.default',
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('No se obtuvo token de Microsoft: ' + JSON.stringify(data));
  return data.access_token;
}

/** Sube (o reemplaza si ya existe ese mes) el archivo; Graph crea las carpetas que falten */
async function subirOneDrive(ruta: string, bytes: Uint8Array): Promise<string> {
  const token = await tokenGraph();
  const path = ('Sistema RCMA Doc/' + ruta).split('/').map(encodeURIComponent).join('/');
  const base = `https://graph.microsoft.com/v1.0/users/${ONEDRIVE_USER}/drive/root:/${path}`;
  const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (bytes.length < 4 * 1024 * 1024) {
    const r = await fetch(`${base}:/content`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': tipo }, body: bytes });
    if (!r.ok) throw new Error(`OneDrive ${r.status}: ${await r.text()}`);
    return (await r.json()).webUrl ?? '';
  }
  // Más de 4 MB: sesión de carga en partes de 5 MB
  const s = await fetch(`${base}:/createUploadSession`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }),
  });
  if (!s.ok) throw new Error(`OneDrive sesión ${s.status}: ${await s.text()}`);
  const { uploadUrl } = await s.json();
  const parte = 5 * 320 * 1024 * 3;
  let ultimo: any = null;
  for (let i = 0; i < bytes.length; i += parte) {
    const trozo = bytes.subarray(i, Math.min(i + parte, bytes.length));
    const r = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Range': `bytes ${i}-${i + trozo.length - 1}/${bytes.length}` }, body: trozo });
    if (!r.ok && r.status !== 202) throw new Error(`OneDrive parte ${r.status}: ${await r.text()}`);
    ultimo = r;
  }
  return ultimo ? ((await ultimo.json().catch(() => ({}))).webUrl ?? '') : '';
}

// ─── Servidor ────────────────────────────────────────────────────────────────
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function atender(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => ({}));
  let periodo = '';
  try {
    // Permiso: secreto de pg_cron o sesión del administrador
    const secreto = req.headers.get('x-matriz-secret') ?? '';
    let permitido = false;
    if (secreto) {
      const { data } = await db.rpc('rcma_matriz_secreto_ok', { p_secreto: secreto });
      permitido = data === true;
    }
    if (!permitido) {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: u } = await db.auth.getUser(jwt);
      permitido = (u?.user?.email ?? '').toLowerCase() === ADMIN_EMAIL;
    }
    if (!permitido) return json({ error: 'Sin permiso' }, 403);

    // Mes a guardar: el pedido, o el que acaba de cerrar (hora de Monterrey)
    let año: number, mes: number;
    if (typeof body?.mes === 'string' && /^\d{4}-\d{2}$/.test(body.mes)) {
      año = Number(body.mes.slice(0, 4)); mes = Number(body.mes.slice(5, 7)) - 1;
    } else {
      const ahora = new Date(Date.now() - 6 * 3600e3);
      const ant = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 1));
      año = ant.getUTCFullYear(); mes = ant.getUTCMonth();
    }
    periodo = `${año}-${String(mes + 1).padStart(2, '0')}`;
    const corte = `${new Date(año, mes + 1, 0).getDate()} de ${MESES[mes]} de ${año}`;

    const datos = await leerDatos(db, año, mes);
    const bytes = await construirMatriz(datos, año, mes, corte);
    const nombre = `${periodo} Matriz RCMA.xlsx`;

    if (body?.muestra === true) {
      return new Response(bytes, { headers: { ...cors, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nombre}"` } });
    }

    const webUrl = await subirOneDrive(`${CARPETA_BASE}/${año}/${nombre}`, bytes);
    await db.from('matriz_mensual_log').insert({ periodo, ok: true, archivo: nombre, web_url: webUrl, kb: Math.round(bytes.length / 1024) });
    return json({ ok: true, periodo, archivo: nombre, webUrl });
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e);
    await db.from('matriz_mensual_log').insert({ periodo: periodo || null, ok: false, mensaje }).then(() => {}, () => {});
    return json({ ok: false, error: mensaje }, 500);
  }
}

if (!Deno.env.get('MATRIZ_LOCAL')) Deno.serve(atender);

// Logo de Mano Amiga sobre tarjeta blanca (encabezado institucional de la Matriz)
const LOGO_TARJETA_B64 = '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';
const LOGO_TARJETA_RATIO = 2.8286;
