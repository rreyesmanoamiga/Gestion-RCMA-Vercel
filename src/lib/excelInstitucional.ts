// ============================================================================
// Formato institucional "Ejecutivo" para los Excel del sistema (exceljs):
// franja azul con título blanco, línea naranja, logo y encabezados de tabla
// azules — mismo lenguaje visual del Ticket MAS y la Solicitud de Proyecto.
// ============================================================================
import type ExcelJS from 'exceljs';
import { LOGO_MANO_AMIGA, PIE_INSTITUCIONAL } from '@/lib/formatoInstitucional';

export const XL = {
  navy: 'FF1F4E79', mid: 'FF24598A', orange: 'FFE87722', blue: 'FF5B87B5',
  fondo: 'FFF1F5F9', alterno: 'FFF8FAFC', linea: 'FFE2E8F0', ink: 'FF1E293B', muted: 'FF64748B',
  verde: 'FF16A34A', ambar: 'FFD97706', rojo: 'FFDC2626', gris: 'FF94A3B8',
  verdeSuave: 'FFDCFCE7', ambarSuave: 'FFFEF3C7', rojoSuave: 'FFFEE2E2', grisSuave: 'FFF1F5F9',
};
const solido = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

/** Encabezado: filas 1-2 franja azul (título/subtítulo), fila 3 línea naranja, logo a la derecha. Devuelve la fila donde empieza la tabla. */
export function encabezadoExcel(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, titulo: string, subtitulo: string, columnas: number): number {
  const n = Math.max(columnas, 8);
  ws.views = [{ showGridLines: false }];
  ws.pageSetup = { ...ws.pageSetup, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.getRow(1).height = 30; ws.getRow(2).height = 20; ws.getRow(3).height = 4; ws.getRow(4).height = 8;
  for (let c = 1; c <= n; c++) {
    ws.getCell(1, c).fill = solido(c > n - 2 ? XL.orange : XL.navy);
    ws.getCell(2, c).fill = solido(c > n - 2 ? XL.orange : XL.navy);
    ws.getCell(3, c).fill = solido(XL.orange);
  }
  ws.mergeCells(1, 1, 1, n - 2); ws.mergeCells(2, 1, 2, n - 2);
  const t = ws.getCell(1, 1);
  t.value = titulo; t.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  t.alignment = { vertical: 'middle', indent: 1 };
  const s = ws.getCell(2, 1);
  s.value = subtitulo; s.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
  s.alignment = { vertical: 'top', indent: 1 };
  try {
    const id = wb.addImage({ base64: LOGO_MANO_AMIGA, extension: 'png' });
    ws.addImage(id, { tl: { col: n - 2 + 0.1, row: 0.15 }, ext: { width: 118, height: 36 } });
  } catch { /* sin logo */ }
  ws.headerFooter.oddFooter = `&L&8${PIE_INSTITUCIONAL}&R&8Sistema RCMA · Pág. &P de &N`;
  return 5;
}

/** Tabla con encabezado azul, renglones alternados y filtro. Devuelve la fila siguiente a la tabla. */
export function tablaExcel(ws: ExcelJS.Worksheet, fila: number, columnas: { t: string; w: number }[], datos: (string | number | null)[][],
  estilo?: (celda: ExcelJS.Cell, r: number, c: number) => void): number {
  columnas.forEach((col, i) => {
    ws.getColumn(i + 1).width = Math.max(ws.getColumn(i + 1).width ?? 0, col.w);
    const h = ws.getCell(fila, i + 1);
    h.value = col.t.toUpperCase(); h.fill = solido(XL.navy);
    h.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    h.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  ws.getRow(fila).height = 22;
  datos.forEach((d, r) => {
    const row = ws.getRow(fila + 1 + r);
    d.forEach((v, c) => {
      const cel = row.getCell(c + 1);
      cel.value = v as ExcelJS.CellValue;
      cel.font = { name: 'Calibri', size: 10, color: { argb: XL.ink } };
      cel.alignment = { vertical: 'middle', wrapText: true };
      cel.border = { bottom: { style: 'thin', color: { argb: XL.linea } } };
      if (r % 2 === 1) cel.fill = solido(XL.alterno);
      estilo?.(cel, r, c);
    });
  });
  ws.autoFilter = { from: { row: fila, column: 1 }, to: { row: fila + datos.length, column: columnas.length } };
  ws.views = [{ showGridLines: false, state: 'frozen', ySplit: fila }];
  return fila + datos.length + 2;
}

/** Descarga el libro en el navegador */
export async function descargarExcel(wb: ExcelJS.Workbook, nombre: string) {
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export { solido as rellenoExcel };
