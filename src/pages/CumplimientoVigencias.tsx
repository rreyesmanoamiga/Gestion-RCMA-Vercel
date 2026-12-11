// Vigencias de Cumplimiento — seguimiento del compliance.
// El sistema ya no guarda documentos: el administrador carga la "Descarga
// masiva" del compliance y aquí se ve cómo va cada colegio.
//   · Color por "Vigente" del compliance (Sí / Por expirar / No)
//   · Gris bajito: el compliance todavía no reporta ese concepto
//   · Punteado: "No aplica" (catálogo), solo si el compliance no lo reporta
//     — cuando el compliance sí lo trae, manda el compliance.
// Los administradores de colegio ven únicamente su colegio.
import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import PageHeader from '@/components/shared/PageHeader';
import AccesoRestringido from '@/components/shared/AccesoRestringido';
import { usePermissions } from '@/hooks/usePermissions';
import { useColegioPropio } from '@/hooks/useScope';
import { COLEGIOS } from '@/lib/colegios';
import { formatFecha } from '@/lib/complianceShared';
import { leerDescargaMasiva, clave, type LecturaDescarga, type FilaCompliance } from '@/lib/vigenciasCompliance';
import { Upload, History, X, Loader2, ChevronDown, ChevronRight, AlertTriangle, CheckCircle2, CalendarDays } from 'lucide-react';

