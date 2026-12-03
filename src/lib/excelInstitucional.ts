// ============================================================================
// Formato institucional "Ejecutivo" para los Excel del sistema (exceljs):
// franja azul con título blanco, línea naranja, logo y encabezados de tabla
// azules — mismo lenguaje visual del Ticket MAS y la Solicitud de Proyecto.
// ============================================================================
import type ExcelJS from 'exceljs';
import { PIE_INSTITUCIONAL } from '@/lib/formatoInstitucional';
import { LOGO_TARJETA, LOGO_TARJETA_PROPORCION } from '@/lib/logoTarjeta';

export const XL = {
  navy: 'FF1F4E79', mid: 'FF24598A', orange: 'FFE87722', blue: 'FF5B87B5',
  fondo: 'FFF1F5F9', alterno: 'FFF8FAFC', linea: 'FFE2E8F0', ink: 'FF1E293B', muted: 'FF64748B',
  verde: 'FF16A34A', ambar: 'FFD97706', rojo: 'FFDC2626', gris: 'FF94A3B8',
  verdeSuave: 'FFDCFCE7', ambarSuave: 'FFFEF3C7', rojoSuave: 'FFFEE2E2', grisSuave: 'FFF1F5F9',
};
const solido = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

const LOGO_ALTO = 38, LOGO_ANCHO = Math.round(38 * LOGO_TARJETA_PROPORCION);
/** Cuántas columnas finales ocupa la tarjeta del logo (mínimo 2) para que quede completa dentro de la hoja
 *  y del área de impresión; si ni así cabe, ensancha la última. Ancho en caracteres ≈ píxeles / 7. */
function columnasLogo(ws: ExcelJS.Worksheet, n: number): number {
  const necesario = LOGO_ANCHO + 24; // holgura: Excel y LibreOffice miden distinto el ancho de columna
  let k = 0, px = 0;
  while (k < n - 1 && (k < 2 || px < necesario)) {
    const col = ws.getColumn(n - k);
    if (!col.width) col.width = 9; // ancho fijo: así una tabla posterior no la angosta y no recorta el logo
    px += col.width * 6; k++;
  }
  if (px < necesario) { const col = ws.getColumn(n); col.width = (col.width ?? 9) + Math.ceil((necesario - px) / 6); }
  return k;
}
/** Logo (tarjeta blanca) sobre las k columnas naranjas del final de la franja */
function ponerLogo(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, n: number, k: number) {
  try {
    const id = wb.addImage({ base64: LOGO_TARJETA, extension: 'png' });
    ws.addImage(id, { tl: { col: n - k + 0.05, row: 0.15 }, ext: { width: LOGO_ANCHO, height: LOGO_ALTO } });
  } catch { /* sin logo */ }
}

/** Encabezado: filas 1-2 franja azul (título/subtítulo), fila 3 línea naranja, logo a la derecha. Devuelve la fila donde empieza la tabla. */
export function encabezadoExcel(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, titulo: string, subtitulo: string, columnas: number): number {
  const n = Math.max(columnas, 8);
  ws.views = [{ showGridLines: false }];
  ws.pageSetup = { ...ws.pageSetup, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.getRow(1).height = 30; ws.getRow(2).height = 20; ws.getRow(3).height = 4; ws.getRow(4).height = 8;
  const k = columnasLogo(ws, n);
  for (let c = 1; c <= n; c++) {
    ws.getCell(1, c).fill = solido(c > n - k ? XL.orange : XL.navy);
    ws.getCell(2, c).fill = solido(c > n - k ? XL.orange : XL.navy);
    ws.getCell(3, c).fill = solido(XL.orange);
  }
  ws.mergeCells(1, 1, 1, n - k); ws.mergeCells(2, 1, 2, n - k);
  const t = ws.getCell(1, 1);
  t.value = titulo; t.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  t.alignment = { vertical: 'middle', indent: 1 };
  const s = ws.getCell(2, 1);
  s.value = subtitulo; s.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
  s.alignment = { vertical: 'top', indent: 1, shrinkToFit: true };
  ponerLogo(wb, ws, n, k);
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

/** Franja institucional en las filas 1-3 de una hoja ya armada (mismo diseño que encabezadoExcel,
 *  para los reportes que ya tienen su propia tabla desde la fila 4 en adelante). */
export function bandaExcel(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, nCols: number, titulo: string, subtitulo: string) {
  const n = Math.max(nCols, 6);
  ws.getRow(1).height = 30; ws.getRow(2).height = 20; ws.getRow(3).height = 4;
  const k = columnasLogo(ws, n);
  for (let c = 1; c <= n; c++) {
    const fondo = c > n - k ? XL.orange : XL.navy;
    ws.getCell(1, c).fill = solido(fondo); ws.getCell(2, c).fill = solido(fondo); ws.getCell(3, c).fill = solido(XL.orange);
  }
  try { ws.unMergeCells(1, 1, 1, n); } catch { /* no estaba combinada */ }
  try { ws.unMergeCells(2, 1, 2, n); } catch { /* no estaba combinada */ }
  ws.mergeCells(1, 1, 1, n - k); ws.mergeCells(2, 1, 2, n - k);
  const t = ws.getCell(1, 1);
  t.value = titulo; t.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  t.alignment = { vertical: 'middle', indent: 1 };
  const s = ws.getCell(2, 1);
  s.value = subtitulo; s.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
  s.alignment = { vertical: 'top', indent: 1, shrinkToFit: true };
  ponerLogo(wb, ws, n, k);
  ws.headerFooter.oddFooter = `&L&8${PIE_INSTITUCIONAL}&R&8Sistema RCMA · Pág. &P de &N`;
  // Al imprimir, toda la franja (con el logo) cabe a lo ancho de la hoja
  ws.pageSetup = { orientation: 'landscape', ...ws.pageSetup, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

/** Para hojas sencillas (encabezados en la fila 1): baja la tabla 4 filas, pone la franja
 *  institucional arriba y pinta los encabezados de columna en azul institucional. */
export function institucionalizarHoja(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, titulo: string, subtitulo: string) {
  const nCols = Math.max(ws.columnCount, 1);
  ws.spliceRows(1, 0, [], [], [], []);
  bandaExcel(wb, ws, nCols, titulo, subtitulo);
  const h = ws.getRow(5); h.height = 24;
  for (let c = 1; c <= nCols; c++) {
    const cel = h.getCell(c);
    cel.fill = solido(XL.navy);
    cel.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cel.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }
  ws.views = [{ showGridLines: false, state: 'frozen', ySplit: 5 }];
  if (ws.autoFilter) ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: ws.rowCount, column: nCols } };
  ws.pageSetup = { ...ws.pageSetup, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}
