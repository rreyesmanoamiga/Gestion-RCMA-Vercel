// ============================================================================
// Levantamiento Nacional — PDFs en formato institucional "Ejecutivo"
// (mismo diseño del Ticket MAS / Solicitud de Proyecto):
//   · Reporte General de Levantamiento
//   · Comunicado Institucional al director (el que se guarda en OneDrive)
// ============================================================================
import {
  C, colorPct, altoTabla, crearPdfInstitucional, kpisPdf, seccionPdf, tablaPdf, textoPdf, datosPdf, cerrarPdf, asegurar,
  type Celda,
} from '@/lib/pdfInstitucional';

export interface PlantelLev { id: string; colegio_clave: string; colegio_nombre: string; zona: string; asignacion: string; fase: string; fecha_inicio?: string | null; fecha_termino?: string | null }
export interface PagoLev { mes_etiqueta: string; pagado: boolean; monto_pagado: number | null; fecha_pago: string | null; factura_consecutivo: string | null; folio_factura: string | null }
export interface ComunicadoLev { plantel_id: string; fecha_emision: string; fecha_visita: string | null; director_nombre: string | null }
export interface EntregableLev { plantel_id: string; mecanica_suelos: boolean; levant_arq: boolean; levant_estructural: boolean; levant_instalaciones: boolean; levant_conjunto: boolean; acta_firmada: boolean }

export const FASES_LEV: Record<string, string> = {
  COMUNICADO: 'Comunicado', FASE1: 'Fase 1 · Campo', FASE2: 'Fase 2 · Gabinete',
  FASE3: 'Fase 3 · Revisión', FASE4: 'Fase 4 · ECO', FASE5: 'Fase 5 · Cierre',
};
const COLOR_FASE: Record<string, typeof C.verde> = { FASE5: C.verde, FASE4: C.blue, FASE3: C.ambar, FASE2: C.mid, FASE1: C.mid, COMUNICADO: C.gris };

