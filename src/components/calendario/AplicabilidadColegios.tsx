// ============================================================================
// Aplica / No aplica por colegio — Calendario de Mantenimiento
// Por default TODO aplica (la tabla maintenance_no_aplica empieza vacía).
// El administrador marca por colegio las actividades que no le aplican
// (p. ej. no tiene tanque séptico o planta de emergencia) y escribe el motivo.
// Lo marcado deja de aparecer en el calendario del colegio y no cuenta en su %.
// ============================================================================
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X, Search, Camera, ListChecks } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import { logAudit } from '@/lib/audit';

export interface ActividadAplica { categoria: string; actividad: string; frecuencia: string; frecuenciaDias: number }
export interface NoAplica { colegio: string; actividad_ref: string; motivo: string | null }

/** Excepciones de todos los colegios (vacío = todo aplica) */
export function useNoAplica(enabled = true) {
  return useQuery({
    queryKey: ['maintenance_no_aplica'], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('maintenance_no_aplica').select('colegio, actividad_ref, motivo');
      if (error) throw error;
      return (data ?? []) as NoAplica[];
    },
  });
}

export default function AplicabilidadColegios<A extends ActividadAplica>({ actividades, colegios, actividadRef, colorCat, onClose }: {
  actividades: A[];
  colegios: { colegio: string; territorio: string }[];
  actividadRef: (a: A) => string;
  colorCat: (cat: string) => string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: excepciones = [] } = useNoAplica();
  const [colegio, setColegio] = useState(colegios[0]?.colegio ?? '');
  const [busca, setBusca] = useState('');
  const [motivos, setMotivos] = useState<Record<string, string>>({});

  const delColegio = useMemo(() => new Map(excepciones.filter(e => e.colegio === colegio).map(e => [e.actividad_ref, e])), [excepciones, colegio]);
  const cuenta = useMemo(() => {
    const m: Record<string, number> = {};
    excepciones.forEach(e => { m[e.colegio] = (m[e.colegio] ?? 0) + 1; });
    return m;
  }, [excepciones]);

  const cambiar = useMutation({
    mutationFn: async ({ ref, aplica, motivo }: { ref: string; aplica: boolean; motivo?: string }) => {
      if (aplica) {
        const { error } = await supabase.from('maintenance_no_aplica').delete().eq('colegio', colegio).eq('actividad_ref', ref);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('maintenance_no_aplica')
          .upsert({ colegio, actividad_ref: ref, motivo: motivo?.trim() || null }, { onConflict: 'colegio,actividad_ref' });
        if (error) throw error;
      }
      logAudit({ accion: 'editar', modulo: 'calendario', registro_ref: `${aplica ? 'Aplica' : 'No aplica'}: ${ref}`, detalle: { colegio, motivo } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['maintenance_no_aplica'] }),
    onError: (e: any) => toast.error(e?.message ?? 'No se pudo guardar'),
  });

  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const g: Record<string, A[]> = {};
    actividades.filter(a => !q || a.actividad.toLowerCase().includes(q) || a.categoria.toLowerCase().includes(q))
      .forEach(a => { (g[a.categoria] ??= []).push(a); });
    return Object.entries(g);
  }, [actividades, busca]);

  const nNo = delColegio.size;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-200">
        <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-start gap-4">
          <div>
            <h3 className="font-bold text-slate-900 flex items-center gap-2"><ListChecks className="w-4 h-4" /> Aplica / No aplica por colegio</h3>
            <p className="text-xs text-slate-500 mt-1">Por default todas las actividades aplican. Marca "No aplica" solo si el colegio no cuenta con ese elemento; deja de aparecerle en su calendario y no cuenta en su %.</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
        </div>

        {/* Colegios */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap gap-1.5">
          {colegios.map(c => {
            const n = cuenta[c.colegio] ?? 0;
            return (
              <button key={c.colegio} onClick={() => { setColegio(c.colegio); setMotivos({}); }}
                className={`px-2.5 py-1 rounded-full text-xs font-bold transition-colors ${colegio === c.colegio ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {c.colegio.replace(/^MA /, '')}
                {n > 0 && <span className={`ml-1 px-1.5 rounded-full text-[10px] ${colegio === c.colegio ? 'bg-red-500 text-white' : 'bg-red-100 text-red-700'}`}>{n}</span>}
              </button>
            );
          })}
        </div>

        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar actividad..."
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-md text-sm focus:ring-2 focus:ring-slate-900 focus:outline-none bg-white" />
          </div>
          <p className="text-xs font-semibold text-slate-600 whitespace-nowrap">
            <span className="text-emerald-700">{actividades.length - nNo} aplican</span> · <span className="text-red-600">{nNo} no aplican</span>
          </p>
        </div>

        <div className="overflow-y-auto flex-1">
          {grupos.map(([cat, acts]) => (
            <div key={cat}>
              <div className="px-5 py-2 bg-slate-50 border-b border-slate-100 sticky top-0 z-10">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: colorCat(cat) }} />{cat}
                </p>
              </div>
              {acts.map(a => {
                const ref = actividadRef(a);
                const exc = delColegio.get(ref);
                const aplica = !exc;
                return (
                  <div key={ref} className={`px-5 py-2.5 border-b border-slate-50 flex items-center gap-3 ${aplica ? '' : 'bg-red-50/40'}`}>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-semibold flex items-center gap-1.5 ${aplica ? 'text-slate-800' : 'text-slate-400 line-through'}`}>
                        {a.actividad}
                        {a.frecuenciaDias >= 30 && <span title="Requiere foto de evidencia"><Camera className="w-3.5 h-3.5 text-slate-400" /></span>}
                      </p>
                      <p className="text-[11px] text-slate-400">Cada {a.frecuencia}</p>
                    </div>
                    {!aplica && (
                      <input defaultValue={exc?.motivo ?? ''} placeholder="Motivo (ej. no tiene tanque séptico)"
                        onChange={e => setMotivos(m => ({ ...m, [ref]: e.target.value }))}
                        onBlur={e => { if ((exc?.motivo ?? '') !== e.target.value) cambiar.mutate({ ref, aplica: false, motivo: e.target.value }); }}
                        className="w-64 px-2.5 py-1.5 border border-red-200 rounded-md text-xs bg-white focus:ring-2 focus:ring-red-300 focus:outline-none" />
                    )}
                    <div className="flex rounded-full bg-slate-100 p-0.5 shrink-0">
                      <button disabled={cambiar.isPending} onClick={() => !aplica && cambiar.mutate({ ref, aplica: true })}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${aplica ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>Aplica</button>
                      <button disabled={cambiar.isPending} onClick={() => aplica && cambiar.mutate({ ref, aplica: false, motivo: motivos[ref] })}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${!aplica ? 'bg-red-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>No aplica</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
