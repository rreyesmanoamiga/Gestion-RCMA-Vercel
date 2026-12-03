// ============================================================================
// Formato institucional "Ejecutivo" para los PDF que el sistema genera con
// jsPDF — el mismo diseño del Ticket MAS y la Solicitud de Proyecto
// (src/lib/formatoInstitucional.ts):
//   · Franja azul con corte azul medio y naranja, logo en tarjeta blanca
//   · Tarjetas de indicadores (KPI) que montan sobre la franja
//   · Secciones con encabezado gris y barra naranja a la izquierda
//   · Pie azul con "Colegios Mano Amiga — Juntos Transformando Vidas."
// Todos los reportes PDF usan estas piezas para verse iguales.
// ============================================================================
import type { jsPDF } from 'jspdf';
import { LOGO_MANO_AMIGA, PIE_INSTITUCIONAL } from '@/lib/formatoInstitucional';

export type RGB = [number, number, number];
export const C = {
  navy: [31, 78, 121] as RGB,      // #1F4E79
  mid: [36, 89, 138] as RGB,       // #24598A
  blue: [91, 135, 181] as RGB,     // #5B87B5
  orange: [232, 119, 34] as RGB,   // #E87722
  rojo: [220, 38, 38] as RGB,      // #DC2626
  verde: [22, 163, 74] as RGB,     // #16A34A
  ambar: [217, 119, 6] as RGB,     // #D97706
  ink: [30, 41, 59] as RGB,        // #1E293B
  muted: [100, 116, 139] as RGB,   // #64748B
  linea: [226, 232, 240] as RGB,   // #E2E8F0
  fondo: [241, 245, 249] as RGB,   // #F1F5F9
  gris: [148, 163, 184] as RGB,    // #94A3B8
};
/** Color del semáforo para un porcentaje (≥80 verde · ≥50 ámbar · <50 rojo) */
export const colorPct = (p: number): RGB => (p >= 80 ? C.verde : p >= 50 ? C.ambar : C.rojo);

export interface Ctx {
  doc: jsPDF; W: number; H: number; M: number; y: number;
  referencia: string; orientacion: 'p' | 'l';
  seccion?: string; // título de la sección en curso (para repetirlo si la tabla brinca de hoja)
}
export interface LogoAliado { img: string; formato: 'PNG' | 'JPEG'; proporcion: number }
export interface KpiPdf { etiqueta: string; valor: string; color?: RGB; folio?: boolean }

const fill = (d: jsPDF, c: RGB) => d.setFillColor(c[0], c[1], c[2]);
const draw = (d: jsPDF, c: RGB) => d.setDrawColor(c[0], c[1], c[2]);
const ink = (d: jsPDF, c: RGB) => d.setTextColor(c[0], c[1], c[2]);

/** Crea el documento con la franja institucional en la primera página */
export async function crearPdfInstitucional(op: {
  titulo: string; subtitulo?: string; referencia: string; orientacion?: 'p' | 'l';
  /** Logo de una institución aliada (p. ej. la ORS) en su propia tarjeta, junto al de Mano Amiga */
  logoAliado?: LogoAliado;
}): Promise<Ctx> {
  const { jsPDF: JsPDF } = await import('jspdf');
  const orientacion = op.orientacion ?? 'p';
  const doc = new JsPDF({ unit: 'mm', format: 'letter', orientation: orientacion });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const ctx: Ctx = { doc, W, H, M: 14, y: 0, referencia: op.referencia, orientacion };
  banda(ctx, op.titulo, op.subtitulo ?? '', op.logoAliado);
  return ctx;
}

