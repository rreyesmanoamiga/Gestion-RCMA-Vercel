// ============================================================================
// Reportes de Vigencias de Cumplimiento (CN) — modelo "Descarga masiva":
// un registro por colegio × concepto con Vigente Sí / Por expirar / No.
//   · Sin dato  = el compliance no lo reporta (gris)
//   · No aplica = excepción del catálogo y el compliance no lo reporta
// Formato institucional "Ejecutivo" (igual al Ticket MAS / Solicitud).
// ============================================================================
import {
  C, colorPct, altoTabla, crearPdfInstitucional, kpisPdf, seccionPdf, tablaPdf, textoPdf, datosPdf, cerrarPdf,
  type Celda as CeldaPdf,
} from '@/lib/pdfInstitucional';
import { COLEGIOS } from '@/lib/colegios';
import { LOGO_ORS, LOGO_ORS_PROPORCION } from '@/lib/logoOrs';

const ORS = { img: LOGO_ORS, formato: 'JPEG' as const, proporcion: LOGO_ORS_PROPORCION };
import { encabezadoExcel, tablaExcel, descargarExcel, rellenoExcel, XL } from '@/lib/excelInstitucional';

export type EstadoCelda = 'vig' | 'exp' | 'nov' | 'sd' | 'na';
export interface ConceptoV { id: string; nombre: string; materia: string; secciones?: string[] | null }
export interface DocV { colegio: string; tipo_documento: string; vigente: string; vigente_hasta: string | null; estado?: string }
export interface CargaV { archivo?: string; fecha_corte?: string | null; created_at?: string }
export interface Conteo { vig: number; exp: number; nov: number; sd: number; na: number }
export interface FilaColegio { colegio: string; territorio: string; t: Conteo; base: number; pct: number }
export interface DatosVigencias {
  conceptos: ConceptoV[];
  colegios: { colegio: string; territorio: string }[];
  celda: (colegio: string, conceptoId: string) => { s: EstadoCelda; d?: DocV };
  filas: FilaColegio[];
  total: Conteo & { base: number; pct: number };
}

const vacio = (): Conteo => ({ vig: 0, exp: 0, nov: 0, sd: 0, na: 0 });
const estadoDe = (v: string): EstadoCelda => (v === 'Si' ? 'vig' : v === 'Por expirar' ? 'exp' : 'nov');
const pctDe = (t: Conteo) => { const b = t.vig + t.exp + t.nov; return b ? Math.round(((t.vig + t.exp) / b) * 100) : 0; };
export const COLEGIOS_MA = COLEGIOS.filter(c => c.colegio.startsWith('MA '));

/** Misma lógica que la pantalla de Vigencias (CumplimientoVigencias.tsx) */
export function calcularVigencias(conceptos: ConceptoV[], docs: DocV[], excepciones: { colegio: string; concepto_id: string }[],
  colegios = COLEGIOS_MA.map(c => ({ colegio: c.colegio, territorio: c.territorio }))): DatosVigencias {
  const porDoc = new Map(docs.map(d => [`${d.colegio}|${d.tipo_documento}`, d]));
  const exc = new Set(excepciones.map(e => `${e.colegio}|${e.concepto_id}`));
  const celda = (col: string, cid: string) => {
    const c = conceptos.find(x => x.id === cid)!;
    const d = porDoc.get(`${col}|${c.nombre}`);
    return d ? { s: estadoDe(d.vigente), d } : { s: (exc.has(`${col}|${cid}`) ? 'na' : 'sd') as EstadoCelda };
  };
  const filas = colegios.map(col => {
    const t = vacio();
    conceptos.forEach(c => { t[celda(col.colegio, c.id).s]++; });
    return { ...col, t, base: t.vig + t.exp + t.nov, pct: pctDe(t) };
  }).sort((a, b) => a.pct - b.pct || a.colegio.localeCompare(b.colegio));
  const total = filas.reduce((a, f) => { (Object.keys(a) as (keyof Conteo)[]).forEach(k => { a[k] += f.t[k]; }); return a; }, vacio());
  return { conceptos, colegios, celda, filas, total: { ...total, base: total.vig + total.exp + total.nov, pct: pctDe(total) } };
}

const fechaMx = (iso?: string | null) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const hoyMx = () => new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' });
const nombreColegio = (cod: string) => cod.replace(/^MA /, '');

