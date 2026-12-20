// ============================================================================
// Días inhábiles — Calendario de Mantenimiento
// Tabla dias_inhabiles (fecha, motivo). En un día inhábil no se programa
// ningún mantenimiento (no aparece, no cuenta en el %) y los envíos
// automáticos (pg_cron) no salen. El administrador los da de alta desde
// el botón "Días inhábiles" del Calendario.
// ============================================================================
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';

export interface DiaInhabil { fecha: string; motivo: string }

// Copia en memoria para los cálculos (calcularFechasEnMes) — se llena con useDiasInhabiles()
let INHABILES = new Map<string, string>();
let VERSION = 0;
let ULTIMA: DiaInhabil[] | null = null;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** ¿La fecha (Date local o 'YYYY-MM-DD') es día inhábil? */
export function esDiaInhabil(f: Date | string): boolean {
  return INHABILES.has(typeof f === 'string' ? f.slice(0, 10) : iso(f));
}
/** Motivo del día inhábil (o null) */
export function motivoInhabil(f: Date | string): string | null {
  return INHABILES.get(typeof f === 'string' ? f.slice(0, 10) : iso(f)) ?? null;
}
/** Cambia cada vez que se recarga la lista — úsalo en las dependencias de useMemo */
export const versionInhabiles = () => VERSION;

export const DIAS_INHABILES_KEY = ['dias_inhabiles'];

/** Carga los días inhábiles y actualiza la copia en memoria. Devuelve la lista y su versión. */
export function useDiasInhabiles() {
  const q = useQuery({
    queryKey: DIAS_INHABILES_KEY,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from('dias_inhabiles').select('fecha, motivo').order('fecha');
      if (error) throw error;
      return (data ?? []) as DiaInhabil[];
    },
  });
  // Se actualiza en el mismo render para que los cálculos ya la usen
  if (q.data && q.data !== ULTIMA) {
    ULTIMA = q.data;
    INHABILES = new Map(q.data.map(d => [d.fecha, d.motivo]));
    VERSION++;
  }
  return { dias: q.data ?? [], version: q.data ? VERSION : 0, isLoading: q.isLoading };
}