/** Franja azul con corte azul medio / naranja y logo en tarjeta blanca */
function banda(ctx: Ctx, titulo: string, subtitulo: string, aliado?: LogoAliado) {
  const { doc, W, M } = ctx;
  const h = 34;
  fill(doc, C.navy); doc.rect(0, 0, W, h, 'F');
  // Cortes diagonales (como el degradado a 115° del formato HTML)
  const x1 = W * 0.62, x2 = W * 0.76, inc = 10;
  const poly = (pts: [number, number][]) => doc.lines(
    pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], 'F', true);
  fill(doc, C.mid); poly([[x1 + inc, 0], [x2 + inc, 0], [x2, h], [x1, h]]);
  fill(doc, C.orange); poly([[x2 + inc, 0], [W, 0], [W, h], [x2, h]]);
  // Tarjetas de logos (Mano Amiga a la derecha; aliado a su izquierda)
  const lw = 40, lh = lw * 128 / 420, lx = W - M - lw - 6, ly = 6;
  const ah = lh + 1, aw = ah * (aliado?.proporcion ?? 1), ax = lx - 3 - (aw + 6);
  const limite = (aliado ? Math.min(x1, ax) : x1) - M - 4;
  // Textos
  ink(doc, [203, 213, 225]); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5);
  doc.text('R E D   D E   C O L E G I O S   M A N O   A M I G A', M, 9);
  ink(doc, [255, 255, 255]); doc.setFontSize(15);
  doc.text(titulo, M, 17, { maxWidth: limite });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); ink(doc, [226, 232, 240]);
  if (subtitulo) doc.text(doc.splitTextToSize(subtitulo, limite).slice(0, 2), M, 23);
  // Logo en tarjeta blanca
  fill(doc, [255, 255, 255]); doc.roundedRect(lx, ly, lw + 6, lh + 5, 2.5, 2.5, 'F');
  try { doc.addImage(LOGO_MANO_AMIGA, 'PNG', lx + 3, ly + 2.5, lw, lh); } catch { /* sin logo */ }
  if (aliado) {
    fill(doc, [255, 255, 255]); doc.roundedRect(ax, ly, aw + 6, lh + 5, 2.5, 2.5, 'F');
    try { doc.addImage(aliado.img, aliado.formato, ax + 3, ly + 2, aw, ah); } catch { /* sin logo */ }
  }
  ctx.y = h;
}

/** Tarjetas KPI que montan sobre la franja (como en el Ticket MAS) */
export function kpisPdf(ctx: Ctx, kpis: KpiPdf[]) {
  const { doc, W, M } = ctx;
  const gap = 3.5, n = kpis.length, w = (W - 2 * M - gap * (n - 1)) / n, h = 15, y = ctx.y - 4;
  kpis.forEach((k, i) => {
    const x = M + i * (w + gap);
    fill(doc, [226, 232, 240]); doc.roundedRect(x + 0.4, y + 0.6, w, h, 2, 2, 'F'); // sombra
    fill(doc, [255, 255, 255]); doc.roundedRect(x, y, w, h, 2, 2, 'F');
    fill(doc, i === 1 ? C.orange : C.navy); doc.rect(x + 2, y, w - 4, 0.9, 'F');
    ink(doc, C.muted); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8);
    doc.text(k.etiqueta.toUpperCase(), x + 3.5, y + 5.2, { maxWidth: w - 6 });
    // El valor va en una sola línea: si no cabe, se reduce la letra
    ink(doc, k.folio ? C.rojo : (k.color ?? C.navy));
    let tam = 11.5; doc.setFontSize(tam);
    while (tam > 7 && doc.getTextWidth(k.valor) > w - 6) { tam -= 0.5; doc.setFontSize(tam); }
    doc.text(k.valor, x + 3.5, y + 11.8);
  });
  ctx.y = y + h + 5;
}

/** Salto de página si no cabe `alto` (mm) */
export function asegurar(ctx: Ctx, alto: number): boolean {
  if (ctx.y + alto <= ctx.H - 16) return false;
  ctx.doc.addPage('letter', ctx.orientacion);
  ctx.y = 14;
  return true;
}

/** Alto aproximado (mm) de una tabla de n renglones — para decidir saltos de página */
export const altoTabla = (n: number, alto = 6.4) => 6.4 + n * alto + 4;