function porMateria(datos: DatosVigencias, colegios: string[]) {
  const m = new Map<string, Conteo>();
  for (const c of datos.conceptos) {
    const t = m.get(c.materia) ?? vacio();
    colegios.forEach(col => { t[datos.celda(col, c.id).s]++; });
    m.set(c.materia, t);
  }
  return [...m.entries()].map(([materia, t]) => ({ materia, t, pct: pctDe(t) }));
}
// ── Secciones del portal del compliance (Generales / Requisitos) ──
// Tres conceptos están en ambas secciones: cuentan en las dos, pero una sola vez en el total.
export const SECCIONES_PORTAL = ['Generales', 'Requisitos', 'Otros'] as const;
export const enSeccion = (c: ConceptoV, s: string) => (s === 'Otros' ? !c.secciones?.length : !!c.secciones?.includes(s));
export const etiquetaSeccion = (c: ConceptoV) => (c.secciones?.length ? c.secciones.join(' y ') : 'Otros');
const ordenSeccion = (c: ConceptoV) => (c.secciones?.[0] === 'Generales' ? 0 : c.secciones?.length ? 1 : 2);
const nombreSeccion = (s: string) => (s === 'Otros' ? 'Otros (solo sistema)' : s);
function porSeccion(datos: DatosVigencias, colegios: string[]) {
  return SECCIONES_PORTAL.map(s => {
    const cs = datos.conceptos.filter(c => enSeccion(c, s));
    const t = vacio();
    cs.forEach(c => colegios.forEach(col => { t[datos.celda(col, c.id).s]++; }));
    return { seccion: `${nombreSeccion(s)} (${cs.length})`, n: cs.length, t, pct: pctDe(t) };
  }).filter(x => x.n > 0);
}
/** Agrupa nombres por sección: "GENERALES: a · b" / "REQUISITOS: c" */
function listaPorSeccion(items: { c: ConceptoV; txt: string }[]) {
  return SECCIONES_PORTAL.map(s => {
    const xs = items.filter(i => (s === 'Otros' ? !i.c.secciones?.length : i.c.secciones?.[0] === s));
    return xs.length ? `${nombreSeccion(s).toUpperCase()}: ${xs.map(i => i.txt).join(' · ')}` : '';
  }).filter(Boolean).join('\n');
}
const filaSeccionCompacta = (m: { seccion: string; t: Conteo; pct: number }): (CeldaPdf | string)[] => {
  const base = m.t.vig + m.t.exp + m.t.nov;
  return [{ v: m.seccion, bold: true }, { v: String(m.t.vig), color: C.verde }, { v: String(m.t.exp), color: C.ambar },
    { v: String(m.t.nov), color: C.rojo }, { v: String(m.t.sd), color: C.gris },
    base ? { v: '', barra: { pct: m.pct, color: colorPct(m.pct) } } : { v: 'sin dato en el compliance', color: C.gris },
    base ? { v: `${m.pct}%`, bold: true, color: colorPct(m.pct) } : { v: '—', color: C.gris }];
};
const NOTA_SECCIONES = 'Secciones del portal del compliance. Autorización / Nombramiento del Director, CCT y Estudio de Factibilidad Educativa aparecen en ambas.';

const filaConteo = (nombre: string, t: Conteo, pct: number, extra: string[] = []): (CeldaPdf | string)[] => t.vig + t.exp + t.nov === 0 ? [
  { v: nombre, bold: true }, ...extra, '0', '0', '0', { v: String(t.sd), color: C.gris },
  { v: 'sin dato en el compliance', color: C.gris }, { v: '—', color: C.gris },
] : [
  { v: nombre, bold: true }, ...extra,
  { v: String(t.vig), color: C.verde }, { v: String(t.exp), color: C.ambar }, { v: String(t.nov), color: C.rojo },
  { v: String(t.sd), color: C.gris },
  { v: '', barra: { pct, color: colorPct(pct) } }, { v: `${pct}%`, bold: true, color: colorPct(pct) },
];
const COLS_CONTEO = [
  { t: 'Vigentes', w: 9, align: 'center' as const }, { t: 'Por expirar', w: 10, align: 'center' as const },
  { t: 'No vigentes', w: 10, align: 'center' as const }, { t: 'Sin dato', w: 8, align: 'center' as const },
  { t: 'Avance', w: 18 }, { t: '%', w: 7, align: 'right' as const },
];

