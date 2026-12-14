import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import PageHeader from '@/components/shared/PageHeader';
import { usePermissions } from '@/hooks/usePermissions';
import AccesoRestringido from '@/components/shared/AccesoRestringido';
import { COLEGIOS } from '@/lib/colegios';
import { AlertTriangle, Clock, CheckCircle2, Bell, X, Mail, UserPlus, Trash2 } from 'lucide-react';
import {
  useComplianceDocs, esRetraso, diasDiferencia, formatFecha,
  LoadingBlock, ErrorBlock, DetalleModal,
  type ComplianceDoc,
} from '@/lib/complianceShared';

interface SysUser { user_email: string; nombre: string | null; territorio: string | null; colegio: string | null; puesto: string | null; }
interface NotifRecipient { id: string; email: string; nombre: string | null; colegio: string | null; territorio: string | null; activo: boolean; created_at: string; }

const inputCls = "w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:ring-2 focus:ring-slate-900 focus:outline-none bg-white";
const COLEGIOS_MA = COLEGIOS.filter(c => c.colegio.startsWith('MA '));
/** Administrador(a) o auxiliar del colegio: son quienes reciben los avisos de su colegio. */
const esAdminAux = (puesto?: string | null) => /^\s*(admin|aux)/i.test(puesto ?? '');

