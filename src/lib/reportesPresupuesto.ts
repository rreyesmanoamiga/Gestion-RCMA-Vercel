import ExcelJS from 'exceljs';
import { C, altoTabla, crearPdfInstitucional, kpisPdf, seccionPdf, tablaPdf, datosPdf, cerrarPdf } from '@/lib/pdfInstitucional';
import { bandaExcel } from '@/lib/excelInstitucional';

// ─── Colores institucionales (mismos que el resto del sistema) ────────────
const NAVY   = 'FF1F4E79';
const ORANGE = 'FFE87722';
const SKY    = 'FF5B87B5';
const GREEN  = 'FF059669';
const RED    = 'FFDC2626';
const AMBER  = 'FFD97706';
const WHITE  = 'FFFFFFFF';

export interface ProyectoReporte {
  id: string;
  name?: string;
  colegio?: string;
  territorio?: string;
  budget?: number;
  costo_real?: number | null;
  año: number;
}

const fmtMXNNum = (n: number) => `$${n.toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

function anchoColumna(header: string, valores: string[]): number {
  const masLargo = Math.max(header.length, ...valores.map(v => v.length), 0);
  return Math.min(Math.max(masLargo + 3, 10), 45);
}

// ============================================================================
// PDF EJECUTIVO — KPIs + ranking de colegios por sobrecosto, con el alcance
// (Global / por colegio, Todos los años / año específico) que se le pase.
// ============================================================================
export async function generarPDFPresupuesto(opts: {
  proyectos: ProyectoReporte[]; elaboradoPor: string; alcanceLabel: string;
}) {
  const { proyectos, elaboradoPor, alcanceLabel } = opts;
  const hoyStr = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  // Formato institucional (mismo diseño que Ticket MAS / Solicitud de Proyecto)
  const ctx = await crearPdfInstitucional({
    titulo: 'Presupuesto vs Costo Real',
    subtitulo: `Coordinación de Obras y Mantenimiento · ${alcanceLabel} · ${hoyStr}`,
    referencia: `PRES-${new Date().toISOString().slice(0, 10)}`,
  });

  const conReal = proyectos.filter(p => p.costo_real != null && p.costo_real > 0);
  const totalPresupuesto = proyectos.reduce((s, p) => s + (p.budget ?? 0), 0);
  const totalReal = conReal.reduce((s, p) => s + (p.costo_real ?? 0), 0);
  const diferencia = totalReal - totalPresupuesto;
  const sobrecostos = conReal.filter(p => (p.costo_real ?? 0) > (p.budget ?? 0)).length;
  kpisPdf(ctx, [
    { etiqueta: 'Proyectos', valor: String(proyectos.length) },
    { etiqueta: 'Presupuestado', valor: fmtMXNNum(totalPresupuesto) },
    { etiqueta: 'Costo real', valor: fmtMXNNum(totalReal) },
    { etiqueta: diferencia >= 0 ? 'Sobrecosto total' : 'Ahorro total', valor: `${diferencia >= 0 ? '+' : ''}${fmtMXNNum(diferencia)}`, color: diferencia > 0 ? C.rojo : C.verde },
    { etiqueta: 'Con sobrecosto', valor: String(sobrecostos), color: sobrecostos ? C.rojo : C.verde },
  ]);
  datosPdf(ctx, [['Alcance', alcanceLabel], ['Elaborado por', elaboradoPor], ['Proyectos con costo real', String(conReal.length)]]);

  const porColegio = new Map<string, { presupuesto: number; real: number; proyectos: number }>();
  proyectos.forEach(p => {
    const key = p.colegio ?? 'Sin colegio';
    const cur = porColegio.get(key) ?? { presupuesto: 0, real: 0, proyectos: 0 };
    cur.presupuesto += p.budget ?? 0; cur.real += p.costo_real ?? 0; cur.proyectos++;
    porColegio.set(key, cur);
  });
  const ordenados = Array.from(porColegio.entries())
    .map(([colegio, s]) => ({ colegio, ...s, diff: s.real - s.presupuesto }))
    .sort((a, b) => b.diff - a.diff);
  seccionPdf(ctx, 'Por colegio (de mayor a menor sobrecosto)', altoTabla(ordenados.length));
  tablaPdf(ctx, [
    { t: 'Colegio', w: 30 }, { t: 'Proyectos', w: 10, align: 'center' }, { t: 'Presupuesto', w: 18, align: 'right' },
    { t: 'Costo real', w: 18, align: 'right' }, { t: 'Diferencia', w: 18, align: 'right' },
  ], ordenados.map(c => [
    { v: c.colegio, bold: true }, String(c.proyectos), fmtMXNNum(c.presupuesto), fmtMXNNum(c.real),
    { v: `${c.diff >= 0 ? '+' : ''}${fmtMXNNum(c.diff)}`, bold: true, color: c.diff > 0 ? C.rojo : c.diff < 0 ? C.verde : C.muted },
  ]));

  const top = [...conReal].map(p => ({ ...p, diff: (p.costo_real ?? 0) - (p.budget ?? 0) })).filter(p => p.diff > 0)
    .sort((a, b) => b.diff - a.diff).slice(0, 15);
  if (top.length) {
    seccionPdf(ctx, `Proyectos con mayor sobrecosto (${top.length})`, altoTabla(top.length));
    tablaPdf(ctx, [
      { t: 'Proyecto', w: 36 }, { t: 'Colegio', w: 12 }, { t: 'Año', w: 7, align: 'center' }, { t: 'Presupuesto', w: 16, align: 'right' },
      { t: 'Costo real', w: 16, align: 'right' }, { t: 'Sobrecosto', w: 16, align: 'right' },
    ], top.map(p => [{ v: p.name ?? '—', bold: true }, p.colegio ?? '—', String(p.año), fmtMXNNum(p.budget ?? 0), fmtMXNNum(p.costo_real ?? 0),
      { v: `+${fmtMXNNum(p.diff)}`, bold: true, color: C.rojo }]));
  }
  cerrarPdf(ctx);
  ctx.doc.save(`Presupuesto_vs_Real_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ============================================================================