/** Reporte General de Vigencias (todos los colegios) */
export async function generarPDFVigenciasGeneral(datos: DatosVigencias, carga?: CargaV | null, alcance = 'Nivel nacional') {
  const corte = fechaMx(carga?.fecha_corte);
  const ctx = await crearPdfInstitucional({
    titulo: 'Reporte General de Vigencias',
    subtitulo: `Cumplimiento Normativo · ${alcance} · Corte del compliance: ${corte} · Emitido el ${hoyMx()}`,
    referencia: `CN-VIG-${(carga?.fecha_corte ?? '').slice(0, 10) || 'sin-corte'}`,
  });
  const T = datos.total;
  kpisPdf(ctx, [
    { etiqueta: 'Cumplimiento global', valor: `${T.pct}%`, color: colorPct(T.pct) },
    { etiqueta: 'Vigentes', valor: String(T.vig), color: C.verde },
    { etiqueta: 'Por expirar', valor: String(T.exp), color: C.ambar },
    { etiqueta: 'No vigentes', valor: String(T.nov), color: C.rojo },
    { etiqueta: 'Colegios', valor: String(datos.filas.length) },
  ]);
  textoPdf(ctx, `Cumplimiento = (Vigentes + Por expirar) ÷ documentos con dato en el compliance. "Sin dato" (${T.sd}) y "No aplica" (${T.na}) no cuentan. Archivo: ${carga?.archivo ?? '—'}.`, { tam: 7.2, color: C.muted, italic: true });

  seccionPdf(ctx, 'Cumplimiento por colegio (de menor a mayor)');
  tablaPdf(ctx, [{ t: 'Colegio', w: 22 }, { t: 'Territorio', w: 11 }, ...COLS_CONTEO],
    datos.filas.map(f => filaConteo(nombreColegio(f.colegio), f.t, f.pct, [f.territorio])));

  const secs = porSeccion(datos, datos.filas.map(f => f.colegio));
  seccionPdf(ctx, 'Cumplimiento por sección del portal', altoTabla(secs.length) + 6);
  tablaPdf(ctx, [{ t: 'Sección', w: 33 }, ...COLS_CONTEO], secs.map(m => filaConteo(m.seccion, m.t, m.pct)));
  textoPdf(ctx, NOTA_SECCIONES, { tam: 7, color: C.muted, italic: true });

  seccionPdf(ctx, 'Cumplimiento por materia', altoTabla(new Set(datos.conceptos.map(c => c.materia)).size));
  tablaPdf(ctx, [{ t: 'Materia', w: 33 }, ...COLS_CONTEO],
    porMateria(datos, datos.filas.map(f => f.colegio)).sort((a, b) => a.pct - b.pct).map(m => filaConteo(m.materia, m.t, m.pct)));

  const porExpirar: { col: string; con: string; sec: string; hasta: string | null }[] = [];
  const noVig = new Map<string, string[]>();
  for (const f of datos.filas) for (const c of datos.conceptos) {
    const x = datos.celda(f.colegio, c.id);
    if (x.s === 'exp') porExpirar.push({ col: f.colegio, con: c.nombre, sec: etiquetaSeccion(c), hasta: x.d?.vigente_hasta ?? null });
    if (x.s === 'nov') noVig.set(c.nombre, [...(noVig.get(c.nombre) ?? []), nombreColegio(f.colegio)]);
  }
  if (porExpirar.length) {
    seccionPdf(ctx, `Documentos por expirar (${porExpirar.length})`, altoTabla(porExpirar.length));
    tablaPdf(ctx, [{ t: 'Vence', w: 10 }, { t: 'Colegio', w: 10 }, { t: 'Documento', w: 50 }, { t: 'Sección', w: 15 }],
      porExpirar.sort((a, b) => (a.hasta ?? '9').localeCompare(b.hasta ?? '9'))
        .map(p => [{ v: fechaMx(p.hasta), bold: true, color: C.ambar }, nombreColegio(p.col), p.con, { v: p.sec, color: C.muted }]));
  }
  if (noVig.size) {
    seccionPdf(ctx, 'Documentos no vigentes — en cuántos colegios');
    tablaPdf(ctx, [{ t: 'Documento', w: 40 }, { t: 'Colegios', w: 7, align: 'center' }, { t: 'Cuáles', w: 53 }],
      [...noVig.entries()].sort((a, b) => b[1].length - a[1].length)
        .map(([con, cols]) => [con, { v: String(cols.length), bold: true, color: C.rojo }, cols.join(', ')]), { tam: 7, ajustar: true });
  }
  cerrarPdf(ctx);
  ctx.doc.save(`Reporte_General_Vigencias_CN_${carga?.fecha_corte ?? 'corte'}.pdf`);
  return ctx.doc;
}