const money = (n: number) => '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fechaCorta = (iso?: string | null) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
const fechaLarga = (iso?: string | null) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const hoyLargo = () => new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** Reporte General — Levantamiento Nacional (contrato 110-057-MANO_AMIGA) */
export async function pdfReporteGeneralLevantamiento(op: {
  planteles: PlantelLev[]; pagos: PagoLev[]; comunicados: ComunicadoLev[]; entregables: EntregableLev[];
  meses: { etiqueta: string; total: number }[]; totalContrato: number;
}): Promise<Blob> {
  const { planteles, pagos, comunicados, entregables, meses, totalContrato } = op;
  const ctx = await crearPdfInstitucional({
    titulo: 'Reporte General · Levantamiento Nacional',
    subtitulo: `Coordinación de Obras y Mantenimiento RCMA · Contrato 110-057-MANO_AMIGA · ${hoyLargo()}`,
    referencia: `LEV-GRAL-${new Date().toISOString().slice(0, 10)}`,
  });
  const totalPagado = pagos.filter(p => p.pagado).reduce((s, p) => s + (p.monto_pagado ?? 0), 0);
  const pctPagado = totalContrato ? Math.round((totalPagado / totalContrato) * 100) : 0;
  const concluidos = planteles.filter(p => p.fase === 'FASE5').length;
  kpisPdf(ctx, [
    { etiqueta: 'Planteles', valor: String(planteles.length) },
    { etiqueta: 'Concluidos (cierre)', valor: `${concluidos} de ${planteles.length}`, color: C.verde },
    { etiqueta: 'Total contrato', valor: money(totalContrato) },
    { etiqueta: 'Pagado', valor: money(totalPagado), color: C.verde },
    { etiqueta: 'Avance de pago', valor: `${pctPagado}%`, color: colorPct(pctPagado) },
  ]);

  // 1. Planteles
  const orden = [...planteles].sort((a, b) => (a.fecha_inicio ?? '9').localeCompare(b.fecha_inicio ?? '9'));
  seccionPdf(ctx, `1. Planteles (${planteles.length})`, altoTabla(orden.length));
  tablaPdf(ctx, [
    { t: 'Plantel', w: 30 }, { t: 'Territorio', w: 11 }, { t: 'Asignación', w: 14 }, { t: 'Inicio', w: 11, align: 'center' },
    { t: 'Término', w: 11, align: 'center' }, { t: 'Fase', w: 17 },
  ], orden.map(p => [
    { v: p.colegio_nombre, bold: true }, p.zona, p.asignacion, fechaCorta(p.fecha_inicio), fechaCorta(p.fecha_termino),
    { v: FASES_LEV[p.fase] ?? p.fase, bold: true, color: COLOR_FASE[p.fase] ?? C.ink },
  ]));

  // 2. Pagos
  seccionPdf(ctx, '2. Flujograma de pagos', altoTabla(meses.length + 1, 6));
  const filasPago: (Celda | string)[][] = meses.map(m => {
    const p = pagos.find(x => x.mes_etiqueta === m.etiqueta);
    const pagado = !!p?.pagado;
    return [
      { v: m.etiqueta, bold: true }, { v: money(m.total) }, p?.factura_consecutivo ?? '—', fechaCorta(p?.fecha_pago),
      { v: p?.folio_factura ? p.folio_factura.slice(0, 18) + (p.folio_factura.length > 18 ? '…' : '') : '—', color: C.muted },
      p?.monto_pagado ? { v: money(p.monto_pagado), bold: true, color: pagado ? C.verde : C.ambar } : { v: '—', color: C.gris },
      { v: pagado ? 'Pagado' : p ? 'En trámite' : 'Pendiente', bold: true, color: pagado ? C.verde : p ? C.ambar : C.gris },
    ];
  });
  filasPago.push([{ v: 'TOTAL', bold: true, color: C.navy }, { v: money(totalContrato), bold: true, color: C.navy }, '', '', '',
    { v: money(totalPagado), bold: true, color: C.verde }, { v: `${pctPagado}%`, bold: true, color: colorPct(pctPagado) }]);
  tablaPdf(ctx, [
    { t: 'Mes', w: 11 }, { t: 'Programado', w: 16, align: 'right' }, { t: 'Fact.', w: 7, align: 'center' }, { t: 'Fecha de pago', w: 13, align: 'center' },
    { t: 'Folio fiscal', w: 22 }, { t: 'Monto pagado', w: 16, align: 'right' }, { t: 'Estatus', w: 12 },
  ], filasPago, { alto: 6 });

  // 3. Comunicados
  const nombreDe = (id: string) => planteles.find(p => p.id === id)?.colegio_nombre ?? '—';
  const coms = [...comunicados].sort((a, b) => (b.fecha_emision ?? '').localeCompare(a.fecha_emision ?? ''));
  seccionPdf(ctx, `3. Comunicados enviados (${coms.length})`, altoTabla(coms.length));
  tablaPdf(ctx, [{ t: 'Plantel', w: 30 }, { t: 'Director(a)', w: 34 }, { t: 'Emisión', w: 12, align: 'center' }, { t: 'Visita', w: 12, align: 'center' }],
    coms.map(c => [{ v: nombreDe(c.plantel_id), bold: true }, c.director_nombre ?? '—', fechaCorta(c.fecha_emision), { v: fechaCorta(c.fecha_visita), bold: true, color: C.navy }]));

  // 4. Entregables
  const si = (b?: boolean): Celda => (b ? { v: 'Sí', bold: true, color: C.verde } : { v: '—', color: C.gris });
  seccionPdf(ctx, '4. Estatus de entregables por plantel', altoTabla(orden.length));
  tablaPdf(ctx, [
    { t: 'Plantel', w: 28 }, { t: 'Mecánica', w: 8, align: 'center' }, { t: 'Arq.', w: 7, align: 'center' }, { t: 'Estruct.', w: 8, align: 'center' },
    { t: 'Instal.', w: 8, align: 'center' }, { t: 'Conjunto', w: 8, align: 'center' }, { t: 'Acta', w: 7, align: 'center' }, { t: 'Fase', w: 16 },
  ], orden.map(p => {
    const e = entregables.find(x => x.plantel_id === p.id);
    return [{ v: p.colegio_nombre, bold: true }, si(e?.mecanica_suelos), si(e?.levant_arq), si(e?.levant_estructural),
      si(e?.levant_instalaciones), si(e?.levant_conjunto), si(e?.acta_firmada),
      { v: FASES_LEV[p.fase] ?? p.fase, bold: true, color: COLOR_FASE[p.fase] ?? C.ink }];
  }));

  cerrarPdf(ctx);
  return ctx.doc.output('blob') as Blob;
}

