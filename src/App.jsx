import React, { useState, useEffect } from 'react';
import { Toaster } from 'sonner';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClientInstance } from '@/lib/query-client';
import { BrowserRouter as Router, Route, Routes, Navigate, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';

// Mapa de permisos "ver_X" → ruta
const PERM_ROUTES = [
  { perm: 'ver_dashboard',          route: '/'              },
  { perm: 'ver_tickets',            route: '/tickets'       },
  { perm: 'ver_proyectos',          route: '/proyectos'     },
  { perm: 'ver_anteproyectos',      route: '/anteproyectos' },
  { perm: 'ver_calendario',         route: '/calendario'    },
  { perm: 'ver_solicitud_proyecto', route: '/solicitud'     },
  { perm: 'ver_solicitud_proyecto', route: '/protocolo'     },
  { perm: 'ver_reportes',           route: '/reportes'      },
  { perm: 'ver_sol',                route: '/sol'           },
  { perm: 'sol_recorridos',         route: '/sol/recorrido' },
  { perm: 'autorizar_ticket_mas_fma', route: '/ticket-mas'  },
];

function getFirstRoute(permissions, isAdmin) {
  if (isAdmin) return '/';
  for (const { perm, route } of PERM_ROUTES) {
    if (permissions?.[perm] === true) return route;
  }
  return '/solicitud'; // fallback
}

import { supabase } from '@/lib/supabaseClient';
import { logAudit } from '@/lib/audit';
import PageNotFound from './lib/PageNotFound';
import AppLayout from '@/components/layout/AppLayout';
import Dashboard from '@/pages/Dashboard';
import Projects from '@/pages/Projects';
import ProjectDetail from '@/pages/ProjectDetail';
import Anteproyectos from '@/pages/Anteproyectos';
import Tickets from '@/pages/Tickets';
import SolicitudProyecto from '@/pages/SolicitudProyecto';
import ProtocoloProyectos from '@/pages/ProtocoloProyectos';
import TicketMAS from '@/pages/TicketMAS';
import SolicitudesRecibidas from '@/pages/SolicitudesRecibidas';
import Reports from '@/pages/Reports';
import UserManagement from '@/pages/UserManagement';
import Accesos from '@/pages/Accesos';
import Auditoria from '@/pages/Auditoria';
import CumplimientoDashboard from '@/pages/CumplimientoDashboard';
import CumplimientoVigencias from '@/pages/CumplimientoVigencias';
import CumplimientoCatalogo from '@/pages/CumplimientoCatalogo';
import CostosLista from '@/pages/CostosLista';
import JornadaPresupuestal from '@/pages/JornadaPresupuestal';
import CumplimientoReportesEjecutivos from '@/pages/CumplimientoReportesEjecutivos';
import CumplimientoAlertas from '@/pages/CumplimientoAlertas';
import CumplimientoSeguimiento from '@/pages/CumplimientoSeguimiento';
import SoloCoordinacionCN from '@/components/shared/SoloCoordinacionCN';
import MinutasCN from '@/pages/MinutasCN';
import SolicitudCN from '@/pages/SolicitudCN';
import SolicitudesCNRecibidas from '@/pages/SolicitudesCNRecibidas';
import TramitesCN from '@/pages/TramitesCN';
import TramiteCNDetail from '@/pages/TramiteCNDetail';
import TicketMASCN from '@/pages/TicketMASCN';
import ReportarProblema from '@/pages/ReportarProblema';
import Minutas from '@/pages/Minutas';
import CalendarioMantenimiento from '@/pages/CalendarioMantenimiento';
import Presupuestos from '@/pages/Presupuestos';
import ProveedoresObras from '@/pages/ProveedoresObras';
import ProyectosRemanente from '@/pages/ProyectosRemanente';

// --- NUEVO IMPORT ---
import Directorio from '@/pages/Directorio';
import Capacitacion from '@/pages/Capacitacion';
import CapacitacionVideo from '@/pages/CapacitacionVideo';
import Insumos from '@/pages/Insumos';
import Nexus from '@/pages/Nexus';
import LevantamientoNacional from '@/pages/LevantamientoNacional';
import SolDashboard from '@/pages/SolDashboard';
import SolInspecciones from '@/pages/SolInspecciones';
import SolInspeccionDetail from '@/pages/SolInspeccionDetail';
import SolHallazgos from '@/pages/SolHallazgos';
import SolTarjetasRojas from '@/pages/SolTarjetasRojas';
import SolComites from '@/pages/SolComites';
import SolGuardianes from '@/pages/SolGuardianes';
import SolReconocimientos from '@/pages/SolReconocimientos';
import SolCatalogo from '@/pages/SolCatalogo';
import SolVoluntariado from '@/pages/SolVoluntariado';
import SolRecorrido from '@/pages/SolRecorrido';
import SolJornadas from '@/pages/SolJornadas';
import SolFirmas from '@/pages/SolFirmas';
import PWAUpdatePrompt from '@/components/PWAUpdatePrompt';
import AccesoRestringido from '@/components/shared/AccesoRestringido';

const inputClass = "w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:ring-2 focus:ring-slate-900 focus:outline-none bg-white";

// ─── Página establecer contraseña ─────────────────────────────────────────────
function SetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [loading, setLoading]   = useState(false);
  const [verifying, setVerifying] = useState(true);
  const [verified, setVerified] = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    const params = new URLSearchParams(hash.replace('#', ''));
    const type  = params.get('type');

    // Caso 1: Supabase ya procesó el enlace y redirigió con access_token en el hash
    // supabase-js establece la sesión automáticamente — solo verificamos que exista
    if (params.get('access_token') && (type === 'invite' || type === 'recovery')) {
      // Pequeño delay para que supabase-js termine de establecer la sesión
      setTimeout(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session) {
            setVerified(true);
          } else {
            setError('El link de invitación es inválido o expiró. Solicita uno nuevo al administrador.');
          }
          setVerifying(false);
        });
      }, 300);
      return;
    }

    // Caso 2: Hash contiene token_hash (flujo PKCE) — verificar OTP directamente
    const tokenHash = params.get('token_hash') || params.get('token');
    if (tokenHash && (type === 'invite' || type === 'recovery')) {
      supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type === 'invite' ? 'invite' : 'recovery',
      }).then(({ error }) => {
        if (error) {
          setError('El link de invitación es inválido o expiró. Solicita uno nuevo al administrador.');
        } else {
          setVerified(true);
        }
        setVerifying(false);
      });
      return;
    }

    // Caso 3: Sin hash — verificar si ya hay sesión activa (ej: usuario vuelve a la página)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setVerified(true);
      } else {
        setError('No se encontró un link válido. Usa el enlace del correo de invitación.');
      }
      setVerifying(false);
    });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password !== confirm) { setError('Las contraseñas no coinciden'); return; }
    if (password.length < 6)  { setError('Mínimo 6 caracteres'); return; }
    setLoading(true);
    setError('');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError(error.message);
    } else {
      setSuccess(true);
      const { data: { user } } = await supabase.auth.getUser();
      logAudit({
        accion: 'invitacion_aceptada',
        modulo: 'usuarios',
        registro_id:  user?.id ?? null,
        registro_ref: user?.email ?? null,
      });
    }
    setLoading(false);
  };

  if (verifying) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 w-full max-w-sm p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-lg font-black text-slate-900 mb-2">¡Contraseña establecida!</h2>
          <p className="text-sm text-slate-500 mb-6">Ya puedes iniciar sesión con tu correo y contraseña.</p>
          <SmartRedirectButton />
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #00295A 0%, #0E1B2A 60%, #00295A 100%)' }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />
      <div className="bg-white rounded-xl shadow-2xl border-t-4 border-t-[#ED7102] w-full max-w-sm p-8 relative">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-display font-semibold text-slate-900 uppercase tracking-tight">Sistema RCMA</h1>
          <p className="text-sm text-slate-500 mt-1">Establece tu contraseña de acceso</p>
        </div>
        {error && !verified ? (
          <div className="text-center">
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-4">{error}</p>
            <a href="/" className="text-sm text-slate-600 underline">Volver al inicio</a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Nueva contraseña</label>
              <input type="password" required className={inputClass} value={password}
                onChange={e => setPassword(e.target.value)} placeholder="Mínimo 6 caracteres" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Confirmar contraseña</label>
              <input type="password" required className={inputClass} value={confirm}
                onChange={e => setConfirm(e.target.value)} placeholder="Repite tu contraseña" />
            </div>
            {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>}
            <button type="submit" disabled={loading || !verified}
              className="w-full py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors">
              {loading ? 'Guardando...' : 'Establecer contraseña'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function SmartRedirectButton() {
  const { can, isAdmin, permsRecord } = usePermissions();
  const target = getFirstRoute(permsRecord, isAdmin);
  return (
    <a href={target} className="block w-full py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 transition-colors text-center">
      Ir al Sistema
    </a>
  );
}

function LoginPage() {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  // ── Recuperar contraseña ───────────────────────────────────────────────────
  const [showForgot, setShowForgot]         = useState(false);
  const [forgotEmail, setForgotEmail]       = useState('');
  const [forgotEmail2, setForgotEmail2]     = useState('');
  const [forgotEdit, setForgotEdit]         = useState({ c1: false, c2: false });
  const [forgotLoading, setForgotLoading]   = useState(false);
  const [forgotSuccess, setForgotSuccess]   = useState(false);
  const [forgotError, setForgotError]       = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
    } else if (data?.user) {
      logAudit({
        accion: 'login',
        modulo: 'usuarios',
        registro_id:  data.user.id,
        registro_ref: data.user.email ?? null,
      });
    }
    setLoading(false);
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setForgotError('');
    const correo  = forgotEmail.trim().toLowerCase();
    const correo2 = forgotEmail2.trim().toLowerCase();
    if (correo !== correo2) {
      setForgotError('Los correos no coinciden. Escríbelos de nuevo.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      setForgotError('Escribe un correo válido.');
      return;
    }
    setForgotLoading(true);
    // Verifica que el correo exista en los usuarios del sistema antes de enviar el enlace
    const { data: existe, error: errCheck } = await supabase.rpc('email_registrado_rcma', { p_email: correo });
    if (errCheck) {
      setForgotError('No se pudo verificar el correo. Intenta de nuevo en un momento.');
      setForgotLoading(false);
      return;
    }
    if (!existe) {
      setForgotError('Este correo no está registrado en el Sistema RCMA. Revisa que esté bien escrito o contacta a la Coordinación de Obras.');
      setForgotLoading(false);
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(correo, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      setForgotError(error.status === 429
        ? 'Ya se envió un enlace hace unos segundos. Espera un momento e intenta de nuevo.'
        : error.message);
    } else {
      setForgotEmail(correo);
      setForgotSuccess(true);
    }
    setForgotLoading(false);
  };

  // Campos de correo que se deben escribir a mano: sin autocompletar, pegar ni arrastrar
  const sinAutollenado = {
    type: 'text', inputMode: 'email', autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'none', spellCheck: false,
    onPaste: e => e.preventDefault(), onDrop: e => e.preventDefault(),
  };
  // Solo acepta lo que se teclea; rechaza autollenado del navegador, sugerencias, pegar y arrastrar
  const soloTecleado = (setter) => (e) => {
    const t = e.nativeEvent?.inputType;
    if (!t || t === 'insertReplacementText' || t.startsWith('insertFrom')) {
      setForgotError('Escribe tu correo a mano; no se permite autollenar ni pegar.');
      return;
    }
    if (forgotError) setForgotError('');
    setter(e.target.value);
  };
  const cerrarForgot = () => {
    setShowForgot(false); setForgotSuccess(false); setForgotError('');
    setForgotEmail(''); setForgotEmail2(''); setForgotEdit({ c1: false, c2: false });
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #00295A 0%, #0E1B2A 60%, #00295A 100%)' }}
    >
      {/* Textura sutil tipo plano arquitectónico */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />
      <div className="bg-white rounded-xl shadow-2xl border-t-4 border-t-[#ED7102] w-full max-w-sm p-8 relative">

        {/* Logo + Título */}
        <div className="text-center mb-8">
          <img
            src="/logo.png"
            alt="Mano Amiga"
            className="mx-auto mb-4 h-16 w-auto object-contain"
          />
          <h1 className="text-2xl font-display font-semibold text-slate-900 uppercase tracking-tight">Sistema RCMA</h1>
          <p className="text-sm text-slate-500 mt-1">Coordinación de Obras</p>
        </div>

        {/* ── Modal: Recuperar contraseña ── */}
        {showForgot ? (
          <div>
            {forgotSuccess ? (
              <div className="text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
                  <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-slate-800">¡Correo enviado!</p>
                <p className="text-xs text-slate-500">Revisa tu bandeja de entrada en <span className="font-medium text-slate-700">{forgotEmail}</span> y sigue el enlace para restablecer tu contraseña.</p>
                <button
                  onClick={cerrarForgot}
                  className="w-full py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 transition-colors">
                  Volver al inicio de sesión
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <p className="text-sm text-slate-600 mb-4">Escribe tu correo dos veces y te enviaremos un enlace para restablecer tu contraseña.</p>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Correo electrónico</label>
                  <input {...sinAutollenado} required name="rcma-reset-correo" className={inputClass}
                    readOnly={!forgotEdit.c1} onFocus={() => setForgotEdit(v => ({ ...v, c1: true }))}
                    value={forgotEmail} onChange={soloTecleado(setForgotEmail)} placeholder="tu@manoamiga.edu.mx" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Confirma tu correo</label>
                  <input {...sinAutollenado} required name="rcma-reset-confirma" className={inputClass}
                    readOnly={!forgotEdit.c2} onFocus={() => setForgotEdit(v => ({ ...v, c2: true }))}
                    value={forgotEmail2} onChange={soloTecleado(setForgotEmail2)} placeholder="Escríbelo de nuevo" />
                  <p className="text-[11px] text-slate-400 mt-1">Escríbelo a mano: no se permite pegar ni autocompletar.</p>
                </div>
                {forgotError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{forgotError}</p>}
                <button type="submit" disabled={forgotLoading}
                  className="w-full py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors">
                  {forgotLoading ? 'Enviando...' : 'Enviar enlace'}
                </button>
                <button type="button" onClick={cerrarForgot}
                  className="w-full py-2 text-slate-500 text-sm hover:text-slate-700 transition-colors">
                  Cancelar
                </button>
              </form>
            )}
          </div>
        ) : (
          /* ── Formulario de Login ── */
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-bold text-slate-500 uppercase mb-1">Correo electrónico</label>
              <input id="email" type="email" required autoComplete="email" className={inputClass}
                value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@correo.com" />
            </div>
            <div>
              <label htmlFor="password" className="block text-xs font-bold text-slate-500 uppercase mb-1">Contraseña</label>
              <input id="password" type="password" required autoComplete="current-password" className={inputClass}
                value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
            </div>
            {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>}
            <button type="submit" disabled={loading}
              className="w-full py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors">
              {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
            <div className="text-center">
              <button type="button" onClick={() => { cerrarForgot(); setShowForgot(true); }}
                className="text-xs text-slate-500 hover:text-slate-800 underline underline-offset-2 transition-colors">
                ¿Olvidaste tu contraseña?
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function AuthHashHandler() {
  const navigate = useNavigate();

  useEffect(() => {
    const hash = window.location.hash;

    if (hash.includes('type=recovery') || hash.includes('type=invite')) {
      navigate(`/reset-password${hash}`, { replace: true });
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password', { replace: true });
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  return null;
}

// Bloquea una sección para quien no tiene el permiso (aunque entre con el link directo)
function ConPermiso({ permiso, soloAdmin = false, children }) {
  const { can, isAdmin, permsRecord } = usePermissions();
  if (isAdmin) return children;
  if (permsRecord === undefined) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }
  if (!soloAdmin && can(permiso)) return children;
  return <AccesoRestringido />;
}

function ProtectedDashboard() {
  const { can, isAdmin, permsRecord } = usePermissions();
  if (isAdmin || can('ver_dashboard')) return <Dashboard />;
  // Mientras cargan los permisos no se redirige (antes mandaba a /solicitud por error al iniciar sesión)
  if (permsRecord === undefined) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }
  const target = getFirstRoute(permsRecord, isAdmin);
  return <Navigate to={target} replace />;
}

function AuthenticatedApp() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-white">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
    <Routes>
      <Route path="/reset-password" element={<SetPasswordPage />} />
      {!user ? (
        <Route path="*" element={<LoginPage />} />
      ) : (
        <Route element={<AppLayout />}>
          <Route path="/"                   element={<ProtectedDashboard />} />
          <Route path="/tickets"            element={<ConPermiso permiso="ver_tickets"><Tickets /></ConPermiso>} />
          <Route path="/proyectos"          element={<ConPermiso permiso="ver_proyectos"><Projects /></ConPermiso>} />
          <Route path="/proveedores"        element={<ConPermiso permiso="ver_proveedores"><ProveedoresObras /></ConPermiso>} />
          <Route path="/remanente"          element={<ConPermiso permiso="ver_remanente"><ProyectosRemanente /></ConPermiso>} />
          <Route path="/proyectos/:id"      element={<ConPermiso permiso="ver_proyectos"><ProjectDetail /></ConPermiso>} />
          <Route path="/anteproyectos"      element={<ConPermiso permiso="ver_anteproyectos"><Anteproyectos /></ConPermiso>} />
          <Route path="/solicitud"           element={<ConPermiso permiso="ver_solicitud_proyecto"><SolicitudProyecto /></ConPermiso>} />
          <Route path="/protocolo"           element={<ProtocoloProyectos />} />
          <Route path="/ticket-mas"          element={<TicketMAS />} />
          <Route path="/solicitudes"         element={<ConPermiso permiso="ver_solicitudes_recibidas"><SolicitudesRecibidas /></ConPermiso>} />
          <Route path="/reportes"            element={<ConPermiso permiso="ver_reportes"><Reports /></ConPermiso>} />
          <Route path="/usuarios"           element={<ConPermiso soloAdmin><UserManagement /></ConPermiso>} />
          <Route path="/accesos"            element={<Accesos />} />
          <Route path="/auditoria"          element={<Auditoria />} />
          <Route path="/cumplimiento"              element={<SoloCoordinacionCN><CumplimientoDashboard /></SoloCoordinacionCN>} />
          <Route path="/cumplimiento/vigencias"     element={<CumplimientoVigencias />} />
          {/* Documentos, Panel General y Mis Documentos se reemplazaron por Vigencias (descarga masiva del compliance) */}
          <Route path="/cumplimiento/panel-general" element={<Navigate to="/cumplimiento/vigencias" replace />} />
          <Route path="/cumplimiento/documentos"    element={<Navigate to="/cumplimiento/vigencias" replace />} />
          <Route path="/cumplimiento/catalogo"      element={<SoloCoordinacionCN><CumplimientoCatalogo /></SoloCoordinacionCN>} />
          <Route path="/cumplimiento/mis-documentos" element={<Navigate to="/cumplimiento/vigencias" replace />} />
          <Route path="/cumplimiento/costos"        element={<CostosLista />} />
          <Route path="/cumplimiento/jornada-presupuestal" element={<JornadaPresupuestal />} />
          <Route path="/cumplimiento/reportes-ejecutivos" element={<SoloCoordinacionCN><CumplimientoReportesEjecutivos /></SoloCoordinacionCN>} />
          <Route path="/cumplimiento/alertas"       element={<SoloCoordinacionCN><CumplimientoAlertas /></SoloCoordinacionCN>} />
          <Route path="/cumplimiento/seguimiento"   element={<SoloCoordinacionCN><CumplimientoSeguimiento /></SoloCoordinacionCN>} />
          <Route path="/cumplimiento/minutas"       element={<MinutasCN />} />
          <Route path="/cumplimiento/solicitud-cn"    element={<SolicitudCN />} />
          <Route path="/cumplimiento/solicitudes-cn"  element={<SolicitudesCNRecibidas />} />
          <Route path="/cumplimiento/tramites"        element={<TramitesCN />} />
          <Route path="/cumplimiento/tramites/:id"    element={<TramiteCNDetail />} />
          <Route path="/cumplimiento/ticket-mas-cn"    element={<TicketMASCN />} />
          <Route path="/reportar-problema"  element={<ReportarProblema />} />
          <Route path="/minutas"            element={<ConPermiso permiso="ver_minutas"><Minutas /></ConPermiso>} />
          <Route path="/calendario"         element={<ConPermiso permiso="ver_calendario"><CalendarioMantenimiento /></ConPermiso>} />
          <Route path="/presupuestos"       element={<ConPermiso permiso="ver_presupuestos"><Presupuestos /></ConPermiso>} />
          
          {/* --- RUTA DE DIRECTORIO AGREGADA --- */}
          <Route path="/directorio"         element={<Directorio />} />
          <Route path="/capacitacion"       element={<ConPermiso permiso="ver_capacitacion"><Capacitacion /></ConPermiso>} />
          <Route path="/capacitacion/:id"   element={<ConPermiso permiso="ver_capacitacion"><CapacitacionVideo /></ConPermiso>} />
          <Route path="/insumos"             element={<ConPermiso permiso="ver_insumos"><Insumos /></ConPermiso>} />
          <Route path="/nexus"               element={<ConPermiso permiso="ver_nexus"><Nexus /></ConPermiso>} />
          <Route path="/levantamiento"       element={<ConPermiso permiso="ver_levantamiento"><LevantamientoNacional /></ConPermiso>} />
          <Route path="/sol"                      element={<SolDashboard />} />
          <Route path="/sol/inspecciones"         element={<SolInspecciones />} />
          <Route path="/sol/inspecciones/:id"     element={<SolInspeccionDetail />} />
          <Route path="/sol/hallazgos"            element={<SolHallazgos />} />
          <Route path="/sol/tarjetas-rojas"       element={<SolTarjetasRojas />} />
          <Route path="/sol/comites"              element={<SolComites />} />
          <Route path="/sol/guardianes"           element={<SolGuardianes />} />
          <Route path="/sol/reconocimientos"      element={<SolReconocimientos />} />
          <Route path="/sol/catalogo"             element={<SolCatalogo />} />
          <Route path="/sol/voluntariado"         element={<SolVoluntariado />} />
          <Route path="/sol/recorrido"            element={<SolRecorrido />} />
          <Route path="/sol/jornadas"             element={<SolJornadas />} />
          <Route path="/sol/firmas"               element={<SolFirmas />} />

          <Route path="/login"               element={<Navigate to="/" replace />} />
          <Route path="*"                   element={<PageNotFound />} />
        </Route>
      )}
    </Routes>
    <PWAUpdatePrompt />
  </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClientInstance}>
      <AuthProvider>
        <Router>
          <AuthHashHandler />
          <AuthenticatedApp />
          <Toaster richColors position="top-right" />
        </Router>
      </AuthProvider>
    </QueryClientProvider>
  );
}