/** Reporte de Vigencias de un colegio */
export async function generarPDFVigenciasColegio(datos: DatosVigencias, colegio: string, carga?: CargaV | null) {
  const f = datos.filas.find(x => x.colegio === colegio);
  if (!f) throw new Error(`Sin datos de ${colegio}`);
  const ctx = await crearPdfInstitucional({
    titulo: `Vigencias · ${nombreColegio(colegio)}`,
    subtitulo: `Cumplimiento Normativo · Corte del compliance: ${fechaMx(carga?.fecha_corte)} · Emitido el ${hoyMx()}`,
    referencia: `CN-VIG-${colegio.replace(/\s+/g, '')}`,
  });
  kpisPdf(ctx, [
    { etiqueta: 'Cumplimiento', valor: `${f.pct}%`, color: colorPct(f.pct) },
    { etiqueta: 'Vigentes', valor: String(f.t.vig), color: C.verde },
    { etiqueta: 'Por expirar', valor: String(f.t.exp), color: C.ambar },
    { etiqueta: 'No vigentes', valor: String(f.t.nov), color: C.rojo },
    { etiqueta: 'Sin dato', valor: String(f.t.sd), color: C.gris },
  ]);
  datosPdf(ctx, [['Colegio', colegio], ['Territorio', f.territorio], ['Lugar en la Red', `${datos.filas.length - datos.filas.indexOf(f)} de ${datos.filas.length}`]]);
  const ETQ: Record<EstadoCelda, [string, typeof C.verde]> = {
    vig: ['Vigente', C.verde], exp: ['Por expirar', C.ambar], nov: ['No vigente', C.rojo], sd: ['Sin dato', C.gris], na: ['No aplica', C.gris],
  };
  const orden: Record<EstadoCelda, number> = { nov: 0, exp: 1, sd: 2, vig: 3, na: 4 };
  for (const m of [...new Set(datos.conceptos.map(c => c.materia))]) {
    const items = datos.conceptos.filter(c => c.materia === m).map(c => ({ c, x: datos.celda(colegio, c.id) }))
      .sort((a, b) => orden[a.x.s] - orden[b.x.s]);
    seccionPdf(ctx, m, altoTabla(items.length));
    tablaPdf(ctx, [{ t: 'Documento', w: 58 }, { t: 'Estado', w: 14 }, { t: 'Vigente hasta', w: 13 }],
      items.map(({ c, x }) => [c.nombre, { v: ETQ[x.s][0], bold: true, color: ETQ[x.s][1] }, fechaMx(x.d?.vigente_hasta)]));
  }
  // Concentrado al final: lo que hay que atender
  const todos = datos.conceptos.map(c => ({ c, x: datos.celda(colegio, c.id) }));
  const noVig = todos.filter(i => i.x.s === 'nov');
  const porExp = todos.filter(i => i.x.s === 'exp')
    .sort((a, b) => (a.x.d?.vigente_hasta ?? '9').localeCompare(b.x.d?.vigente_hasta ?? '9'));
  seccionPdf(ctx, `Concentrado · No vigentes (${noVig.length})`, altoTabla(noVig.length, 6.4));
  if (noVig.length) tablaPdf(ctx, [{ t: 'Documento', w: 52 }, { t: 'Materia', w: 20 }, { t: 'Vigente hasta', w: 13 }],
    noVig.map(({ c, x }) => [{ v: c.nombre, bold: true }, c.materia, { v: fechaMx(x.d?.vigente_hasta), color: C.rojo }]));
  else textoPdf(ctx, 'Sin documentos no vigentes.', { color: C.muted, italic: true });
  seccionPdf(ctx, `Concentrado · Por expirar (${porExp.length})`, altoTabla(porExp.length, 6.4));
  if (porExp.length) tablaPdf(ctx, [{ t: 'Documento', w: 52 }, { t: 'Materia', w: 20 }, { t: 'Vence', w: 13 }],
    porExp.map(({ c, x }) => [{ v: c.nombre, bold: true }, c.materia, { v: fechaMx(x.d?.vigente_hasta), bold: true, color: C.ambar }]));
  else textoPdf(ctx, 'Sin documentos por expirar.', { color: C.muted, italic: true });
  cerrarPdf(ctx);
  ctx.doc.save(`Vigencias_CN_${colegio.replace(/\s+/g, '_')}_${carga?.fecha_corte ?? ''}.pdf`);
  return ctx.doc;
}

