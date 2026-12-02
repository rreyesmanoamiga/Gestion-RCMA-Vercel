// Lectura de la "Descarga masiva" del compliance (Excel tal cual lo entrega la
// plataforma) para el módulo de Vigencias de Cumplimiento.
//   · Empareja cada colegio (Nombre comercial) con su código (MA ...)
//   · Empareja cada "Tipo de documento" con su concepto del catálogo
//     (tabla compliance_equivalencias)
//   · Deja un solo registro por colegio × concepto: el del año más reciente;
//     si hay dos del mismo año, el de mejor vigencia y fecha más lejana.
import { COLEGIOS, normalizarColegio } from '@/lib/colegios';

export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Clave para comparar textos del compliance: sin acentos, minúsculas, espacios simples */
export const clave = (s: string | null | undefined) =>
  sinAcentos(String(s ?? '')).toLowerCase().replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();

// Nombres comerciales del compliance que no coinciden con el Directorio
const ALIAS_COLEGIO: Record<string, string> = {
  'mano amiga de guadalajara': 'MA GDL',
  'mano amiga yucatan conkal': 'MA CON',
  'mano amiga la cima a.b.p.': 'MA CIM',
  'mano amiga la cima abp': 'MA CIM',
};
const CODIGOS = new Set(COLEGIOS.map(c => c.colegio));
export function codigoColegio(nombre: string): string | null {
  const k = clave(nombre);
  if (ALIAS_COLEGIO[k]) return ALIAS_COLEGIO[k];
  const c = normalizarColegio(String(nombre ?? '').replace(/\s+/g, ' ').trim());
  return CODIGOS.has(c) ? c : null;
}
export const territorioDe = (codigo: string) => COLEGIOS.find(c => c.colegio === codigo)?.territorio ?? '';

export type Vigente = 'Si' | 'Por expirar' | 'No';
export interface FilaCompliance {
  colegio: string;           // código MA ...
  territorio: string;
  concepto_id: string;
  tipo_compliance: string;
  estado: string;            // Verificado / Pendiente / Por revisar
  vigente: Vigente;
  fecha_limite_recepcion: string | null; // YYYY-MM-DD (null = "Sin vigencia")
  vigente_desde: string | null;
  vigente_hasta: string | null;
  año: number;
}
export interface LecturaDescarga {
  renglones: number;
  filas: FilaCompliance[];                 // depuradas: una por colegio × concepto
  sinEquivalencia: { tipo: string; veces: number }[];
  colegiosNoReconocidos: string[];
}

const isoDe = (v: unknown): string | null => {
  if (v instanceof Date && !isNaN(v.getTime())) {
    const d = new Date(v.getTime() - v.getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 10);
  }
  if (typeof v === 'number' && v > 20000) { // número de serie de Excel
    const d = new Date(Math.round((v - 25569) * 86400e3));
    return d.toISOString().slice(0, 10);
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
};
const vigenteDe = (v: unknown): Vigente => {
  const k = clave(String(v ?? ''));
  if (k === 'si' || k === 'sí') return 'Si';
  if (k.startsWith('por expirar')) return 'Por expirar';
  return 'No';
};
const RANGO: Record<Vigente, number> = { Si: 3, 'Por expirar': 2, No: 1 };

/** Lee el Excel del compliance. equivalencias: clave(tipo) → concepto_id */
export async function leerDescargaMasiva(archivo: File, equivalencias: Map<string, string>): Promise<LecturaDescarga> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await archivo.arrayBuffer(), { type: 'array', cellDates: true });
  const hoja = wb.Sheets[wb.SheetNames[0]];
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: null });
  if (!matriz.length) throw new Error('El archivo está vacío');

  // Encabezados (hay dos columnas "Estado": la 1a es la entidad federativa, la 2a el estado del documento)
  const enc = (matriz[0] as unknown[]).map(h => clave(String(h ?? '')));
  const col = (nombre: string, desde = 0) => enc.findIndex((h, i) => i >= desde && h === nombre);
  const iAño = col('ano'), iNombre = col('nombre comercial'), iTipo = col('tipo de documento');
  const iEstado = col('estado', iTipo + 1), iVig = col('vigente'), iLimite = col('fecha limite de recepcion');
  const iDesde = col('vigente desde'), iHasta = col('vigente hasta');
  if ([iAño, iNombre, iTipo, iEstado, iVig, iDesde, iHasta].some(i => i < 0)) {
    throw new Error('No es el formato de "Descarga masiva" del compliance (faltan columnas)');
  }

  const mejor = new Map<string, { fila: FilaCompliance; orden: [number, number, string] }>();
  const sinEq = new Map<string, number>();
  const noRec = new Set<string>();
  let renglones = 0;
  for (const r of matriz.slice(1) as unknown[][]) {
    if (!r || !r[iTipo] || !r[iNombre]) continue;
    renglones++;
    const colegio = codigoColegio(String(r[iNombre]));
    if (!colegio) { noRec.add(String(r[iNombre]).trim()); continue; }
    const tipo = String(r[iTipo]).replace(/\s+/g, ' ').trim();
    const concepto = equivalencias.get(clave(tipo));
    if (!concepto) { sinEq.set(tipo, (sinEq.get(tipo) ?? 0) + 1); continue; }
    const limiteTxt = r[iLimite];
    const fila: FilaCompliance = {
      colegio, territorio: territorioDe(colegio), concepto_id: concepto, tipo_compliance: tipo,
      estado: String(r[iEstado] ?? 'Pendiente').trim() || 'Pendiente',
      vigente: vigenteDe(r[iVig]),
      fecha_limite_recepcion: clave(String(limiteTxt ?? '')) === 'sin vigencia' ? null : isoDe(limiteTxt),
      vigente_desde: isoDe(r[iDesde]), vigente_hasta: isoDe(r[iHasta]),
      año: Number(r[iAño]) || new Date().getFullYear(),
    };
    const orden: [number, number, string] = [fila.año, RANGO[fila.vigente], fila.vigente_hasta ?? ''];
    const k = `${colegio}|${concepto}`;
    const prev = mejor.get(k);
    const gana = !prev || orden[0] > prev.orden[0] || (orden[0] === prev.orden[0] &&
      (orden[1] > prev.orden[1] || (orden[1] === prev.orden[1] && orden[2] > prev.orden[2])));
    if (gana) mejor.set(k, { fila, orden });
  }
  return {
    renglones,
    filas: [...mejor.values()].map(x => x.fila),
    sinEquivalencia: [...sinEq.entries()].map(([tipo, veces]) => ({ tipo, veces })).sort((a, b) => b.veces - a.veces),
    colegiosNoReconocidos: [...noRec].sort(),
  };
}