/** Comunicado Institucional al director — mismo contenido que la vista previa HTML */
export async function pdfComunicadoLevantamiento(op: {
  colegio: string; director: string; fecha_emision: string; fecha_visita: string | null;
}): Promise<Blob> {
  const ctx = await crearPdfInstitucional({
    titulo: 'Comunicado Institucional',
    subtitulo: 'Levantamientos y Estudios Técnicos · Levantamiento Nacional',
    referencia: `Comunicado · Levantamiento Nacional · ${op.colegio}`,
  });
  const { doc, W, M } = ctx;
  kpisPdf(ctx, [
    { etiqueta: 'Plantel', valor: op.colegio.replace(/^Mano Amiga /, 'MA ') },
    { etiqueta: 'Dirigido a', valor: op.director || '—' },
    { etiqueta: 'Fecha de emisión', valor: fechaLarga(op.fecha_emision) },
    { etiqueta: 'Fecha de ingreso', valor: op.fecha_visita ? fechaLarga(op.fecha_visita) : 'Por confirmar', color: C.orange },
  ]);

  seccionPdf(ctx, 'Asunto: Inicio de proyectos de levantamientos y estudios');
  textoPdf(ctx, `Estimado/a ${op.director || ''}:`, { tam: 9.5 });
  textoPdf(ctx, `Por medio del presente, el Departamento de Coordinación de Obras y Mantenimiento RCMA tiene el placer de informarle sobre el inicio de un importante proyecto de levantamientos y estudios técnicos en las instalaciones de ${op.colegio}.`, { tam: 9.5 });
  textoPdf(ctx, 'Este proyecto es fundamental para el desarrollo de futuras iniciativas de mejora y mantenimiento de nuestra infraestructura a nivel institucional.', { tam: 9.5 });

  seccionPdf(ctx, 'Detalles de la visita');
  datosPdf(ctx, [
    ['Proveedor a cargo', 'Navarro y Cal y Mayor Asociados S.A. de C.V.'],
    ['Fecha de ingreso', op.fecha_visita ? fechaLarga(op.fecha_visita) : 'Por confirmar'],
    ['Plantel', op.colegio],
  ]);

  // Alcance: numeración en círculos naranjas, a dos columnas
  seccionPdf(ctx, 'Alcance de los trabajos a realizar');
  const alcance = ['Estudio de Mecánica de Suelos', 'Levantamientos Arquitectónicos', 'Levantamientos Estructurales',
    'Levantamientos de Instalaciones (Eléctricas, Hidráulicas, Sanitarias, etc.)', 'Levantamiento de Planta de Conjunto'];
  const colW = (W - 2 * M) / 2;
  asegurar(ctx, 30);
  alcance.forEach((t, i) => {
    const x = M + 3 + (i % 2) * colW, y = ctx.y + Math.floor(i / 2) * 8;
    doc.setFillColor(C.orange[0], C.orange[1], C.orange[2]); doc.circle(x + 2.2, y + 2.2, 2.2, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
    doc.text(String(i + 1), x + 2.2, y + 3.2, { align: 'center' });
    doc.setTextColor(C.ink[0], C.ink[1], C.ink[2]); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text(doc.splitTextToSize(t, colW - 12), x + 7, y + 3.2);
  });
  ctx.y += Math.ceil(alcance.length / 2) * 8 + 3;

  seccionPdf(ctx, 'Contacto del proveedor');
  textoPdf(ctx, 'El equipo de Navarro y Cal y Mayor Asociados estará coordinado por la siguiente persona, quien será el contacto directo para cualquier asunto operativo o logístico relacionado con su visita:', { tam: 9.5 });
  tablaPdf(ctx, [{ t: 'Rol', w: 18 }, { t: 'Nombre', w: 22 }, { t: 'Correo', w: 34 }, { t: 'Teléfono', w: 16 }],
    [['Líder de Proyecto', { v: 'Arq. Fátima Vázquez', bold: true }, 'fvazquez@navarrocym.com.mx', '(55) 5182 1276']]);

  textoPdf(ctx, 'Agradecemos de antemano todas las facilidades y el apoyo que se brinden al equipo de trabajo para asegurar el desarrollo eficiente de estas labores, minimizando cualquier posible afectación a las actividades cotidianas del colegio/clínica.', { tam: 9.5 });
  textoPdf(ctx, 'Quedamos a su disposición para cualquier duda o aclaración.', { tam: 9.5 });

  asegurar(ctx, 30);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(C.ink[0], C.ink[1], C.ink[2]);
  doc.text('Atentamente,', M + 2, ctx.y + 4);
  doc.setDrawColor(C.gris[0], C.gris[1], C.gris[2]); doc.setLineWidth(0.3); doc.line(M + 2, ctx.y + 18, M + 72, ctx.y + 18);
  doc.setFont('helvetica', 'bold'); doc.setTextColor(C.navy[0], C.navy[1], C.navy[2]); doc.setFontSize(10);
  doc.text('Ing. Ricardo Joanathan Reyes Medina', M + 2, ctx.y + 23);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(C.muted[0], C.muted[1], C.muted[2]); doc.setFontSize(8.5);
  doc.text('Coordinador de Obras y Mantenimiento RCMA', M + 2, ctx.y + 27);
  ctx.y += 32;

  cerrarPdf(ctx);
  return ctx.doc.output('blob') as Blob;
}