/** Seguimiento de Vigencias Compliance — versión compacta para la mesa de seguimiento con la ORS-SER */
export async function generarPDFSeguimientoCompliance(datos: DatosVigencias, carga?: CargaV | null, alcance = 'Nivel nacional') {
  const corte = fechaMx(carga?.fecha_corte);
  const ctx = await crearPdfInstitucional({
    titulo: 'Seguimiento de Vigencias Compliance',
    subtitulo: `Mesa de seguimiento Mano Amiga · ORS-SER · ${alcance} · Corte: ${corte} · Emitido el ${hoyMx()}`,
    logoAliado: ORS,
    referencia: `CN-SEG-${(carga?.fecha_corte ?? '').slice(0, 10) || 'sin-corte'}`,
    orientacion: 'l',
  });
  // Totales solo con los conceptos del portal (sin "Otros")
  const T = vacio();
  datos.filas.forEach(f => datos.conceptos.filter(c => c.secciones?.length).forEach(c => { T[datos.celda(f.colegio, c.id).s]++; }));
  const Tpct = pctDe(T);
  kpisPdf(ctx, [
    { etiqueta: 'Cumplimiento global', valor: `${Tpct}%`, color: colorPct(Tpct) },
    { etiqueta: 'Vigentes', valor: String(T.vig), color: C.verde },
    { etiqueta: 'Por expirar', valor: String(T.exp), color: C.ambar },
    { etiqueta: 'No vigentes', valor: String(T.nov), color: C.rojo },
    { etiqueta: 'Sin dato', valor: String(T.sd), color: C.gris },
    { etiqueta: 'Colegios', valor: String(datos.filas.length) },
  ]);

  // Solo las secciones del portal (Generales / Requisitos); "Otros" no va en este reporte
  const SECS = ['Generales', 'Requisitos'] as const;
  const delPortal = datos.conceptos.filter(c => c.secciones?.length);
  const ordenTerr = (t: string) => (t === 'MEXICO' ? 0 : t === 'NORTE' ? 1 : 2);
  const detalle = [...datos.filas]
    .sort((a, b) => ordenTerr(a.territorio) - ordenTerr(b.territorio) || a.pct - b.pct || a.colegio.localeCompare(b.colegio))
    .map(f => {
      const nov: { c: ConceptoV; txt: string }[] = [], exp: { c: ConceptoV; con: string; hasta: string | null }[] = [];
      const porSec = SECS.map(sx => {
        const t = vacio(); const prox: { con: string; hasta: string | null }[] = [];
        delPortal.filter(c => enSeccion(c, sx)).forEach(c => {
          const x = datos.celda(f.colegio, c.id); t[x.s]++;
          if (x.s === 'exp') prox.push({ con: c.nombre, hasta: x.d?.vigente_hasta ?? null });
        });
        prox.sort((a, b) => (a.hasta ?? '9').localeCompare(b.hasta ?? '9'));
        return { sx, t, base: t.vig + t.exp + t.nov, pct: pctDe(t), prox };
      });
      for (const c of delPortal) {
        const x = datos.celda(f.colegio, c.id);
        if (x.s === 'nov') nov.push({ c, txt: c.nombre });
        if (x.s === 'exp') exp.push({ c, con: c.nombre, hasta: x.d?.vigente_hasta ?? null });
      }
      return { f, nov, exp, porSec };
    });

  seccionPdf(ctx, 'Avance por sección del portal', altoTabla(2, 5.2));
  tablaPdf(ctx, [
    { t: 'Sección', w: 22 }, { t: 'Vig.', w: 6, align: 'center' }, { t: 'Por exp.', w: 7, align: 'center' },
    { t: 'No vig.', w: 7, align: 'center' }, { t: 'S/D', w: 6, align: 'center' }, { t: 'Avance', w: 40 }, { t: '%', w: 6, align: 'right' },
  ], porSeccion(datos, datos.filas.map(f => f.colegio)).filter(x => !x.seccion.startsWith('Otros')).map(filaSeccionCompacta), { alto: 5.2, tam: 7 });

  seccionPdf(ctx, 'Avance por colegio · Territorio México y luego Norte (de menor a mayor)');
  tablaPdf(ctx, [
    { t: 'Colegio', w: 8 }, { t: 'Territorio', w: 8 }, { t: 'Sección', w: 10 },
    { t: 'Vig.', w: 5, align: 'center' }, { t: 'Por exp.', w: 6, align: 'center' }, { t: 'No vig.', w: 6, align: 'center' }, { t: 'S/D', w: 5, align: 'center' },
    { t: 'Avance', w: 15 }, { t: '%', w: 5, align: 'right' }, { t: 'Próximo vencimiento', w: 32 },
  ], detalle.flatMap(({ f, porSec }) => porSec.map((p, i) => [
    i === 0 ? { v: nombreColegio(f.colegio), bold: true } : '', i === 0 ? f.territorio : '',
    { v: p.sx, bold: true, color: C.navy },
    { v: String(p.t.vig), color: C.verde }, { v: String(p.t.exp), color: C.ambar }, { v: String(p.t.nov), color: C.rojo }, { v: String(p.t.sd), color: C.gris },
    p.base ? { v: '', barra: { pct: p.pct, color: colorPct(p.pct) } } : { v: 'sin dato', color: C.gris },
    p.base ? { v: `${p.pct}%`, bold: true, color: colorPct(p.pct) } : { v: '—', color: C.gris },
    p.prox[0] ? { v: `${fechaMx(p.prox[0].hasta)} · ${p.prox[0].con}${p.prox.length > 1 ? ` (+${p.prox.length - 1})` : ''}`, color: C.ambar } : { v: '—', color: C.gris },
  ] as (CeldaPdf | string)[])), { alto: 5, tam: 6.8, grupo: 2 });

  // Concentrado al final
  const conPend = detalle.filter(d => d.nov.length || d.exp.length);
  const nNov = detalle.reduce((n, d) => n + d.nov.length, 0), nExp = detalle.reduce((n, d) => n + d.exp.length, 0);
  seccionPdf(ctx, `Concentrado · No vigentes (${nNov}) y por expirar (${nExp}) por colegio`);
  tablaPdf(ctx, [{ t: 'Colegio', w: 8 }, { t: 'No vigentes', w: 56 }, { t: 'Por expirar (vence)', w: 36 }],
    conPend.map(({ f, nov, exp }) => [
      { v: `${nombreColegio(f.colegio)}\n${f.pct}%`, bold: true, color: colorPct(f.pct) },
      { v: nov.length ? listaPorSeccion(nov) : '—', color: nov.length ? C.ink : C.gris },
      { v: exp.length ? listaPorSeccion(exp.map(e => ({ c: e.c, txt: `${e.con} (${fechaMx(e.hasta)})` }))) : '—', color: exp.length ? C.ambar : C.gris },
    ]), { tam: 6.6, ajustar: true });
  cerrarPdf(ctx);
  ctx.doc.save(`Seguimiento_Vigencias_Compliance_${carga?.fecha_corte ?? 'corte'}.pdf`);
  return ctx.doc;
}