function Interruptor({ activo, onClick, disabled }: { activo: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} title={activo ? 'Recibe avisos (clic para quitar)' : 'No recibe avisos (clic para activar)'}
      className={`relative w-10 h-5 rounded-full transition-colors shrink-0 disabled:opacity-50 ${activo ? 'bg-emerald-500' : 'bg-slate-300'}`}>
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${activo ? 'translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

function NotificacionesModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [usuarioTodos, setUsuarioTodos] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [verOtros, setVerOtros] = useState<Record<string, boolean>>({});

  const { data: recipients = [], isLoading: loadingRecipients } = useQuery({
    queryKey: ['compliance_notification_recipients'],
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_notification_recipients').select('*').order('created_at');
      if (error) throw error;
      return (data ?? []) as NotifRecipient[];
    },
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ['sys_users_compliance_notif'],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_permissions').select('user_email, nombre, territorio, colegio, puesto');
      if (error) throw error;
      return (data ?? []) as SysUser[];
    },
  });

  const clave = (email: string, colegio: string | null) => `${email.toLowerCase()}|${colegio ?? ''}`;
  const porClave = useMemo(() => new Map(recipients.map(r => [clave(r.email, r.colegio), r])), [recipients]);
  const activoEn = (email: string, colegio: string | null) => !!porClave.get(clave(email, colegio))?.activo;

  // Usuarios de cada colegio: administradores y auxiliares primero
  const usuariosPorColegio = useMemo(() => {
    const m = new Map<string, SysUser[]>();
    allUsers.forEach(u => {
      if (!u.colegio || !u.colegio.startsWith('MA ')) return;
      if (!m.has(u.colegio)) m.set(u.colegio, []);
      m.get(u.colegio)!.push(u);
    });
    m.forEach(lista => lista.sort((a, b) => Number(esAdminAux(b.puesto)) - Number(esAdminAux(a.puesto)) || (a.nombre ?? '').localeCompare(b.nombre ?? '')));
    return m;
  }, [allUsers]);

  const refrescar = () => queryClient.invalidateQueries({ queryKey: ['compliance_notification_recipients'] });

  // Activa (o desactiva) a varias personas a la vez en sus colegios
  const fijar = useMutation({
    mutationFn: async ({ filas, activo }: { filas: { user: SysUser; colegio: string | null }[]; activo: boolean }) => {
      const existentes = filas.map(f => porClave.get(clave(f.user.user_email, f.colegio))).filter((r): r is NotifRecipient => !!r);
      const nuevas = activo ? filas.filter(f => !porClave.get(clave(f.user.user_email, f.colegio))) : [];
      if (existentes.length) {
        const { error } = await supabase.from('compliance_notification_recipients').update({ activo }).in('id', existentes.map(r => r.id));
        if (error) throw error;
      }
      if (nuevas.length) {
        const { error } = await supabase.from('compliance_notification_recipients').insert(nuevas.map(f => ({
          email: f.user.user_email.toLowerCase().trim(),
          nombre: f.user.nombre ?? f.user.user_email,
          colegio: f.colegio,
          territorio: f.colegio ? (COLEGIOS.find(c => c.colegio === f.colegio)?.territorio ?? null) : null,
          activo: true,
        })));
        if (error) throw error;
      }
      return filas.length;
    },
    onSuccess: (n, { activo, filas }) => {
      refrescar();
      if (filas.length > 1) toast.success(`${n} destinatario${n === 1 ? '' : 's'} ${activo ? 'activado' : 'desactivado'}${n === 1 ? '' : 's'}`);
    },
    onError: (err: any) => toast.error(err?.message ?? 'No se pudo actualizar'),
  });

  const eliminar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('compliance_notification_recipients').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { refrescar(); toast.success('Destinatario eliminado'); },
  });

  // Administradores y auxiliares que todavía no reciben avisos de su colegio
  const pendientesAdminAux = (colegio: string) =>
    (usuariosPorColegio.get(colegio) ?? []).filter(u => esAdminAux(u.puesto) && !activoEn(u.user_email, colegio)).map(user => ({ user, colegio }));
  const todosPendientes = COLEGIOS_MA.flatMap(c => pendientesAdminAux(c.colegio));
  const colegiosConAviso = COLEGIOS_MA.filter(c => recipients.some(r => r.colegio === c.colegio && r.activo)).length;

  const generales = recipients.filter(r => !r.colegio);
  const hayGeneralActivo = generales.some(r => r.activo);
  const q = busqueda.trim().toLowerCase();
  const colegiosVisibles = COLEGIOS_MA.filter(c => !q || c.colegio.toLowerCase().includes(q)
    || (usuariosPorColegio.get(c.colegio) ?? []).some(u => (u.nombre ?? '').toLowerCase().includes(q) || u.user_email.toLowerCase().includes(q)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-200" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-slate-700" />
            <div>
              <h3 className="font-bold text-slate-900">Notificaciones de Cumplimiento</h3>
              <p className="text-xs text-slate-500 mt-0.5">Quién recibe avisos de vencidos y por vencer, por colegio</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
        </div>

        <div className="overflow-y-auto flex-1">
          <div className="mx-5 mt-4 bg-blue-50 border border-blue-200 rounded-lg p-3 flex gap-3">
            <Mail className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="text-xs text-blue-700 leading-relaxed">
              <p><strong>Vencidos:</strong> lunes y jueves, 8:00 AM.</p>
              <p><strong>Por vencer:</strong> lunes, 8:30 AM — se repite cada semana mientras el documento siga dentro de los 2 meses antes de su vencimiento.</p>
              <p className="mt-1">Los fines de semana no se envía nada. Cada persona recibe solo los documentos de su colegio.</p>
            </div>
          </div>

          {/* ── Resumen y activación masiva ── */}
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-xs text-slate-600"><strong className="text-slate-900">{colegiosConAviso}</strong> de {COLEGIOS_MA.length} colegios con alguien que recibe avisos</p>
              <button onClick={() => fijar.mutate({ filas: todosPendientes, activo: true })} disabled={fijar.isPending || todosPendientes.length === 0}
                className="px-3 py-2 bg-slate-900 text-white rounded-md text-xs font-bold hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                {todosPendientes.length ? `Activar administradores y auxiliares de todos (${todosPendientes.length})` : 'Administradores y auxiliares ya activos'}
              </button>
            </div>
            <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar colegio o persona..." className={inputCls} />
          </div>

          {loadingRecipients ? (
            <div className="py-8 text-center"><p className="text-sm text-slate-400">Cargando...</p></div>
          ) : (
            <>
              {/* ── Por colegio ── */}
              {(['NORTE', 'MEXICO'] as const).map(terr => {
                const lista = colegiosVisibles.filter(c => c.territorio === terr);
                if (!lista.length) return null;
                return (
                  <div key={terr}>
                    <p className="px-5 pt-4 pb-1 text-[11px] font-black uppercase tracking-wider text-slate-500">Territorio {terr === 'MEXICO' ? 'México' : 'Norte'}</p>
                    <div className="divide-y divide-slate-100">
                      {lista.map(c => {
                        const usuarios = usuariosPorColegio.get(c.colegio) ?? [];
                        const adminAux = usuarios.filter(u => esAdminAux(u.puesto));
                        const otros = usuarios.filter(u => !esAdminAux(u.puesto));
                        const correosUsuarios = new Set(usuarios.map(u => u.user_email.toLowerCase()));
                        const sueltos = recipients.filter(r => r.colegio === c.colegio && !correosUsuarios.has(r.email.toLowerCase()));
                        const pendientes = pendientesAdminAux(c.colegio);
                        const activos = recipients.filter(r => r.colegio === c.colegio && r.activo).length;
                        const mostrarOtros = verOtros[c.colegio] || otros.some(u => activoEn(u.user_email, c.colegio));
                        const fila = (u: SysUser) => {
                          const on = activoEn(u.user_email, c.colegio);
                          return (
                            <div key={u.user_email} className="flex items-center gap-3 py-1.5">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${on ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                                {(u.nombre || u.user_email).charAt(0).toUpperCase()}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-slate-800 truncate">{u.nombre || '—'} <span className="text-[11px] font-normal text-slate-400">· {u.puesto?.trim() || 'Sin puesto'}</span></p>
                                <p className="text-xs text-slate-500 truncate">{u.user_email}</p>
                              </div>
                              <Interruptor activo={on} disabled={fijar.isPending} onClick={() => fijar.mutate({ filas: [{ user: u, colegio: c.colegio }], activo: !on })} />
                            </div>
                          );
                        };
                        return (
                          <div key={c.colegio} className="px-5 py-3">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <p className="text-sm font-bold text-slate-900">{c.colegio}
                                <span className={`ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full ${activos ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                                  {activos ? `${activos} recibe${activos === 1 ? '' : 'n'} avisos` : 'Sin destinatario'}
                                </span>
                              </p>
                              {pendientes.length > 0 && (
                                <button onClick={() => fijar.mutate({ filas: pendientes, activo: true })} disabled={fijar.isPending}
                                  className="text-xs font-bold text-blue-700 hover:underline disabled:opacity-40">Activar admin. y aux.</button>
                              )}
                            </div>
                            {adminAux.length === 0 && <p className="text-xs text-slate-400 py-1">Sin administrador ni auxiliar registrado en el sistema.</p>}
                            {adminAux.map(fila)}
                            {otros.length > 0 && (mostrarOtros
                              ? otros.map(fila)
                              : <button onClick={() => setVerOtros(v => ({ ...v, [c.colegio]: true }))} className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 mt-1">+ Otros usuarios del colegio ({otros.length})</button>)}
                            {sueltos.map(r => (
                              <div key={r.id} className="flex items-center gap-3 py-1.5">
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold text-slate-800 truncate">{r.nombre || '—'} <span className="text-[11px] font-normal text-slate-400">· ya no está registrado en este colegio</span></p>
                                  <p className="text-xs text-slate-500 truncate">{r.email}</p>
                                </div>
                                <button onClick={() => eliminar.mutate(r.id)} disabled={eliminar.isPending} className="text-red-400 hover:text-red-600 p-1"><Trash2 className="w-4 h-4" /></button>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* ── Reciben de todos los colegios ── */}
              <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/60">
                <p className="text-xs font-bold text-slate-500 uppercase mb-2">Reciben avisos de TODOS los colegios</p>
                {!hayGeneralActivo && recipients.some(r => r.activo) && (
                  <p className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-2 flex gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />Agrégate aquí para seguir recibiendo el resumen de todos los colegios: en cuanto hay destinatarios, el correo admin por defecto deja de recibirlo.
                  </p>
                )}
                {generales.map(r => (
                  <div key={r.id} className="flex items-center gap-3 py-1.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{r.nombre || '—'}</p>
                      <p className="text-xs text-slate-500 truncate">{r.email}</p>
                    </div>
                    <Interruptor activo={r.activo} disabled={fijar.isPending}
                      onClick={() => fijar.mutate({ filas: [{ user: { user_email: r.email, nombre: r.nombre, territorio: null, colegio: null, puesto: null }, colegio: null }], activo: !r.activo })} />
                    <button onClick={() => eliminar.mutate(r.id)} disabled={eliminar.isPending} className="text-red-400 hover:text-red-600 p-1"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
                <div className="flex gap-2 mt-2">
                  <select value={usuarioTodos} onChange={e => setUsuarioTodos(e.target.value)} className={inputCls + ' flex-1'}>
                    <option value="">Agregar a alguien que reciba todos los colegios...</option>
                    {allUsers.filter(u => !porClave.has(clave(u.user_email, null)))
                      .sort((a, b) => (a.nombre ?? a.user_email).localeCompare(b.nombre ?? b.user_email))
                      .map(u => <option key={u.user_email} value={u.user_email}>{u.nombre || u.user_email} — {u.user_email}</option>)}
                  </select>
                  <button onClick={() => { const u = allUsers.find(x => x.user_email === usuarioTodos); if (u) fijar.mutate({ filas: [{ user: u, colegio: null }], activo: true }, { onSuccess: () => { setUsuarioTodos(''); toast.success('Destinatario agregado'); } }); }}
                    disabled={fijar.isPending || !usuarioTodos}
                    className="px-3 py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4" />Agregar
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CumplimientoAlertas() {
  const { isAdmin, can } = usePermissions();
  const { data: docs = [], isLoading, isError, refetch } = useComplianceDocs();
  const hoy = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const [detalle, setDetalle] = useState<ComplianceDoc | null>(null);
  const [showNotif, setShowNotif] = useState(false);

  const vencidos = useMemo(() => {
    return docs
      .filter(d => esRetraso(d, hoy))
      .map(d => ({ ...d, dias: -diasDiferencia(d.fecha_limite_recepcion as string, hoy) }))
      .sort((a, b) => b.dias - a.dias);
  }, [docs, hoy]);

  const porExpirar = useMemo(() => {
    return docs
      .filter(d => d.vigente === 'Por expirar' && d.vigente_hasta)
      .map(d => ({ ...d, dias: diasDiferencia(d.vigente_hasta as string, hoy) }))
      .sort((a, b) => a.dias - b.dias);
  }, [docs, hoy]);

  // Periodicidad de cada documento — igual que en Documentos.
  const { data: conceptos = [] } = useQuery({
    queryKey: ['compliance_conceptos_periodicidad'],
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_conceptos').select('id, nombre, periodicidad');
      if (error) throw error;
      return (data ?? []) as { id: string; nombre: string; periodicidad: string }[];
    },
  });
  const { data: periodicidadesColegio = [] } = useQuery({
    queryKey: ['compliance_periodicidad_colegio_lite'],
    queryFn: async () => {
      const { data, error } = await supabase.from('compliance_periodicidad_colegio').select('colegio, concepto_id, periodicidad');
      if (error) throw error;
      return (data ?? []) as { colegio: string; concepto_id: string; periodicidad: string }[];
    },
  });
  const getPeriodicidad = (colegio: string, tipoDocumento: string): string | undefined => {
    const concepto = conceptos.find(c => c.nombre === tipoDocumento);
    if (!concepto) return undefined;
    const override = periodicidadesColegio.find(p => p.colegio === colegio && p.concepto_id === concepto.id);
    return override?.periodicidad ?? concepto.periodicidad;
  };

  if (!isAdmin && !can('ver_cumplimiento')) {
    return (
      <div className="p-6 lg:p-8 max-w-[1700px] mx-auto">
        <PageHeader title="Alertas" subtitle="Documentos vencidos y por expirar — priorizados de mayor a menor urgencia" />
        <AccesoRestringido />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-[1700px] mx-auto">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader title="Alertas" subtitle="Documentos vencidos y por expirar — priorizados de mayor a menor urgencia" />
        <button onClick={() => setShowNotif(true)}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 mt-1">
          <Bell className="w-3.5 h-3.5" /> Notificaciones
        </button>
      </div>

      {isError ? <ErrorBlock onRetry={() => refetch()} /> : isLoading ? <LoadingBlock /> : (
        vencidos.length === 0 && porExpirar.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            </div>
            <h2 className="text-lg font-bold text-[#00295A] mb-2">Sin alertas activas</h2>
            <p className="text-sm text-slate-500">Ningún documento está vencido o por expirar en este momento.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {vencidos.length > 0 && (
              <div className="bg-white border border-red-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-red-100 bg-red-50 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <p className="text-xs font-bold text-red-700 uppercase tracking-wide">
                    Vencidos — {vencidos.length} documento{vencidos.length !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
                  {vencidos.map(d => (
                    <div key={d.id} className="flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-slate-50" onClick={() => setDetalle(d)}>
                      <div className="min-w-0">
                        <p className="text-sm text-slate-800 truncate">{d.tipo_documento}</p>
                        <p className="text-[11px] text-slate-400">{d.colegio.replace('Mano Amiga ', '')} · {d.territorio} · vencía {formatFecha(d.fecha_limite_recepcion)}{d.responsable ? ` · ${d.responsable}` : ''}</p>
                      </div>
                      <span className="text-xs font-bold text-white bg-red-600 px-2.5 py-1 rounded-full whitespace-nowrap ml-3">
                        {d.dias} día{d.dias !== 1 ? 's' : ''} de retraso
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {porExpirar.length > 0 && (
              <div className="bg-white border border-amber-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-amber-100 bg-amber-50 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#ED7102]" />
                  <p className="text-xs font-bold text-[#ED7102] uppercase tracking-wide">
                    Por expirar — {porExpirar.length} documento{porExpirar.length !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
                  {porExpirar.map(d => (
                    <div key={d.id} className="flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-slate-50" onClick={() => setDetalle(d)}>
                      <div className="min-w-0">
                        <p className="text-sm text-slate-800 truncate">{d.tipo_documento}</p>
                        <p className="text-[11px] text-slate-400">{d.colegio.replace('Mano Amiga ', '')} · {d.territorio} · vence {formatFecha(d.vigente_hasta)}{d.responsable ? ` · ${d.responsable}` : ''}</p>
                      </div>
                      <span className="text-xs font-bold text-white bg-[#ED7102] px-2.5 py-1 rounded-full whitespace-nowrap ml-3">
                        {d.dias} día{d.dias !== 1 ? 's' : ''} restantes
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      )}

      {detalle && <DetalleModal doc={detalle} onClose={() => setDetalle(null)} onSaved={() => setDetalle(null)} periodicidad={getPeriodicidad(detalle.colegio, detalle.tipo_documento)} />}
      {showNotif && <NotificacionesModal onClose={() => setShowNotif(false)} />}
    </div>
  );
}