function barraSeccion(ctx: Ctx, titulo: string) {
  const { doc, W, M } = ctx;
  fill(doc, C.fondo); doc.roundedRect(M, ctx.y, W - 2 * M, 7, 1.5, 1.5, 'F');
  fill(doc, C.orange); doc.rect(M, ctx.y, 1.3, 7, 'F');
  ink(doc, C.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
  doc.text(titulo.toUpperCase(), M + 4, ctx.y + 4.8);
  ctx.y += 8.5;
}

/** Encabezado de sección: gris con barra naranja a la izquierda.
 *  altoContenido (mm): si la sección completa cabe en una hoja nueva pero no en lo que queda,
 *  se pasa entera a la siguiente hoja; si no, al menos baja con el encabezado y unos renglones. */
export function seccionPdf(ctx: Ctx, titulo: string, altoContenido?: number) {
  const disponible = ctx.H - 16 - ctx.y, hojaNueva = ctx.H - 16 - 14;
  const total = 8.5 + (altoContenido ?? 0);
  if (altoContenido && total > disponible && total <= hojaNueva) asegurar(ctx, ctx.H);
  else asegurar(ctx, 32);
  ctx.seccion = titulo;
  barraSeccion(ctx, titulo);
}

/** Bloque de datos (etiqueta pequeña gris + valor), en N columnas */
export function datosPdf(ctx: Ctx, pares: [string, string][], columnas = 3) {
  const { doc, W, M } = ctx;
  const w = (W - 2 * M) / columnas;
  for (let i = 0; i < pares.length; i += columnas) {
    asegurar(ctx, 10);
    pares.slice(i, i + columnas).forEach(([k, v], j) => {
      const x = M + 3 + j * w;
      ink(doc, C.muted); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8);
      doc.text(k.toUpperCase(), x, ctx.y + 3);
      ink(doc, C.ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
      doc.text(v || '—', x, ctx.y + 7.4, { maxWidth: w - 5 });
    });
    ctx.y += 10;
  }
  ctx.y += 1.5;
}

/** Párrafo normal */
export function textoPdf(ctx: Ctx, texto: string, op: { tam?: number; color?: RGB; italic?: boolean } = {}) {
  const { doc, W, M } = ctx;
  doc.setFont('helvetica', op.italic ? 'italic' : 'normal'); doc.setFontSize(op.tam ?? 8.5); ink(doc, op.color ?? C.ink);
  const lineas = doc.splitTextToSize(texto, W - 2 * M - 4) as string[];
  lineas.forEach(l => { asegurar(ctx, 5); doc.text(l, M + 2, ctx.y + 3.5); ctx.y += 4.2; });
  ctx.y += 1.5;
}

export interface Columna { t: string; w: number; align?: 'left' | 'right' | 'center' }
export interface Celda { v: string; color?: RGB; bold?: boolean; barra?: { pct: number; color: RGB } }
/** Tabla con encabezado (se repite al saltar de página) y renglones alternados */
export function tablaPdf(ctx: Ctx, columnas: Columna[], filas: (Celda | string)[][], op: { alto?: number; tam?: number; ajustar?: boolean; grupo?: number } = {}) {
  // grupo: renglones que forman un bloque (mismo sombreado, no se separan entre hojas)
  const { doc, W, M } = ctx;
  const ancho = W - 2 * M, total = columnas.reduce((s, c) => s + c.w, 0);
  const ws = columnas.map(c => (c.w / total) * ancho);
  const rhBase = op.alto ?? 6.4, tam = op.tam ?? 7.6;
  const encabezado = () => {
    ink(doc, C.muted); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.2);
    let x = M;
    columnas.forEach((c, i) => {
      const tx = c.align === 'right' ? x + ws[i] - 2 : c.align === 'center' ? x + ws[i] / 2 : x + 2;
      doc.text(c.t.toUpperCase(), tx, ctx.y + 4, { align: c.align ?? 'left' });
      x += ws[i];
    });
    draw(doc, C.linea); doc.setLineWidth(0.3); doc.line(M, ctx.y + 5.8, M + ancho, ctx.y + 5.8);
    ctx.y += 6.4;
  };
  encabezado();
  const interlinea = tam * 0.42;
  filas.forEach((fila, r) => {
    // Con ajustar, el texto largo baja de renglón y la fila crece
    doc.setFontSize(tam);
    const lineas = fila.map((cel, i) => {
      const c: Celda = typeof cel === 'string' ? { v: cel } : cel;
      if (c.barra) return [''];
      doc.setFont('helvetica', c.bold ? 'bold' : 'normal');
      const l = doc.splitTextToSize(c.v ?? '', ws[i] - 3) as string[];
      return op.ajustar ? l : [l[0] ?? ''];
    });
    const n = Math.max(1, ...lineas.map(l => l.length));
    const rh = n === 1 ? rhBase : n * interlinea + 2.6;
    const g = op.grupo ?? 1;
    const alto = g > 1 && r % g === 0 ? rh * g : rh;
    if (asegurar(ctx, alto)) { if (ctx.seccion) barraSeccion(ctx, `${ctx.seccion} (continuación)`); encabezado(); }
    if (Math.floor(r / g) % 2 === 1) { fill(doc, [248, 250, 252]); doc.rect(M, ctx.y, ancho, rh, 'F'); }
    let x = M;
    fila.forEach((cel, i) => {
      const c: Celda = typeof cel === 'string' ? { v: cel } : cel;
      const col = columnas[i];
      if (c.barra) {
        const bw = ws[i] - 4, by = ctx.y + rh / 2 - 1.1;
        fill(doc, [232, 237, 242]); doc.roundedRect(x + 2, by, bw, 2.2, 1.1, 1.1, 'F');
        if (c.barra.pct > 0) { fill(doc, c.barra.color); doc.roundedRect(x + 2, by, Math.max(2.2, bw * Math.min(100, c.barra.pct) / 100), 2.2, 1.1, 1.1, 'F'); }
      } else {
        ink(doc, c.color ?? C.ink); doc.setFont('helvetica', c.bold ? 'bold' : 'normal'); doc.setFontSize(tam);
        const tx = col.align === 'right' ? x + ws[i] - 2 : col.align === 'center' ? x + ws[i] / 2 : x + 2;
        const y0 = n === 1 ? ctx.y + rh / 2 + 1.2 : ctx.y + 1.3 + interlinea * 0.85;
        lineas[i].forEach((t, k) => doc.text(String(t), tx, y0 + k * interlinea, { align: col.align ?? 'left' }));
      }
      x += ws[i];
    });
    if ((r + 1) % g === 0) { draw(doc, [226, 232, 240]); doc.setLineWidth(0.2); doc.line(M, ctx.y + rh, M + ancho, ctx.y + rh); }
    ctx.y += rh;
  });
  ctx.y += 4;
}