/** Seguimiento de Vigencias Compliance por colegio — una hoja compacta para la mesa con la ORS-SER.
 *  `datos` debe traer todos los colegios (para el lugar en la Red). */
export async function generarPDFSeguimientoColegio(datos: DatosVigencias, colegio: string, carga?: CargaV | null) {
  const f = datos.filas.find(x => x.colegio === colegio);
  if (!f) throw new Error(`Sin datos de ${colegio}`);
  const ctx = await crearPdfInstitucional({
    titulo: `Seguimiento de Vigencias · ${nombreColegio(colegio)}`,
    subtitulo: `Mesa de seguimiento Mano Amiga · ORS-SER · Corte del compliance: ${fechaMx(carga?.fecha_corte)} · Emitido el ${hoyMx()}`,
    logoAliado: ORS,
    referencia: `CN-SEG-${colegio.replace(/\s+/g, '')}`,
  });
  kpisPdf(ctx, [
    { etiqueta: 'Cumplimiento', valor: f.base ? `${f.pct}%` : '—', color: colorPct(f.pct) },
    { etiqueta: 'Vigentes', valor: String(f.t.vig), color: C.verde },
    { etiqueta: 'Por expirar', valor: String(f.t.exp), color: C.ambar },
    { etiqueta: 'No vigentes', valor: String(f.t.nov), color: C.rojo },
    { etiqueta: 'Sin dato', valor: String(f.t.sd), color: C.gris },
  ]);
  const red = datos.total;
  datosPdf(ctx, [
    ['Colegio', colegio], ['Territorio', f.territorio],
    ['Lugar en la Red', `${datos.filas.length - datos.filas.indexOf(f)} de ${datos.filas.length}`],
    ['Promedio de la Red', `${red.pct}%`],
  ], 4);

  // Avance por materia del colegio
  seccionPdf(ctx, 'Avance por materia', altoTabla(new Set(datos.conceptos.map(c => c.materia)).size, 5.2));
  tablaPdf(ctx, [
    { t: 'Materia', w: 24 }, { t: 'Vig.', w: 6, align: 'center' }, { t: 'Por exp.', w: 7, align: 'center' },
    { t: 'No vig.', w: 7, align: 'center' }, { t: 'S/D', w: 6, align: 'center' }, { t: 'Avance', w: 30 }, { t: '%', w: 7, align: 'right' },
  ], porMateria(datos, [colegio]).map(m => {
    const base = m.t.vig + m.t.exp + m.t.nov;
    return [{ v: m.materia, bold: true }, { v: String(m.t.vig), color: C.verde }, { v: String(m.t.exp), color: C.ambar },
      { v: String(m.t.nov), color: C.rojo }, { v: String(m.t.sd), color: C.gris },
      base ? { v: '', barra: { pct: m.pct, color: colorPct(m.pct) } } : { v: 'sin dato en el compliance', color: C.gris },
      base ? { v: `${m.pct}%`, bold: true, color: colorPct(m.pct) } : { v: '—', color: C.gris }];
  }), { alto: 5.2, tam: 7 });

  // Concentrado al final
  const todos = datos.conceptos.map(c => ({ c, x: datos.celda(colegio, c.id) }));
  const noVig = todos.filter(i => i.x.s === 'nov');
  const porExp = todos.filter(i => i.x.s === 'exp')
    .sort((a, b) => (a.x.d?.vigente_hasta ?? '9').localeCompare(b.x.d?.vigente_hasta ?? '9'));
  seccionPdf(ctx, `Concentrado · No vigentes (${noVig.length})`, altoTabla(noVig.length, 5.2));
  if (noVig.length) tablaPdf(ctx, [{ t: 'Documento', w: 56 }, { t: 'Materia', w: 22 }, { t: 'Vigente hasta', w: 12 }],
    noVig.map(({ c, x }) => [{ v: c.nombre, bold: true }, c.materia, { v: fechaMx(x.d?.vigente_hasta), color: C.rojo }]), { alto: 5.2, tam: 7 });
  else textoPdf(ctx, 'Sin documentos no vigentes.', { color: C.muted, italic: true });
  seccionPdf(ctx, `Concentrado · Por expirar (${porExp.length})`, altoTabla(porExp.length, 5.2));
  if (porExp.length) tablaPdf(ctx, [{ t: 'Documento', w: 56 }, { t: 'Materia', w: 22 }, { t: 'Vence', w: 12 }],
    porExp.map(({ c, x }) => [{ v: c.nombre, bold: true }, c.materia, { v: fechaMx(x.d?.vigente_hasta), bold: true, color: C.ambar }]), { alto: 5.2, tam: 7 });
  else textoPdf(ctx, 'Sin documentos por expirar.', { color: C.muted, italic: true });
  const vig = todos.filter(i => i.x.s === 'vig')
    .sort((a, b) => (a.x.d?.vigente_hasta ?? '9').localeCompare(b.x.d?.vigente_hasta ?? '9'));
  seccionPdf(ctx, `Concentrado · Vigentes (${vig.length})`, altoTabla(vig.length, 5.2));
  if (vig.length) tablaPdf(ctx, [{ t: 'Documento', w: 56 }, { t: 'Materia', w: 22 }, { t: 'Vigente hasta', w: 12 }],
    vig.map(({ c, x }) => [{ v: c.nombre, bold: true }, c.materia, { v: x.d?.vigente_hasta ? fechaMx(x.d.vigente_hasta) : 'Sin vencimiento', color: C.verde }]), { alto: 5.2, tam: 7 });
  else textoPdf(ctx, 'Sin documentos vigentes.', { color: C.muted, italic: true });
  cerrarPdf(ctx);
  ctx.doc.save(`Seguimiento_Vigencias_Compliance_${colegio.replace(/\s+/g, '_')}_${carga?.fecha_corte ?? ''}.pdf`);
  return ctx.doc;
}