const COLEGIOS_MA = COLEGIOS.filter(c => c.colegio.startsWith('MA '));
type Celda = 'vig' | 'exp' | 'nov' | 'sd' | 'na';
const ESTILO: Record<Celda, { label: string; chip: string; cuadro: string }> = {
  vig: { label: 'Vigente',       chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', cuadro: 'bg-emerald-500' },
  exp: { label: 'Por expirar',   chip: 'bg-amber-50 text-amber-700 border-amber-200',       cuadro: 'bg-amber-400' },
  nov: { label: 'No vigente',    chip: 'bg-red-50 text-red-700 border-red-200',             cuadro: 'bg-red-500' },
  sd:  { label: 'Sin dato',      chip: 'bg-slate-50 text-slate-400 border-slate-200',       cuadro: 'bg-slate-200/70' },
  na:  { label: 'No aplica',     chip: 'bg-white text-slate-400 border-dashed border-slate-300', cuadro: 'border border-dashed border-slate-300' },
};
const celdaDe = (vigente: string | null | undefined): Celda =>
  vigente === 'Si' ? 'vig' : vigente === 'Por expirar' ? 'exp' : 'nov';

interface Concepto { id: string; nombre: string; materia: string; orden: number; secciones: string[] | null; nombre_portal?: string | null }
// Secciones del portal del compliance (la descarga masiva no la trae: se toma del concepto)
const SECCIONES = ['Generales', 'Requisitos', 'Otros'] as const;
const enSeccion = (c: Concepto, s: string) => (s === 'Otros' ? !c.secciones?.length : !!c.secciones?.includes(s));
interface Doc { colegio: string; tipo_documento: string; estado: string; vigente: string | null; fecha_limite_recepcion: string | null; vigente_desde: string | null; vigente_hasta: string | null; año: number }
interface Carga { id: string; archivo: string | null; fecha_corte: string; renglones: number; documentos: number; resumen: any; cargado_por: string | null; created_at: string }

export default function CumplimientoVigencias() {
  const { isAdmin, can, permsRecord } = usePermissions();
  const qc = useQueryClient();
  const miColegio = String((permsRecord as any)?.colegio ?? '');
  // Personal de un colegio: SIEMPRE solo su colegio, aunque tenga "Ver Cumplimiento"
  const colegioPropio = useColegioPropio();
  const verTodo = (isAdmin || can('ver_cumplimiento')) && !colegioPropio;
  const soloColegio = !verTodo && (can('ver_cumplimiento') || can('subir_cumplimiento'))
    ? (colegioPropio ?? (miColegio.startsWith('MA ') ? miColegio : null)) : null;
  const puede = verTodo || !!soloColegio;

  const [materia, setMateria] = useState('');
  const [seccion, setSeccion] = useState('');
  const [vista, setVista] = useState<'lista' | 'matriz'>('lista');
  const [abierto, setAbierto] = useState<string | null>(null);
  const [showCarga, setShowCarga] = useState(false);
  const [showHistorial, setShowHistorial] = useState(false);

  const { data: conceptos = [] } = useQuery({
    queryKey: ['cn_vig_conceptos'], enabled: puede,
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_conceptos').select('id, nombre, materia, orden, secciones, nombre_portal').eq('activo', true).order('orden');
      if (error) throw error; return (data ?? []) as Concepto[];
    },
  });
  const { data: excepciones = [] } = useQuery({
    queryKey: ['cn_vig_excepciones'], enabled: puede,
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_excepciones').select('colegio, concepto_id');
      if (error) throw error; return (data ?? []) as { colegio: string; concepto_id: string }[];
    },
  });
  const { data: docs = [], isLoading } = useQuery({
    queryKey: ['cn_vig_docs', soloColegio], enabled: puede,
    queryFn: async () => {
      let q = supabase.from('compliance_documentos')
        .select('colegio, tipo_documento, estado, vigente, fecha_limite_recepcion, vigente_desde, vigente_hasta, año').eq('activo', true);
      if (soloColegio) q = q.eq('colegio', soloColegio);
      const { data, error } = await q.range(0, 4999);
      if (error) throw error; return (data ?? []) as unknown as Doc[];
    },
  });
  const { data: cargas = [] } = useQuery({
    queryKey: ['cn_vig_cargas'], enabled: puede,
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_cargas').select('*').order('created_at', { ascending: false }).limit(60);
      if (error) throw error; return (data ?? []) as Carga[];
    },
  });
  const ultima = cargas[0];

  const materias = useMemo(() => [...new Set(conceptos.map(c => c.materia))], [conceptos]);
  const colegios = soloColegio ? COLEGIOS_MA.filter(c => c.colegio === soloColegio) : COLEGIOS_MA;

  // Estado de cada celda colegio × concepto
  const celdas = useMemo(() => {
    const porDoc = new Map(docs.map(d => [`${d.colegio}|${d.tipo_documento}`, d]));
    const exc = new Set(excepciones.map(e => `${e.colegio}|${e.concepto_id}`));
    const m = new Map<string, { s: Celda; d?: Doc }>();
    for (const col of colegios) for (const c of conceptos) {
      const d = porDoc.get(`${col.colegio}|${c.nombre}`);
      m.set(`${col.colegio}|${c.id}`, d ? { s: celdaDe(d.vigente), d } : { s: exc.has(`${col.colegio}|${c.id}`) ? 'na' : 'sd' });
    }
    return m;
  }, [docs, excepciones, conceptos, colegios]);

  const conceptosVista = conceptos.filter(c => (!materia || c.materia === materia) && (!seccion || enSeccion(c, seccion)));
  const hayOtros = conceptos.some(c => !c.secciones?.length);
  const filas = useMemo(() => colegios.map(col => {
    const t: Record<Celda, number> = { vig: 0, exp: 0, nov: 0, sd: 0, na: 0 };
    conceptosVista.forEach(c => { t[celdas.get(`${col.colegio}|${c.id}`)?.s ?? 'sd']++; });
    const base = t.vig + t.exp + t.nov;
    return { ...col, t, base, pct: base ? Math.round(((t.vig + t.exp) / base) * 100) : 0 };
  }).sort((a, b) => a.pct - b.pct || a.colegio.localeCompare(b.colegio)), [colegios, conceptosVista, celdas]);

  const tot = filas.reduce((a, f) => ({ vig: a.vig + f.t.vig, exp: a.exp + f.t.exp, nov: a.nov + f.t.nov, sd: a.sd + f.t.sd }), { vig: 0, exp: 0, nov: 0, sd: 0 });
  const baseTot = tot.vig + tot.exp + tot.nov;
  const pctTot = baseTot ? Math.round(((tot.vig + tot.exp) / baseTot) * 100) : 0;
  const nombreColegio = (cod: string) => cod.replace(/^MA /, '');

  if (!puede) {
    return (
      <div className="p-6 lg:p-8 max-w-[1700px] mx-auto">
        <PageHeader title="Vigencias de Cumplimiento" subtitle="Estado de los documentos según la plataforma de compliance" />
        <AccesoRestringido />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-[1700px] mx-auto">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader title="Vigencias de Cumplimiento"
          subtitle={soloColegio ? `Cómo va ${soloColegio} según la plataforma de compliance` : 'Estado de los documentos de cada colegio según la plataforma de compliance'} />
        {isAdmin && (
          <div className="flex gap-2">
            <button onClick={() => setShowHistorial(true)} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-md text-sm font-bold hover:bg-slate-50">
              <History className="w-4 h-4" /> Historial de cargas
            </button>
            <button onClick={() => setShowCarga(true)} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-md text-sm font-bold hover:bg-slate-800 shadow-sm">
              <Upload className="w-4 h-4" /> Cargar descarga masiva
            </button>
          </div>
        )}
      </div>

      <div className="inline-flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-full px-3 py-1.5 mb-5">
        <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
        {ultima ? <>Corte: <b>{formatFecha(ultima.fecha_corte)}</b>{ultima.archivo ? <> · {ultima.archivo}</> : null} · {ultima.renglones} renglones</> : 'Todavía no se ha cargado ninguna descarga masiva del compliance'}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        {[
          { t: soloColegio ? 'Cumplimiento' : 'Cumplimiento red', v: `${pctTot}%`, s: 'vigentes + por expirar', c: 'text-[#00295A]' },
          { t: 'Vigentes', v: tot.vig, s: '', c: 'text-emerald-600' },
          { t: 'Por expirar', v: tot.exp, s: 'próximos a vencer', c: 'text-[#ED7102]' },
          { t: 'No vigentes', v: tot.nov, s: 'vencidos o sin entregar', c: 'text-red-600' },
          { t: 'Sin dato', v: tot.sd, s: 'aún no los pide el compliance', c: 'text-slate-400' },
        ].map(k => (
          <div key={k.t} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">{k.t}</p>
            <p className={`text-2xl font-bold mt-1 ${k.c}`}>{k.v}</p>
            {k.s && <p className="text-[11px] text-slate-400">{k.s}</p>}
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs font-bold text-[#00295A] uppercase tracking-wide">{soloColegio ? 'Mis documentos' : 'Por colegio — de menor a mayor cumplimiento'}</p>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex gap-3 text-[11px] text-slate-500 flex-wrap">
              {(['vig', 'exp', 'nov', 'sd', 'na'] as Celda[]).map(s => (
                <span key={s} className="inline-flex items-center gap-1.5"><span className={`w-3 h-3 rounded-sm ${ESTILO[s].cuadro}`} />{ESTILO[s].label}</span>
              ))}
            </div>
            {!soloColegio && (
              <div className="flex gap-1">
                {(['lista', 'matriz'] as const).map(v => (
                  <button key={v} onClick={() => setVista(v)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${vista === v ? 'bg-[#00295A] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                    {v === 'lista' ? 'Lista' : 'Matriz'}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-1" title="Secciones del portal del compliance">
              {(['', ...SECCIONES.filter(x => x !== 'Otros' || hayOtros)] as string[]).map(sx => (
                <button key={sx || 'todas'} onClick={() => setSeccion(sx)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold ${seccion === sx ? 'bg-[#E87722] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {sx === '' ? 'Todas' : sx === 'Otros' ? 'Otros' : sx} {sx && <span className="opacity-70 font-semibold">{conceptos.filter(c => enSeccion(c, sx)).length}</span>}
                </button>
              ))}
            </div>
            <select value={materia} onChange={e => setMateria(e.target.value)} className="text-xs font-bold border border-slate-200 rounded-full px-3 py-1.5 bg-white text-slate-600">
              <option value="">Todas las materias</option>
              {materias.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
        ) : vista === 'matriz' && !soloColegio ? (
          <div className="overflow-auto p-4">
            <table className="text-[11px] border-separate border-spacing-0.5">
              <thead>
                <tr><th />{materias.filter(m => (!materia || m === materia) && conceptosVista.some(c => c.materia === m)).map(m => {
                  const n = conceptosVista.filter(c => c.materia === m).length;
                  return <th key={m} colSpan={n} className="bg-[#1F4E79] text-white font-bold text-[10px] px-1 py-1 rounded">{m}</th>;
                })}</tr>
                <tr><th />{conceptosVista.map(c => (
                  <th key={c.id} title={c.nombre} className="h-44 align-bottom font-semibold text-slate-500 text-[10px]">
                    <div className="[writing-mode:vertical-rl] rotate-180 whitespace-nowrap max-h-44 overflow-hidden text-ellipsis">{c.nombre}</div>
                  </th>
                ))}</tr>
              </thead>
              <tbody>
                {filas.map(f => (
                  <tr key={f.colegio}>
                    <td className="pr-3 font-semibold text-slate-700 whitespace-nowrap sticky left-0 bg-white">{nombreColegio(f.colegio)} <span className="text-slate-400 font-normal">{f.pct}%</span></td>
                    {conceptosVista.map(c => {
                      const x = celdas.get(`${f.colegio}|${c.id}`)!;
                      return <td key={c.id}><div title={`${f.colegio} · ${c.nombre} · ${ESTILO[x.s].label}${x.d?.vigente_hasta ? ' · hasta ' + formatFecha(x.d.vigente_hasta) : ''}`} className={`w-4 h-4 rounded-sm ${ESTILO[x.s].cuadro}`} /></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filas.map(f => {
              const abiertoAqui = !!soloColegio || abierto === f.colegio;
              const w = (n: number) => (f.base ? (n / f.base) * 100 : 0);
              const colorPct = f.pct >= 80 ? 'text-emerald-600' : f.pct >= 50 ? 'text-[#ED7102]' : 'text-red-600';
              return (
                <div key={f.colegio}>
                  <div onClick={() => !soloColegio && setAbierto(a => (a === f.colegio ? null : f.colegio))}
                    className={`grid grid-cols-1 md:grid-cols-[200px_1fr_260px_16px] gap-3 items-center px-4 py-3 ${soloColegio ? '' : 'cursor-pointer hover:bg-slate-50'}`}>
                    <div>
                      <p className="text-sm font-bold text-slate-800">{f.colegio}</p>
                      <p className="text-[10px] text-slate-400">{f.territorio} · {f.base} conceptos con dato</p>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
                      <div className="bg-emerald-500" style={{ width: `${w(f.t.vig)}%` }} />
                      <div className="bg-amber-400" style={{ width: `${w(f.t.exp)}%` }} />
                      <div className="bg-red-500" style={{ width: `${w(f.t.nov)}%` }} />
                    </div>
                    <div className="flex items-center justify-end gap-1.5 text-[11px] font-bold">
                      <span className={`text-sm font-extrabold mr-1 ${colorPct}`}>{f.pct}%</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{f.t.vig}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">{f.t.exp}</span>
                      <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700">{f.t.nov}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">{f.t.sd}</span>
                    </div>
                    {!soloColegio && (abiertoAqui ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />)}
                  </div>
                  {abiertoAqui && (
                    <div className="px-4 pb-4 overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-[10px] uppercase text-slate-400 text-left border-b border-slate-100">
                            <th className="py-2 pr-2">Concepto</th><th className="py-2 pr-2">Vigencia</th><th className="py-2 pr-2">Estado en compliance</th>
                            <th className="py-2 pr-2">Vigente desde</th><th className="py-2 pr-2">Vigente hasta</th><th className="py-2">Fecha límite</th>
                          </tr>
                        </thead>
                        <tbody>
                          {materias.filter(m => (!materia || m === materia) && conceptosVista.some(c => c.materia === m)).map(m => (
                            <React.Fragment key={m}>
                              <tr><td colSpan={6} className="pt-3 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 bg-slate-50 px-2">{m}</td></tr>
                              {conceptosVista.filter(c => c.materia === m).map(c => {
                                const x = celdas.get(`${f.colegio}|${c.id}`)!;
                                const gris = x.s === 'sd' || x.s === 'na';
                                return (
                                  <tr key={c.id} className={`border-b border-slate-50 ${gris ? 'text-slate-400' : 'text-slate-700'}`}>
                                    <td className="py-1.5 pr-2" title={c.nombre_portal ? `En el portal: ${c.nombre_portal}` : undefined}>
                                      {c.nombre}
                                      {!seccion && (c.secciones?.length ? c.secciones : ['Otros']).map(sx => (
                                        <span key={sx} className="ml-1.5 inline-block text-[9px] font-bold px-1.5 py-px rounded bg-orange-50 text-[#E87722] align-middle">{sx === 'Generales' ? 'GRAL' : sx === 'Requisitos' ? 'REQ' : 'OTRO'}</span>
                                      ))}
                                    </td>
                                    <td className="py-1.5 pr-2"><span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${ESTILO[x.s].chip}`}>{ESTILO[x.s].label}</span></td>
                                    <td className="py-1.5 pr-2">{x.d?.estado ?? '—'}</td>
                                    <td className="py-1.5 pr-2">{x.d?.vigente_desde ? formatFecha(x.d.vigente_desde) : '—'}</td>
                                    <td className="py-1.5 pr-2">{x.d?.vigente_hasta ? formatFecha(x.d.vigente_hasta) : '—'}</td>
                                    <td className="py-1.5">{x.d ? (x.d.fecha_limite_recepcion ? formatFecha(x.d.fecha_limite_recepcion) : 'Sin vigencia') : '—'}</td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCarga && isAdmin && (
        <ModalCarga conceptos={conceptos} docsActuales={docs} onClose={() => setShowCarga(false)}
          onGuardado={() => { setShowCarga(false); ['cn_vig_docs', 'cn_vig_cargas', 'compliance_documentos'].forEach(k => qc.invalidateQueries({ queryKey: [k] })); }} />
      )}
      {showHistorial && isAdmin && <ModalHistorial cargas={cargas} onClose={() => setShowHistorial(false)} />}
    </div>
  );
}

// ─── Cargar la descarga masiva ────────────────────────────────────────────────
function ModalCarga({ conceptos, docsActuales, onClose, onGuardado }: {
  conceptos: Concepto[]; docsActuales: Doc[]; onClose: () => void; onGuardado: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lectura, setLectura] = useState<LecturaDescarga | null>(null);
  const [ligas, setLigas] = useState<Record<string, string>>({}); // tipo sin equivalencia → concepto_id
  const [fechaCorte, setFechaCorte] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [trabajando, setTrabajando] = useState<'leyendo' | 'guardando' | null>(null);

  const { data: equivalencias = [], refetch: refetchEq } = useQuery({
    queryKey: ['cn_vig_equivalencias'],
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_equivalencias').select('tipo_compliance, concepto_id');
      if (error) throw error; return (data ?? []) as { tipo_compliance: string; concepto_id: string }[];
    },
  });

  const leer = async (f: File, extra: Record<string, string> = {}) => {
    setTrabajando('leyendo');
    try {
      const mapa = new Map(equivalencias.map(e => [clave(e.tipo_compliance), e.concepto_id]));
      Object.entries(extra).forEach(([t, id]) => id && mapa.set(clave(t), id));
      setLectura(await leerDescargaMasiva(f, mapa));
    } catch (e: any) {
      toast.error(e?.message ?? 'No se pudo leer el archivo'); setLectura(null);
    } finally { setTrabajando(null); }
  };

  // Cambios contra lo que hay hoy
  const cambios = useMemo(() => {
    if (!lectura) return null;
    const nombre = new Map(conceptos.map(c => [c.id, c.nombre]));
    const antes = new Map(docsActuales.map(d => [`${d.colegio}|${d.tipo_documento}`, d.vigente]));
    let nuevosVigentes = 0, nuevosVencidos = 0;
    lectura.filas.forEach(f => {
      const a = antes.get(`${f.colegio}|${nombre.get(f.concepto_id)}`);
      if (a === undefined) return;
      const eraOk = a === 'Si' || a === 'Por expirar', esOk = f.vigente === 'Si' || f.vigente === 'Por expirar';
      if (!eraOk && esOk) nuevosVigentes++;
      if (eraOk && !esOk) nuevosVencidos++;
    });
    const si = lectura.filas.filter(f => f.vigente === 'Si').length;
    const exp = lectura.filas.filter(f => f.vigente === 'Por expirar').length;
    const no = lectura.filas.filter(f => f.vigente === 'No').length;
    return { si, exp, no, nuevosVigentes, nuevosVencidos, primera: docsActuales.length === 0 };
  }, [lectura, docsActuales, conceptos]);

  const faltanLigas = (lectura?.sinEquivalencia ?? []).filter(s => !ligas[s.tipo]);

  const guardar = async () => {
    if (!lectura || !archivo) return;
    setTrabajando('guardando');
    try {
      // 1) Guardar las nuevas equivalencias que ligaste
      const nuevas = Object.entries(ligas).filter(([, id]) => id).map(([tipo_compliance, concepto_id]) => ({ tipo_compliance, concepto_id }));
      if (nuevas.length) {
        const { error } = await supabase.from('compliance_equivalencias').upsert(nuevas, { onConflict: 'tipo_compliance' });
        if (error) throw error;
        await refetchEq();
      }
      // 2) Volver a leer con las ligas nuevas (para incluir esos documentos)
      const mapa = new Map(equivalencias.map(e => [clave(e.tipo_compliance), e.concepto_id]));
      nuevas.forEach(n => mapa.set(clave(n.tipo_compliance), n.concepto_id));
      const final = await leerDescargaMasiva(archivo, mapa);
      // 3) Resumen por colegio para el historial
      const porColegio: Record<string, { vig: number; exp: number; nov: number }> = {};
      final.filas.forEach((f: FilaCompliance) => {
        const x = (porColegio[f.colegio] ??= { vig: 0, exp: 0, nov: 0 });
        x[f.vigente === 'Si' ? 'vig' : f.vigente === 'Por expirar' ? 'exp' : 'nov']++;
      });
      const resumen = {
        vigentes: final.filas.filter(f => f.vigente === 'Si').length,
        por_expirar: final.filas.filter(f => f.vigente === 'Por expirar').length,
        no_vigentes: final.filas.filter(f => f.vigente === 'No').length,
        colegios: porColegio,
      };
      const { error } = await supabase.rpc('rcma_cn_cargar_vigencias', {
        p_archivo: archivo.name, p_fecha_corte: fechaCorte, p_renglones: final.renglones, p_resumen: resumen, p_filas: final.filas,
      });
      if (error) throw error;
      toast.success(`Carga guardada: ${final.filas.length} documentos de ${Object.keys(porColegio).length} colegios`);
      onGuardado();
    } catch (e: any) {
      toast.error('No se pudo guardar la carga: ' + (e?.message ?? 'error desconocido'));
    } finally { setTrabajando(null); }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="font-bold text-slate-900">Cargar descarga masiva del compliance</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-xs text-slate-500">Sube el Excel tal cual lo descargas del compliance (Documentos › Descarga masiva). Reemplaza el estado actual de todos los colegios y queda guardado en el historial.</p>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] gap-3">
            <button onClick={() => ref.current?.click()} className="border-2 border-dashed border-slate-300 rounded-lg px-4 py-4 text-sm text-slate-600 hover:bg-slate-50 text-left">
              {archivo ? <><b>{archivo.name}</b><br /><span className="text-xs text-slate-400">Clic para cambiar</span></> : <>Elegir archivo .xlsx</>}
            </button>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Fecha de corte</label>
              <input type="date" value={fechaCorte} onChange={e => setFechaCorte(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm" />
            </div>
          </div>
          <input ref={ref} type="file" accept=".xlsx,.xls" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) { setArchivo(f); setLigas({}); leer(f); } e.target.value = ''; }} />

          {trabajando === 'leyendo' && <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Leyendo el archivo…</p>}

          {lectura && cambios && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[['Renglones', lectura.renglones, 'text-slate-800'], ['Vigentes', cambios.si, 'text-emerald-600'], ['Por expirar', cambios.exp, 'text-[#ED7102]'], ['No vigentes', cambios.no, 'text-red-600']].map(([t, v, c]) => (
                  <div key={t as string} className="border border-slate-200 rounded-lg p-2.5 text-center">
                    <p className={`text-lg font-bold ${c}`}>{v as number}</p><p className="text-[10px] font-bold text-slate-400 uppercase">{t as string}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-600">
                {lectura.filas.length} documentos (colegio × concepto) después de quitar duplicados y años anteriores.
                {!cambios.primera && <> Contra la carga anterior: <b className="text-emerald-700">{cambios.nuevosVigentes} se pusieron al día</b> y <b className="text-red-600">{cambios.nuevosVencidos} dejaron de estar vigentes</b>.</>}
              </p>
              {lectura.colegiosNoReconocidos.length > 0 && (
                <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />No reconocí estos colegios y se omiten: {lectura.colegiosNoReconocidos.join(', ')}
                </p>
              )}
              {lectura.sinEquivalencia.length > 0 && (
                <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-2">
                  <p className="text-xs font-bold text-amber-800">Documentos nuevos del compliance — lígalos con un concepto del catálogo (se guarda para siempre):</p>
                  {lectura.sinEquivalencia.map(s => (
                    <div key={s.tipo} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <span className="text-xs text-slate-700">{s.tipo} <span className="text-slate-400">({s.veces})</span></span>
                      <select value={ligas[s.tipo] ?? ''} onChange={e => setLigas(l => ({ ...l, [s.tipo]: e.target.value }))}
                        className="text-xs border border-slate-200 rounded-md px-2 py-1.5 bg-white">
                        <option value="">Sin ligar (se omite)</option>
                        {conceptos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                      </select>
                    </div>
                  ))}
                  {faltanLigas.length > 0 && <p className="text-[11px] text-amber-700">Los que dejes sin ligar no se cargan.</p>}
                </div>
              )}
              {lectura.sinEquivalencia.length === 0 && lectura.colegiosNoReconocidos.length === 0 && (
                <p className="text-xs text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Todos los colegios y documentos se reconocieron.</p>
              )}
            </div>
          )}
        </div>
        <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-md">Cancelar</button>
          <button onClick={guardar} disabled={!lectura || trabajando !== null || lectura.filas.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-md text-sm font-bold hover:bg-slate-800 disabled:opacity-50">
            {trabajando === 'guardando' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Guardar carga
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Historial de cargas ──────────────────────────────────────────────────────
function ModalHistorial({ cargas, onClose }: { cargas: Carga[]; onClose: () => void }) {
  const ultimas = cargas.slice(0, 8).reverse(); // de la más antigua a la más reciente
  const pct = (c: Carga, col?: string) => {
    const x = col ? c.resumen?.colegios?.[col] : { vig: c.resumen?.vigentes ?? 0, exp: c.resumen?.por_expirar ?? 0, nov: c.resumen?.no_vigentes ?? 0 };
    if (!x) return null;
    const base = (x.vig ?? 0) + (x.exp ?? 0) + (x.nov ?? 0);
    return base ? Math.round((((x.vig ?? 0) + (x.exp ?? 0)) / base) * 100) : null;
  };
  const color = (p: number | null) => p == null ? 'text-slate-300' : p >= 80 ? 'text-emerald-600' : p >= 50 ? 'text-[#ED7102]' : 'text-red-600';
  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="font-bold text-slate-900">Historial de cargas</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 overflow-auto space-y-5">
          {cargas.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">Todavía no hay cargas.</p> : (
            <>
              <table className="w-full text-xs">
                <thead><tr className="text-[10px] uppercase text-slate-400 text-left border-b border-slate-100">
                  <th className="py-2">Corte</th><th>Archivo</th><th className="text-right">Renglones</th><th className="text-right">Vigentes</th><th className="text-right">Por expirar</th><th className="text-right">No vigentes</th><th className="text-right">Cumplimiento</th>
                </tr></thead>
                <tbody>{cargas.map(c => (
                  <tr key={c.id} className="border-b border-slate-50">
                    <td className="py-1.5 font-semibold">{formatFecha(c.fecha_corte)}</td>
                    <td className="text-slate-500 truncate max-w-[220px]">{c.archivo ?? '—'}</td>
                    <td className="text-right">{c.renglones}</td>
                    <td className="text-right text-emerald-700">{c.resumen?.vigentes ?? '—'}</td>
                    <td className="text-right text-amber-700">{c.resumen?.por_expirar ?? '—'}</td>
                    <td className="text-right text-red-600">{c.resumen?.no_vigentes ?? '—'}</td>
                    <td className={`text-right font-bold ${color(pct(c))}`}>{pct(c) ?? '—'}%</td>
                  </tr>
                ))}</tbody>
              </table>
              {ultimas.length > 1 && (
                <div>
                  <p className="text-xs font-bold text-[#00295A] uppercase tracking-wide mb-2">Evolución por colegio (últimas {ultimas.length} cargas)</p>
                  <table className="w-full text-xs">
                    <thead><tr className="text-[10px] uppercase text-slate-400 text-left border-b border-slate-100">
                      <th className="py-2">Colegio</th>{ultimas.map(c => <th key={c.id} className="text-right">{formatFecha(c.fecha_corte)}</th>)}
                    </tr></thead>
                    <tbody>{COLEGIOS_MA.map(col => (
                      <tr key={col.colegio} className="border-b border-slate-50">
                        <td className="py-1.5 font-semibold">{col.colegio}</td>
                        {ultimas.map(c => { const p = pct(c, col.colegio); return <td key={c.id} className={`text-right font-bold ${color(p)}`}>{p == null ? '—' : `${p}%`}</td>; })}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
