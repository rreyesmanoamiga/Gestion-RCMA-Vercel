// ============================================================================
// PDF de un pendiente (NEXUS y Seguimiento de Cumplimiento Normativo) en
// formato institucional "Ejecutivo" (mismo diseño que Ticket MAS / Solicitud).
// ============================================================================
import { C, crearPdfInstitucional, kpisPdf, seccionPdf, datosPdf, textoPdf, cerrarPdf, asegurar } from '@/lib/pdfInstitucional';

export interface PendientePdf {
  titulo: string; descripcion?: string | null; tipo?: string | null; prioridad: string; estatus: string;
  asignado_nombre?: string | null; colegio?: string | null; territorio?: string | null; proyecto_nombre?: string | null;
  fecha_limite?: string | null; completado_at?: string | null; created_at?: string | null;
  origen_asunto?: string | null; origen_fecha?: string | null;
}
export interface ComentarioPdf { autor_nombre: string | null; contenido: string; created_at: string }

const PRIO: Record<string, [string, typeof C.rojo]> = { urgente: ['Urgente', C.rojo], alta: ['Alta', C.orange], normal: ['Normal', C.blue], baja: ['Baja', C.gris] };
const EST: Record<string, [string, typeof C.rojo]> = { pendiente: ['Pendiente', C.ambar], en_proceso: ['En proceso', C.blue], completado: ['Completado', C.verde], cancelado: ['Cancelado', C.gris] };
const fecha = (iso?: string | null) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export async function pdfPendiente(p: PendientePdf, comentarios: ComentarioPdf[], op: { modulo: string; archivo: string }) {
  const ctx = await crearPdfInstitucional({
    titulo: p.titulo,
    subtitulo: `${op.modulo} · Pendiente · Generado el ${new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    referencia: op.modulo,
  });
  const [pl, pc] = PRIO[p.prioridad] ?? [p.prioridad, C.ink];
  const [el, ec] = EST[p.estatus] ?? [p.estatus, C.ink];
  kpisPdf(ctx, [
    { etiqueta: 'Estatus', valor: el, color: ec },
    { etiqueta: 'Prioridad', valor: pl, color: pc },
    { etiqueta: 'Fecha límite', valor: fecha(p.fecha_limite), color: p.fecha_limite ? C.orange : C.gris },
    { etiqueta: p.completado_at ? 'Completado' : 'Comentarios', valor: p.completado_at ? fecha(p.completado_at) : String(comentarios.length), color: p.completado_at ? C.verde : C.navy },
  ]);
  seccionPdf(ctx, 'Datos del pendiente');
  const pares: [string, string][] = [['Responsable', p.asignado_nombre || '—'], ['Tipo', p.tipo === 'compartido' ? 'Compartido' : 'Personal'], ['Creado', fecha(p.created_at)]];
  if (p.colegio || p.territorio) pares.push(['Territorio / Colegio', [p.territorio, p.colegio].filter(Boolean).join(' · ')]);
  if (p.proyecto_nombre) pares.push(['Proyecto', p.proyecto_nombre]);
  if (p.origen_asunto) pares.push(['Origen (minuta)', `${p.origen_asunto}${p.origen_fecha ? ' · ' + fecha(p.origen_fecha) : ''}`]);
  datosPdf(ctx, pares);
  if (p.descripcion) { seccionPdf(ctx, 'Descripción'); textoPdf(ctx, p.descripcion, { tam: 9 }); }

  if (comentarios.length) {
    seccionPdf(ctx, `Historial de comentarios (${comentarios.length})`);
    const { doc, W, M } = ctx;
    comentarios.forEach((c, i) => {
      doc.setFontSize(8.5);
      const lineas = doc.splitTextToSize(c.contenido, W - 2 * M - 10) as string[];
      const alto = 8 + lineas.length * 4;
      asegurar(ctx, alto + 2);
      if (i % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(M, ctx.y, W - 2 * M, alto, 'F'); }
      doc.setFillColor(C.orange[0], C.orange[1], C.orange[2]); doc.rect(M, ctx.y, 0.9, alto, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(C.navy[0], C.navy[1], C.navy[2]);
      doc.text(c.autor_nombre || '—', M + 4, ctx.y + 4.5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(C.muted[0], C.muted[1], C.muted[2]);
      doc.text(fechaHora(c.created_at), W - M - 3, ctx.y + 4.5, { align: 'right' });
      doc.setFontSize(8.5); doc.setTextColor(C.ink[0], C.ink[1], C.ink[2]);
      doc.text(lineas, M + 4, ctx.y + 9);
      ctx.y += alto + 1.5;
    });
  }
  cerrarPdf(ctx);
  ctx.doc.save(op.archivo);
}