const ETIQUETA: Record<EstadoCelda, string> = { vig: 'Vigente', exp: 'Por expirar', nov: 'No vigente', sd: 'Sin dato', na: 'No aplica' };
const TONO: Record<EstadoCelda, [string, string]> = {
  vig: [XL.verdeSuave, XL.verde], exp: [XL.ambarSuave, XL.ambar], nov: [XL.rojoSuave, XL.rojo], sd: [XL.grisSuave, XL.gris], na: ['FFFFFFFF', XL.gris],
};

/** Excel de respaldo: Resumen por colegio, Matriz colegio × documento y Detalle */
export async function generarExcelVigencias(datos: DatosVigencias, carga?: CargaV | null, alcance = 'Nivel nacional') {
  const mod: any = await import('exceljs'); const ExcelJS = mod.default ?? mod;
  const wb = new ExcelJS.Workbook(); wb.creator = 'Sistema RCMA'; wb.created = new Date();
  const sub = `${alcance} · Corte del compliance: ${fechaMx(carga?.fecha_corte)} · Emitido el ${hoyMx()}`;
  const colorPctXl = (p: number) => (p >= 80 ? XL.verde : p >= 50 ? XL.ambar : XL.rojo);

  // Resumen
  const wsR = wb.addWorksheet('Resumen');
  let f = encabezadoExcel(wb, wsR, 'Vigencias de Cumplimiento — Resumen por colegio', sub, 9);
  const filasR = datos.filas.map(x => [x.colegio, x.territorio, x.t.vig, x.t.exp, x.t.nov, x.t.sd, x.t.na, x.base, x.base ? x.pct / 100 : null]);
  const T = datos.total;
  filasR.push(['TOTAL', '', T.vig, T.exp, T.nov, T.sd, T.na, T.base, T.base ? T.pct / 100 : null]);
  tablaExcel(wsR, f, [
    { t: 'Colegio', w: 14 }, { t: 'Territorio', w: 12 }, { t: 'Vigentes', w: 11 }, { t: 'Por expirar', w: 12 },
    { t: 'No vigentes', w: 12 }, { t: 'Sin dato', w: 10 }, { t: 'No aplica', w: 11 }, { t: 'Con dato', w: 11 }, { t: 'Cumplimiento', w: 14 },
  ], filasR, (cel, r, c) => {
    if (c >= 2) cel.alignment = { horizontal: 'center', vertical: 'middle' };
    if (c === 2) cel.font = { ...cel.font, color: { argb: XL.verde } };
    if (c === 3) cel.font = { ...cel.font, color: { argb: XL.ambar } };
    if (c === 4) cel.font = { ...cel.font, color: { argb: XL.rojo } };
    if (c >= 5 && c <= 6) cel.font = { ...cel.font, color: { argb: XL.gris } };
    if (c === 8) { cel.numFmt = '0%'; const v = Number(cel.value ?? 0) * 100; cel.font = { ...cel.font, bold: true, color: { argb: colorPctXl(v) } }; }
    if (r === filasR.length - 1) { cel.fill = rellenoExcel(XL.fondo); cel.font = { ...cel.font, bold: true }; }
  });
  wsR.getCell(f + filasR.length + 2, 1).value = 'Cumplimiento = (Vigentes + Por expirar) ÷ documentos con dato en el compliance. "Sin dato" y "No aplica" no cuentan.';
  wsR.getCell(f + filasR.length + 2, 1).font = { italic: true, size: 9, color: { argb: XL.muted } };

  // Matriz
  const wsM = wb.addWorksheet('Matriz');
  const cols = datos.filas.map(x => x.colegio).sort();
  f = encabezadoExcel(wb, wsM, 'Vigencias de Cumplimiento — Matriz', sub, cols.length + 3);
  tablaExcel(wsM, f, [{ t: 'Sección', w: 14 }, { t: 'Materia', w: 18 }, { t: 'Documento', w: 46 }, ...cols.map(c => ({ t: nombreColegio(c), w: 7 }))],
    [...datos.conceptos].sort((a, b) => ordenSeccion(a) - ordenSeccion(b)).map(c => [etiquetaSeccion(c), c.materia, c.nombre, ...cols.map(col => ETIQUETA[datos.celda(col, c.id).s])]),
    (cel, r, c) => {
      if (c < 3) return;
      const k = (Object.keys(ETIQUETA) as EstadoCelda[]).find(e => ETIQUETA[e] === cel.value) ?? 'sd';
      cel.fill = rellenoExcel(TONO[k][0]); cel.font = { name: 'Calibri', size: 8, bold: true, color: { argb: TONO[k][1] } };
      cel.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
  wsM.views = [{ showGridLines: false, state: 'frozen', ySplit: f, xSplit: 3 }];

  // Detalle
  const wsD = wb.addWorksheet('Detalle');
  f = encabezadoExcel(wb, wsD, 'Vigencias de Cumplimiento — Detalle', sub, 8);
  const det: (string | null)[][] = [];
  for (const x of [...datos.filas].sort((a, b) => a.colegio.localeCompare(b.colegio)))
    for (const c of datos.conceptos) {
      const k = datos.celda(x.colegio, c.id);
      det.push([x.colegio, x.territorio, etiquetaSeccion(c), c.materia, c.nombre, ETIQUETA[k.s], fechaMx(k.d?.vigente_hasta), k.d?.estado ?? '']);
    }
  tablaExcel(wsD, f, [
    { t: 'Colegio', w: 12 }, { t: 'Territorio', w: 12 }, { t: 'Sección', w: 14 }, { t: 'Materia', w: 18 }, { t: 'Documento', w: 50 },
    { t: 'Vigencia', w: 13 }, { t: 'Vigente hasta', w: 14 }, { t: 'Estado en compliance', w: 18 },
  ], det, (cel, _r, c) => {
    if (c === 5) {
      const k = (Object.keys(ETIQUETA) as EstadoCelda[]).find(e => ETIQUETA[e] === cel.value) ?? 'sd';
      cel.font = { name: 'Calibri', size: 10, bold: true, color: { argb: TONO[k][1] } };
    }
    if (c >= 5) cel.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  await descargarExcel(wb, `Vigencias_CN_${carga?.fecha_corte ?? 'corte'}.xlsx`);
}