/** Firmas (línea punteada como el formato HTML) */
export function firmasPdf(ctx: Ctx, firmas: { nombre: string; puesto: string }[]) {
  asegurar(ctx, 30);
  const { doc, W, M } = ctx;
  const gap = 5, w = (W - 2 * M - gap * (firmas.length - 1)) / firmas.length, y = ctx.y + 2;
  firmas.forEach((f, i) => {
    const x = M + i * (w + gap);
    draw(doc, [203, 213, 225]); doc.setLineWidth(0.3); (doc as any).setLineDashPattern([1, 1], 0);
    doc.roundedRect(x, y, w, 24, 2, 2, 'S'); (doc as any).setLineDashPattern([], 0);
    draw(doc, C.gris); doc.line(x + 6, y + 15, x + w - 6, y + 15);
    ink(doc, C.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.8);
    doc.text(f.nombre, x + w / 2, y + 19, { align: 'center', maxWidth: w - 4 });
    ink(doc, C.muted); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
    doc.text(f.puesto, x + w / 2, y + 22.2, { align: 'center', maxWidth: w - 4 });
  });
  ctx.y = y + 28;
}

/** Pie azul en todas las páginas + número de página */
export function cerrarPdf(ctx: Ctx) {
  pieInstitucionalPdf(ctx.doc, ctx.referencia, 0, ctx.M);
}

/** Pie azul institucional para un documento jsPDF ya armado (omite las primeras `omitir` hojas, p. ej. portadas) */
export function pieInstitucionalPdf(doc: jsPDF, referencia: string, omitir = 0, M = 14) {
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    if (p <= omitir) continue;
    doc.setPage(p);
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    fill(doc, C.navy); doc.rect(0, H - 9, W, 9, 'F');
    doc.setFont('helvetica', 'italic'); doc.setFontSize(7); ink(doc, [255, 255, 255]);
    doc.text(PIE_INSTITUCIONAL, M, H - 3.6);
    doc.setFont('helvetica', 'normal'); ink(doc, [203, 213, 225]);
    doc.text(`${referencia} · Sistema RCMA · Pág. ${p} de ${n}`, W - M, H - 3.6, { align: 'right' });
  }
}

/** Franja institucional en la hoja actual de un documento jsPDF ya creado. Devuelve el alto de la franja (mm). */
export function bandaPdf(doc: jsPDF, titulo: string, subtitulo = '', M = 14): number {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const ctx: Ctx = { doc, W, H, M, y: 0, referencia: '', orientacion: W > H ? 'l' : 'p' };
  banda(ctx, titulo, subtitulo);
  return ctx.y;
}
