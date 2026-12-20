// ============================================================================
// Días inhábiles — Calendario de Mantenimiento (solo administrador)
// Alta de una fecha o un rango (p. ej. asueto del 21 al 31 de diciembre) con
// lo que se celebra. En esos días no se programan mantenimientos, no cuentan
// en el % y no sale ninguna notificación automática.
// ============================================================================
import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X, CalendarOff, Plus, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import { logAudit } from '@/lib/audit';
import { useDiasInhabiles, DIAS_INHABILES_KEY, type DiaInhabil } from '@/lib/diasInhabiles';

const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:ring-2 focus:ring-slate-900 focus:outline-none bg-white';

const fechaLarga = (f: string) => {
  const d = new Date(f + 'T00:00:00');
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
};

/** Fechas consecutivas con el mismo motivo se muestran como un rango */
function agrupar(dias: DiaInhabil[]) {
  const grupos: { desde: string; hasta: string; motivo: string; fechas: string[] }[] = [];
  for (const d of dias) {
    const g = grupos[grupos.length - 1];
    const siguiente = g && new Date(new Date(g.hasta + 'T00:00:00').getTime() + 86400000);
    const sigISO = siguiente && `${siguiente.getFullYear()}-${String(siguiente.getMonth() + 1).padStart(2, '0')}-${String(siguiente.getDate()).padStart(2, '0')}`;
    if (g && g.motivo === d.motivo && sigISO === d.fecha) { g.hasta = d.fecha; g.fechas.push(d.fecha); }
    else grupos.push({ desde: d.fecha, hasta: d.fecha, motivo: d.motivo, fechas: [d.fecha] });
  }
  return grupos;
}

export default function DiasInhabiles({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { dias, isLoading } = useDiasInhabiles();
  const añoActual = new Date().getFullYear();
  const años = useMemo(() => [...new Set([añoActual, ...dias.map(d => Number(d.fecha.slice(0, 4)))])].sort(), [dias, añoActual]);
  const [año, setAño] = useState(añoActual);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [motivo, setMotivo] = useState('');

  const grupos = useMemo(() => agrupar(dias.filter(d => d.fecha.startsWith(String(año)))), [dias, año]);

  const agregar = useMutation({
    mutationFn: async () => {
      if (!desde) throw new Error('Elige la fecha');
      if (!motivo.trim()) throw new Error('Escribe qué se celebra o el motivo');
      const fin = hasta || desde;
      if (fin < desde) throw new Error('La fecha final es antes que la inicial');
      const filas: DiaInhabil[] = [];
      for (let t = new Date(desde + 'T00:00:00'); ; t = new Date(t.getTime() + 86400000)) {
        const f = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
        if (f > fin) break;
        filas.push({ fecha: f, motivo: motivo.trim() });
        if (filas.length > 60) throw new Error('El rango es muy largo (máximo 60 días)');
      }
      const { error } = await supabase.from('dias_inhabiles').upsert(filas, { onConflict: 'fecha' });
      if (error) throw error;
      logAudit({ accion: 'crear', modulo: 'calendario', registro_ref: `Día inhábil: ${desde}${fin !== desde ? ` al ${fin}` : ''}`, detalle: { motivo: motivo.trim(), dias: filas.length } });
      return filas.length;
    },
    onSuccess: (n) => {
      toast.success(n === 1 ? 'Día inhábil agregado' : `${n} días inhábiles agregados`);
      setAño(Number(desde.slice(0, 4)));
      setDesde(''); setHasta(''); setMotivo('');
      qc.invalidateQueries({ queryKey: DIAS_INHABILES_KEY });
    },
    onError: (e: any) => toast.error(e?.message ?? 'No se pudo guardar'),
  });

  const quitar = useMutation({
    mutationFn: async (g: { desde: string; hasta: string; motivo: string; fechas: string[] }) => {
      const { error } = await supabase.from('dias_inhabiles').delete().in('fecha', g.fechas);
      if (error) throw error;
      logAudit({ accion: 'eliminar', modulo: 'calendario', registro_ref: `Día inhábil: ${g.desde}${g.hasta !== g.desde ? ` al ${g.hasta}` : ''}`, detalle: { motivo: g.motivo } });
    },
    onSuccess: () => { toast.success('Se quitó del calendario de días inhábiles'); qc.invalidateQueries({ queryKey: DIAS_INHABILES_KEY }); },
    onError: (e: any) => toast.error(e?.message ?? 'No se pudo quitar'),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-200">
        <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-start gap-4">
          <div>
            <h3 className="font-bold text-slate-900 flex items-center gap-2"><CalendarOff className="w-4 h-4" /> Días inhábiles</h3>
            <p className="text-xs text-slate-500 mt-1">En estos días no se programan mantenimientos, no cuentan en el % de los colegios y el sistema no manda ninguna notificación automática. Los reportes del día 1 salen el primer día hábil del mes.</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
        </div>

        {/* Alta */}
        <div className="px-5 py-4 border-b border-slate-100 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Fecha</label>
              <input type="date" value={desde} onChange={e => setDesde(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Hasta (opcional, para un rango)</label>
              <input type="date" value={hasta} min={desde || undefined} onChange={e => setHasta(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label className="text-xs font-semibold text-slate-600 block mb-1">¿Qué se celebra?</label>
              <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej. Aniv. de la Revolución Mexicana, Asueto interno…"
                onKeyDown={e => { if (e.key === 'Enter') agregar.mutate(); }} className={inputClass} />
            </div>
            <button onClick={() => agregar.mutate()} disabled={agregar.isPending}
              className="px-4 py-2 rounded-md text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center gap-2 disabled:opacity-60">
              {agregar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Agregar
            </button>
          </div>
        </div>

        {/* Años */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap gap-1.5">
          {años.map(a => {
            const n = dias.filter(d => d.fecha.startsWith(String(a))).length;
            return (
              <button key={a} onClick={() => setAño(a)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold transition-colors ${año === a ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {a}{n > 0 && <span className={`ml-1 px-1.5 rounded-full text-[10px] ${año === a ? 'bg-orange-500 text-white' : 'bg-orange-100 text-orange-700'}`}>{n}</span>}
              </button>
            );
          })}
        </div>

        {/* Lista */}
        <div className="overflow-y-auto flex-1">
          {isLoading ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">Cargando…</p>
          ) : grupos.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No hay días inhábiles registrados en {año}.</p>
          ) : grupos.map(g => (
            <div key={g.desde} className="px-5 py-3 border-b border-slate-50 flex items-center gap-3">
              <div className="w-1.5 self-stretch rounded-full bg-orange-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800">{g.motivo}</p>
                <p className="text-[11px] text-slate-500">
                  {g.desde === g.hasta ? fechaLarga(g.desde) : `Del ${fechaLarga(g.desde)} al ${fechaLarga(g.hasta)} · ${g.fechas.length} días`}
                </p>
              </div>
              <button onClick={() => quitar.mutate(g)} disabled={quitar.isPending} title="Quitar"
                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