// EXCEL DE RESPALDO — Resumen por colegio + Detalle por proyecto, como
// tablas nativas de Excel (con filtros), con el alcance que se le pase.
// ============================================================================
export async function generarExcelPresupuesto(opts: { proyectos: ProyectoReporte[]; alcanceLabel: string }) {
  const { proyectos, alcanceLabel } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistema RCMA';
  wb.created = new Date();

  const generadoStr = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

  const encabezado = (ws: ExcelJS.Worksheet, titulo: string, subtitulo: string, ultimaCol: number) => {
    const colsHeader = Math.max(ultimaCol, 10);
    bandaExcel(wb, ws, colsHeader, 'Presupuesto vs Costo Real', titulo);

    ws.mergeCells(4, 1, 4, colsHeader);
    const sub = ws.getCell(4, 1);
    sub.value = subtitulo;
    sub.font = { italic: true, size: 10, color: { argb: SKY }, name: 'Calibri' };
    sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F7FA' } };
    sub.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    ws.getRow(4).height = 20;
  };

  const FILA_TABLA = 6;

  // ── Resumen por colegio ────────────────────────────────────────────────
  const wsR = wb.addWorksheet('Resumen');
  wsR.views = [{ showGridLines: false }];
  const porColegio = new Map<string, { presupuesto: number; real: number; proyectos: number }>();
  proyectos.forEach(p => {
    const key = p.colegio ?? 'Sin colegio';
    const cur = porColegio.get(key) ?? { presupuesto: 0, real: 0, proyectos: 0 };
    cur.presupuesto += p.budget ?? 0;
    cur.real += p.costo_real ?? 0;
    cur.proyectos++;
    porColegio.set(key, cur);
  });
  const filasResumen = Array.from(porColegio.entries())
    .map(([colegio, s]) => ({ colegio, ...s, diferencia: s.real - s.presupuesto }))
    .sort((a, b) => b.diferencia - a.diferencia);

  encabezado(wsR, 'RESUMEN POR COLEGIO', `Generado: ${generadoStr}   |   ${alcanceLabel}   |   ${filasResumen.length} colegios`, 6);
  wsR.addTable({
    name: 'ResumenPresupuesto', ref: `A${FILA_TABLA}`, headerRow: true,
    style: { theme: 'TableStyleMedium2', showRowStripes: true },
    columns: [
      { name: 'Colegio', filterButton: true }, { name: 'Proyectos', filterButton: true },
      { name: 'Presupuestado', filterButton: true }, { name: 'Costo Real', filterButton: true },
      { name: 'Diferencia', filterButton: true },
    ],
    rows: filasResumen.map(f => [f.colegio, f.proyectos, f.presupuesto, f.real, f.diferencia]),
  });
  for (let c = 1; c <= 5; c++) {
    const cell = wsR.getCell(FILA_TABLA, c);
    cell.font = { bold: true, size: 10, color: { argb: WHITE }, name: 'Calibri' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  }
  filasResumen.forEach((f, i) => {
    const fr = FILA_TABLA + 1 + i;
    for (let c = 1; c <= 5; c++) {
      const cell = wsR.getCell(fr, c);
      if (c >= 3) cell.numFmt = '$#,##0';
      cell.font = { size: 10, name: 'Calibri', color: { argb: c === 5 ? (f.diferencia > 0 ? RED : f.diferencia < 0 ? GREEN : '1E293B') : 'FF1E293B' }, bold: c === 5 };
    }
  });
  const anchoColegioR = anchoColumna('Colegio', filasResumen.map(f => f.colegio));
  [anchoColegioR, 12, 16, 16, 16].forEach((w, i) => { wsR.getColumn(i + 1).width = w; });

  // ── Detalle por proyecto ───────────────────────────────────────────────
  const wsD = wb.addWorksheet('Detalle');
  wsD.views = [{ showGridLines: false, state: 'frozen', ySplit: FILA_TABLA }];
  const ordenadosDetalle = [...proyectos].sort((a, b) => (a.colegio ?? '').localeCompare(b.colegio ?? '') || (b.año - a.año));
  const headersD = ['Colegio', 'Territorio', 'Año', 'Proyecto', 'Presupuesto', 'Costo Real', 'Diferencia', '% Variación'];
  encabezado(wsD, 'DETALLE POR PROYECTO', `Generado: ${generadoStr}   |   ${alcanceLabel}   |   ${ordenadosDetalle.length} proyectos`, headersD.length);
  wsD.addTable({
    name: 'DetallePresupuesto', ref: `A${FILA_TABLA}`, headerRow: true,
    style: { theme: 'TableStyleMedium2', showRowStripes: true },
    columns: headersD.map(h => ({ name: h, filterButton: true })),
    rows: ordenadosDetalle.map(p => {
      const tieneReal = p.costo_real != null && p.costo_real > 0;
      const diff = tieneReal ? (p.costo_real! - (p.budget ?? 0)) : null;
      const pct = tieneReal && p.budget ? Math.round((diff! / p.budget) * 100) : null;
      return [
        p.colegio ?? '—', p.territorio ?? '—', p.año, p.name ?? 'Sin nombre',
        p.budget ?? 0, tieneReal ? p.costo_real : null, diff, pct !== null ? `${pct}%` : '—',
      ];
    }),
  });
  for (let c = 1; c <= headersD.length; c++) {
    const cell = wsD.getCell(FILA_TABLA, c);
    cell.font = { bold: true, size: 9, color: { argb: WHITE }, name: 'Calibri' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  }
  ordenadosDetalle.forEach((p, i) => {
    const fr = FILA_TABLA + 1 + i;
    const tieneReal = p.costo_real != null && p.costo_real > 0;
    const diff = tieneReal ? (p.costo_real! - (p.budget ?? 0)) : null;
    for (let c = 1; c <= headersD.length; c++) {
      const cell = wsD.getCell(fr, c);
      if (c === 5 || c === 6 || c === 7) cell.numFmt = '$#,##0';
      cell.font = {
        size: 9, name: 'Calibri',
        color: { argb: c === 7 && diff != null ? (diff > 0 ? RED : diff < 0 ? GREEN : '1E293B') : 'FF1E293B' },
        bold: c === 7,
      };
    }
  });
  const colValoresD: Record<string, string[]> = {
    Colegio: ordenadosDetalle.map(p => p.colegio ?? '—'),
    Territorio: ordenadosDetalle.map(p => p.territorio ?? '—'),
    Proyecto: ordenadosDetalle.map(p => p.name ?? 'Sin nombre'),
  };
  const anchosD = headersD.map(h =>
    h === 'Año' ? 8 : h === 'Presupuesto' || h === 'Costo Real' || h === 'Diferencia' ? 15 : h === '% Variación' ? 12 : anchoColumna(h, colValoresD[h] ?? [])
  );
  anchosD.forEach((w, i) => { wsD.getColumn(i + 1).width = w; });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Presupuesto_vs_Real_${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
