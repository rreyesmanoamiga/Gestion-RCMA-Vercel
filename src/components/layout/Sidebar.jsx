import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  ClipboardCheck,
  FolderOpen,
  FileText,
  Building2,
  Menu,
  X,
  LogOut, Wrench,
  Lock,
  CalendarDays,
  TicketCheck,
  Factory,
  Gift,
  ClipboardEdit,
  Inbox,
  BookOpen,
  FileSignature,
  BarChart3,
  BookUser, Package, Layers, ShieldAlert, ShieldCheck, ListTodo,
  Network, Clock3,
  Gauge, Flag, Users, Star, Award, ListChecks, ClipboardList, Settings2,
  HeartHandshake, ChevronDown, Check, MonitorPlay, PenLine,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import SidebarAccordionGroup from './SidebarAccordionGroup';
import { useAuth, esAdminUsuario } from '@/lib/AuthContext';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { supabase } from '@/lib/supabaseClient';
import { usePermissions } from '@/hooks/usePermissions';
import { useColegioPropio } from '@/hooks/useScope';

function NexusLink({ navLinkClass, handleNavClick, userEmail, isAdmin }) {
  const { data: badge = 0 } = useQuery({
    queryKey: ['nexus_badge', userEmail],
    queryFn: async () => {
      if (!userEmail) return 0;
      let q = supabase.from('nexus_pendientes').select('id').neq('estatus','completado');
      if (!isAdmin) q = q.eq('asignado_a', userEmail);
      const { data } = await q;
      if (!data || data.length === 0) return 0;
      const ids = data.map(p => p.id);
      const { count } = await supabase.from('nexus_comentarios').select('*', { count:'exact', head:true }).in('pendiente_id', ids).eq('leido', false).neq('autor_email', userEmail);
      return (!isAdmin ? data.length : 0) + (count ?? 0);
    },
    refetchInterval: 30000,
    enabled: !!userEmail,
  });
  return (
    <Link to="/nexus" onClick={handleNavClick} className={navLinkClass('/nexus') + ' relative'}>
      <BookOpen className="w-[18px] h-[18px]" />
      NEXUS
      {badge > 0 && (
        <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-red-500 text-white text-[10px] font-bold min-w-[16px] h-[16px] rounded-full flex items-center justify-center px-1">
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </Link>
  );
}

/** Firmas por autorizar (Programa SOL), con cuántas están pendientes. */
function FirmasLink({ navLinkClass, handleNavClick }) {
  const { data: badge = 0 } = useQuery({
    queryKey: ['sol_firmas_pendientes'],
    queryFn: async () => {
      const { count } = await supabase.from('sol_firmas').select('id', { count: 'exact', head: true }).eq('estatus', 'pendiente');
      return count ?? 0;
    },
    refetchInterval: 60000,
  });
  return (
    <Link to="/sol/firmas" onClick={handleNavClick} className={navLinkClass('/sol/firmas') + ' relative'}>
      <PenLine className="w-[18px] h-[18px]" />
      Firmas por autorizar
      {badge > 0 && (
        <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ED7102] text-white text-[10px] font-bold min-w-[16px] h-[16px] rounded-full flex items-center justify-center px-1">
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </Link>
  );
}

/** Item pendiente de implementación: se muestra deshabilitado, sin enlazar a una ruta 404. */
function PendingItem({ icon: Icon, label }) {
  return (
    <div
      title="Próximamente"
      className="flex items-center gap-3 pl-[10px] pr-3 py-2.5 rounded-md text-sm font-medium border-l-2 border-transparent text-sidebar-foreground/30 cursor-not-allowed select-none"
    >
      <Icon className="w-[18px] h-[18px]" />
      <span className="flex-1">{label}</span>
      <span className="text-[9px] font-bold uppercase tracking-wide bg-white/[0.06] text-sidebar-foreground/45 px-1.5 py-0.5 rounded">
        Próx.
      </span>
    </div>
  );
}

export default function Sidebar({ isOpen, onToggle }) {
  const location    = useLocation();
  const { user, signOut } = useAuth();
  const { can }     = usePermissions();
  const isAdmin     = esAdminUsuario(user);
  const isMobile    = useIsMobile();
  // Antes esto estaba fijo al correo de Ricardo; ahora cualquiera con el
  // permiso "Ver Cumplimiento y Protección Civil" (o admin) puede entrar.
  const puedeVerCumplimiento = isAdmin || can('ver_cumplimiento');
  // Personal de un colegio con "Ver Cumplimiento": solo ve las Vigencias de SU
  // colegio (y Trámites/Minutas CN si tiene esos permisos), no la coordinación.
  const colegioPropio = useColegioPropio();
  const puedeVerCostos = isAdmin; // exclusivo del administrador, no otorgable desde Accesos
  const navigate = useNavigate();
  const modoCompliance = puedeVerCumplimiento && location.pathname.startsWith('/cumplimiento');
  // Programa SOL: el administrador ve todo; quien tenga "ver_sol" (administradores
  // de campus) solo ve el Tablero SOL con el ranking nacional.
  const puedeVerSOL = isAdmin || can('ver_sol') || can('sol_recorridos');
  const puedeTableroSOL = isAdmin || can('ver_sol');
  const puedeCampoSOL = isAdmin || can('sol_recorridos');
  // Ojo: '/solicitud' y '/solicitudes' también empiezan con '/sol' — se compara exacto.
  const modoSOL = puedeVerSOL && (location.pathname === '/sol' || location.pathname.startsWith('/sol/'));
  const esAdminSOL = isAdmin && (user?.email ?? '').toLowerCase() === 'rreyes@manoamiga.edu.mx';
  const hayOtrosModulos = puedeVerCumplimiento || puedeVerSOL;
  // En el Dashboard de cualquier módulo todos los menús del sidebar van plegados.
  const enDashboard = ['/', '/cumplimiento', '/sol'].includes(location.pathname);

  // Selector de módulo: un botón con el módulo actual que despliega la lista
  // de módulos a los que el usuario tiene acceso.
  const MODULOS = [
    { key: 'obras',        label: 'Obras y Mantenimiento', corto: 'Obras',        icon: Wrench,      to: '/',             visible: true },
    { key: 'cumplimiento', label: 'Cumplimiento Normativo', corto: 'Cumplimiento', icon: ShieldCheck, to: colegioPropio ? '/cumplimiento/vigencias' : '/cumplimiento', visible: puedeVerCumplimiento },
    { key: 'sol',          label: 'Programa SOL',           corto: 'SOL',          icon: Star,        to: puedeTableroSOL ? '/sol' : '/sol/recorrido', visible: puedeVerSOL },
  ].filter(m => m.visible);
  const moduloActual = MODULOS.find(m => m.key === (modoCompliance ? 'cumplimiento' : modoSOL ? 'sol' : 'obras')) ?? MODULOS[0];
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const selectorRef = useRef(null);
  useEffect(() => {
    if (!selectorAbierto) return;
    const cerrar = (e) => { if (selectorRef.current && !selectorRef.current.contains(e.target)) setSelectorAbierto(false); };
    const esc = (e) => { if (e.key === 'Escape') setSelectorAbierto(false); };
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', esc); };
  }, [selectorAbierto]);
  useEffect(() => { setSelectorAbierto(false); }, [location.pathname]);
  // Administrador de colegio: sube los documentos de Cumplimiento de SU colegio
  const puedeSubirCumplimiento = !isAdmin && can('subir_cumplimiento');
  // El administrador ve todo: también el expediente de cada colegio
  const verExpedienteColegios = isAdmin || puedeSubirCumplimiento;

  const handleNavClick = () => { if (isMobile) onToggle(); };
  const handleLogout   = async () => { await signOut(); };

  // Comparación "activa" compartida por clases y por el estado inicial de los acordeones.
  const isActive = (path) => (
    location.pathname === path ||
    (path !== '/' && path !== '/solicitud' && path !== '/solicitudes' && location.pathname.startsWith(path))
  );

  // Acordeones: solo uno abierto a la vez. Al cambiar de página se abre el
  // grupo de la página actual (en el Dashboard, todos plegados). El grupo de la
  // página actual, si se cierra, conserva su punto naranja.
  const [grupoAbierto, setGrupoAbierto] = useState(null);
  const gruposActivos = [];
  const acc = (key, activo) => {
    if (activo) gruposActivos.push(key);
    return { active: activo, open: grupoAbierto === key, onToggle: () => setGrupoAbierto(g => (g === key ? null : key)) };
  };
  useLayoutEffect(() => { setGrupoAbierto(gruposActivos[0] ?? null); }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const navLinkClass = (path) => cn(
    'flex items-center gap-3 pl-[10px] pr-3 py-2.5 rounded-md text-sm font-medium transition-all duration-200 border-l-2',
    isActive(path)
      ? 'border-[#ED7102] bg-white/[0.06] text-white'
      : 'border-transparent text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent'
  );

  // Comparación exacta (sin prefijo) — evita que "/cumplimiento" se marque
  // activo también en "/cumplimiento/alertas" o "/cumplimiento/documentos".
  const navLinkClassExacta = (path) => cn(
    'flex items-center gap-3 pl-[10px] pr-3 py-2.5 rounded-md text-sm font-medium transition-all duration-200 border-l-2',
    location.pathname === path
      ? 'border-[#ED7102] bg-white/[0.06] text-white'
      : 'border-transparent text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent'
  );

  const renderLink = ({ to, icon: Icon, label }) => (
    <Link key={to} to={to} onClick={handleNavClick} className={navLinkClass(to)}>
      <Icon className="w-[18px] h-[18px]" />
      {label}
    </Link>
  );

  // ---------------------------------------------------------------------
  // MÓDULO: OBRAS Y MANTENIMIENTO — visibilidad calculada según permisos
  // ---------------------------------------------------------------------
  const nexusVisible = isAdmin || can('ver_nexus');

  const gGestionProyectos = [
    { to: '/protocolo',    icon: BookOpen,      label: 'Protocolo de Proyectos', visible: true },
    { to: '/solicitud',    icon: ClipboardEdit, label: 'Solicitud de Proyecto',  visible: can('ver_solicitud_proyecto') },
    { to: '/solicitudes',  icon: Inbox,         label: 'Solicitudes Recibidas',  visible: isAdmin || can('ver_solicitudes_recibidas') },
    { to: '/anteproyectos',icon: FolderOpen,    label: 'Anteproyectos',          visible: can('ver_anteproyectos') },
    { to: '/ticket-mas',   icon: FileSignature, label: 'Ticket MAS',             visible: isAdmin || can('ver_ticket_mas') || can('enviar_ticket_mas') || can('autorizar_ticket_mas_fma') },
  ].filter(i => i.visible);

  const gOperacion = [
    { to: '/tickets',       icon: TicketCheck,   label: 'Tickets Registrados',   visible: can('ver_tickets') },
    { to: '/proyectos',     icon: FolderKanban,  label: 'Proyectos',             visible: can('ver_proyectos') },
    { to: '/remanente',     icon: Gift,          label: 'Proyectos del Remanente', visible: isAdmin || can('ver_remanente') },
    { to: '/proveedores',   icon: Factory,       label: 'Padrón de Proveedores', visible: isAdmin || can('ver_proveedores') },
    { to: '/levantamiento', icon: Layers,        label: 'Levantamiento Nal.',    visible: isAdmin || can('ver_levantamiento') },
    { to: '/minutas',       icon: FileSignature, label: 'Minutas',               visible: isAdmin || can('ver_minutas') },
  ].filter(i => i.visible);

  const gFinanciero = [
    { to: '/presupuestos', icon: BarChart3, label: 'Presupuesto vs Real', visible: isAdmin || can('ver_presupuestos') },
    { to: '/insumos',      icon: Package,   label: 'Insumos',             visible: isAdmin || can('ver_insumos') },
  ].filter(i => i.visible);

  const gPlataformaResto = [
    { to: '/calendario', icon: CalendarDays, label: 'Calendario', visible: can('ver_calendario') },
    { to: '/directorio', icon: BookUser,     label: 'Directorio', visible: true },
    { to: '/capacitacion', icon: MonitorPlay, label: 'Capacitación', visible: isAdmin || can('ver_capacitacion') },
    { to: '/accesos',    icon: Lock,         label: 'Accesos',    visible: isAdmin },
  ].filter(i => i.visible);
  const gPlataformaVisible = nexusVisible || gPlataformaResto.length > 0;

  const gCalidad = [
    { to: '/reportes',  icon: FileText,     label: 'Reportes',  visible: can('ver_reportes') },
    { to: '/auditoria', icon: ShieldAlert,  label: 'Auditoría', visible: isAdmin },
  ].filter(i => i.visible);

  // ---------------------------------------------------------------------
  // MÓDULO: CUMPLIMIENTO Y PROTECCIÓN CIVIL (solo perfil de coordinación)
  // ---------------------------------------------------------------------
  const cControlNormativo = [
    { to: '/cumplimiento/vigencias', icon: ShieldCheck, label: 'Vigencias de Cumplimiento' },
    ...(isAdmin || can('editar_cumplimiento') ? [{ to: '/cumplimiento/catalogo', icon: Layers, label: 'Catálogo de Cumplimiento' }] : []),
  ];
  const cGestionPC = [
    { to: '/cumplimiento/alertas', icon: ShieldAlert, label: 'Inspecciones y Alertas Críticas' },
    ...(isAdmin || can('ver_minutas_cn') ? [{ to: '/cumplimiento/minutas', icon: FileSignature, label: 'Minutas de Cumplimiento' }] : []),
  ];
  const cMonitoreo = [
    { to: '/cumplimiento/seguimiento', icon: ListTodo, label: 'Seguimiento de Trámites' },
    { to: '/cumplimiento/reportes-ejecutivos', icon: BarChart3, label: 'Generador de Reportes Ejecutivos' },
  ];

  // ---------------------------------------------------------------------
  // MÓDULO: TRÁMITES CN (Solicitud CN / Trámites CN / Ticket MAS CN) —
  // separado de Obras: solicitudes, seguimiento y autorización de trámites
  // de Cumplimiento Normativo / Protección Civil.
  // ---------------------------------------------------------------------
  const cTramitesCN = [
    { to: '/cumplimiento/solicitud-cn',   icon: ClipboardEdit, label: 'Solicitud CN',           visible: isAdmin || can('enviar_solicitud_cn') || can('ver_solicitud_cn') },
    { to: '/cumplimiento/solicitudes-cn', icon: Inbox,         label: 'Solicitudes CN Recibidas', visible: isAdmin },
    { to: '/cumplimiento/tramites',       icon: ListTodo,      label: 'Trámites CN',             visible: isAdmin || can('ver_tramites_cn') },
    { to: '/cumplimiento/ticket-mas-cn',  icon: FileSignature, label: 'Ticket MAS CN',           visible: isAdmin || can('ver_ticket_mas_cn') || can('enviar_ticket_mas_cn') },
  ].filter(i => i.visible);

  // ---------------------------------------------------------------------
  // MÓDULO: COSTOS Y PRESUPUESTOS (Finanzas / Coordinación)
  // ---------------------------------------------------------------------
  const costosLista = [
    { to: '/cumplimiento/costos', icon: BarChart3, label: 'Lista de Costos' },
    { to: '/cumplimiento/jornada-presupuestal', icon: Clock3, label: 'Jornada Presupuestal' },
  ];

  // ---------------------------------------------------------------------
  // MÓDULO: PROGRAMA SOL (Seguridad · Orden · Limpieza)
  // ---------------------------------------------------------------------
  const solInspeccion = [
    { to: '/sol/inspecciones',   icon: ClipboardList, label: 'Inspecciones' },
  ];
  const solSeguimiento = [
    { to: '/sol/hallazgos',      icon: ListChecks,    label: 'Hallazgos' },
    { to: '/sol/tarjetas-rojas', icon: Flag,          label: 'Tarjetas Rojas' },
  ];
  const solOrganizacion = [
    { to: '/sol/comites',        icon: Users,         label: 'Comités SOL' },
    { to: '/sol/guardianes',     icon: Star,          label: 'Guardianes SOL' },
    { to: '/sol/voluntariado',   icon: HeartHandshake, label: 'Voluntariado' },
  ];
  const solResultados = [
    { to: '/sol/reconocimientos', icon: Award,        label: 'Reconocimientos y Reportes' },
    { to: '/sol/catalogo',        icon: Settings2,    label: 'Catálogo de Criterios' },
  ];

  return (
    <>
      {isOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={onToggle}
        />
      )}

      <button
        onClick={onToggle}
        aria-label={isOpen ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={isOpen}
        aria-controls="app-sidebar"
        className={cn(
          'fixed z-50 lg:hidden bg-white shadow-md p-2 rounded-md hover:bg-slate-100 transition-all duration-300 border border-slate-200',
          // Abierto: la X se va al borde derecho del menú para no taparle el logo
          isOpen ? 'top-[25px] left-[236px]' : 'top-4 left-4'
        )}
      >
        {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      <aside
        id="app-sidebar"
        aria-label="Navegación principal"
        className={cn(
          'fixed left-0 top-0 h-full w-64 bg-sidebar z-40 flex flex-col transition-transform duration-300 ease-in-out',
          'lg:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Logo + Selector de módulo */}
        <div className="p-6 border-b border-sidebar-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-sidebar-primary flex items-center justify-center shadow-inner">
              <Building2 className="w-5 h-5 text-sidebar-primary-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[17px] font-sans font-bold text-sidebar-foreground leading-tight tracking-tight">
                Sistema RCMA
              </h1>
              {hayOtrosModulos ? (
                <div ref={selectorRef} className="relative mt-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectorAbierto(a => !a)}
                    aria-haspopup="listbox"
                    aria-expanded={selectorAbierto}
                    title="Cambiar de módulo"
                    className={cn(
                      'w-full flex items-center gap-1.5 pl-2 pr-1.5 py-[5px] rounded-md text-[11px] font-bold transition-colors duration-200',
                      'bg-[#ED7102] text-white hover:bg-[#d96600]'
                    )}
                  >
                    <moduloActual.icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="flex-1 text-left truncate">{moduloActual.corto}</span>
                    <ChevronDown className={cn('w-3.5 h-3.5 shrink-0 transition-transform duration-200', selectorAbierto && 'rotate-180')} />
                  </button>
                  {selectorAbierto && (
                    <div role="listbox" aria-label="Módulos"
                      className="absolute left-0 top-full mt-1.5 w-[13.5rem] z-50 rounded-lg bg-white shadow-xl ring-1 ring-black/10 py-1.5 overflow-hidden">
                      <p className="px-3 pt-0.5 pb-1.5 text-[9.5px] font-bold uppercase tracking-widest text-slate-400">Módulos</p>
                      {MODULOS.map(m => {
                        const activo = m.key === moduloActual.key;
                        return (
                          <button key={m.key} type="button" role="option" aria-selected={activo}
                            onClick={() => { setSelectorAbierto(false); if (!activo) navigate(m.to); }}
                            className={cn(
                              'w-full flex items-center gap-2.5 px-3 py-2 text-left text-[13px] transition-colors',
                              activo ? 'bg-orange-50 text-[#00295A] font-semibold' : 'text-slate-700 hover:bg-slate-50'
                            )}>
                            <span className={cn('w-7 h-7 rounded-md flex items-center justify-center shrink-0',
                              activo ? 'bg-[#ED7102] text-white' : 'bg-slate-100 text-slate-500')}>
                              <m.icon className="w-4 h-4" />
                            </span>
                            <span className="flex-1 leading-tight">{m.label}</span>
                            {activo && <Check className="w-4 h-4 text-[#ED7102] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[10px] font-bold text-sidebar-foreground/60 uppercase tracking-widest">
                  Coordinación de Obras
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Navegación */}
        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto scrollbar-sidebar" aria-label="Menú principal">
          {/* Cada módulo con su propia key (y distinta en su Dashboard): al cambiar
              de módulo o al regresar al Dashboard los acordeones se crean de nuevo
              (todos plegados) en lugar de heredar el estado abierto anterior. */}
          {modoSOL ? (
            <React.Fragment key={`sol-${enDashboard}`}>
              {puedeTableroSOL && (
                <Link to="/sol" onClick={handleNavClick} className={navLinkClassExacta('/sol')}>
                  <Gauge className="w-[18px] h-[18px]" />
                  Tablero SOL
                </Link>
              )}
              {puedeCampoSOL && (
                <>
                  <Link to="/sol/recorrido" onClick={handleNavClick} className={navLinkClass('/sol/recorrido')}>
                    <ClipboardCheck className="w-[18px] h-[18px]" />
                    Recorrido SOL
                  </Link>
                  <Link to="/sol/jornadas" onClick={handleNavClick} className={navLinkClass('/sol/jornadas')}>
                    <HeartHandshake className="w-[18px] h-[18px]" />
                    Voluntariado SOL
                  </Link>
                </>
              )}
              {esAdminSOL && <FirmasLink navLinkClass={navLinkClass} handleNavClick={handleNavClick} />}

              {esAdminSOL && (
                <>
                  <div className="pt-2" />
                  <SidebarAccordionGroup label="Inspección" icon={ClipboardList} {...acc('g1', solInspeccion.some(i => isActive(i.to)))}>
                    {solInspeccion.map(renderLink)}
                  </SidebarAccordionGroup>
                  <SidebarAccordionGroup label="Seguimiento" icon={ListChecks} {...acc('g2', solSeguimiento.some(i => isActive(i.to)))}>
                    {solSeguimiento.map(renderLink)}
                  </SidebarAccordionGroup>
                  <SidebarAccordionGroup label="Organización" icon={Users} {...acc('g3', solOrganizacion.some(i => isActive(i.to)))}>
                    {solOrganizacion.map(renderLink)}
                  </SidebarAccordionGroup>
                  <SidebarAccordionGroup label="Resultados" icon={Award} {...acc('g4', solResultados.some(i => isActive(i.to)))}>
                    {solResultados.map(renderLink)}
                  </SidebarAccordionGroup>
                </>
              )}
            </React.Fragment>
          ) : modoCompliance && colegioPropio ? (
            <React.Fragment key="cumplimiento-colegio">
              <Link to="/cumplimiento/vigencias" onClick={handleNavClick} className={navLinkClass('/cumplimiento/vigencias')}>
                <ShieldCheck className="w-[18px] h-[18px]" />
                Vigencias de Cumplimiento
              </Link>
              {can('ver_minutas_cn') && (
                <Link to="/cumplimiento/minutas" onClick={handleNavClick} className={navLinkClass('/cumplimiento/minutas')}>
                  <FileSignature className="w-[18px] h-[18px]" />
                  Minutas de Cumplimiento
                </Link>
              )}

              <div className="pt-2" />

              <SidebarAccordionGroup
                label="Gestión de Trámites CN"
                icon={ClipboardEdit}
                hidden={cTramitesCN.length === 0}
                {...acc('g6', cTramitesCN.some(i => isActive(i.to)))}
              >
                {cTramitesCN.map(renderLink)}
              </SidebarAccordionGroup>
            </React.Fragment>
          ) : modoCompliance ? (
            <React.Fragment key={`cumplimiento-${enDashboard}`}>
              <Link to="/cumplimiento" onClick={handleNavClick} className={navLinkClassExacta('/cumplimiento')}>
                <LayoutDashboard className="w-[18px] h-[18px]" />
                Dashboard
              </Link>

              <div className="pt-2" />

              <SidebarAccordionGroup
                label="Control Normativo"
                icon={ShieldCheck}
                {...acc('g5', cControlNormativo.some(i => isActive(i.to)))}
              >
                {cControlNormativo.map(renderLink)}
              </SidebarAccordionGroup>

              <SidebarAccordionGroup
                label="Gestión de Trámites CN"
                icon={ClipboardEdit}
                hidden={cTramitesCN.length === 0}
                {...acc('g6', cTramitesCN.some(i => isActive(i.to)))}
              >
                {cTramitesCN.map(renderLink)}
              </SidebarAccordionGroup>

              <SidebarAccordionGroup
                label="Gestión de Protección Civil"
                icon={ShieldAlert}
                {...acc('g7', cGestionPC.some(i => isActive(i.to)))}
              >
                {cGestionPC.map(renderLink)}
              </SidebarAccordionGroup>

              {puedeVerCostos && (
                <SidebarAccordionGroup
                  label="Costos y Presupuestos"
                  icon={BarChart3}
                  {...acc('g8', costosLista.some(i => isActive(i.to)))}
                >
                  {costosLista.map(renderLink)}
                </SidebarAccordionGroup>
              )}

              <SidebarAccordionGroup
                label="Monitoreo y Reportes"
                icon={ListTodo}
                {...acc('g9', cMonitoreo.some(i => isActive(i.to)))}
              >
                {cMonitoreo.map(renderLink)}
              </SidebarAccordionGroup>
            </React.Fragment>
          ) : (
            <React.Fragment key={`obras-${enDashboard}`}>
              {(isAdmin || can('ver_dashboard')) && (
                <Link to="/" onClick={handleNavClick} className={navLinkClass('/')}>
                  <LayoutDashboard className="w-[18px] h-[18px]" />
                  Dashboard
                </Link>
              )}
              {puedeSubirCumplimiento && !puedeVerCumplimiento && (
                <Link to="/cumplimiento/vigencias" onClick={handleNavClick} className={navLinkClass('/cumplimiento/vigencias')}>
                  <FolderOpen className="w-[18px] h-[18px]" />
                  Vigencias de Cumplimiento
                </Link>
              )}

              <div className="pt-2" />

              <SidebarAccordionGroup
                label="Gestión de Proyectos"
                icon={FolderKanban}
                hidden={gGestionProyectos.length === 0}
                {...acc('g10', gGestionProyectos.some(i => isActive(i.to)))}
              >
                {gGestionProyectos.map(renderLink)}
              </SidebarAccordionGroup>

              <SidebarAccordionGroup
                label="Operación Diaria"
                icon={ListTodo}
                hidden={gOperacion.length === 0}
                {...acc('g11', gOperacion.some(i => isActive(i.to)))}
              >
                {gOperacion.map(renderLink)}
              </SidebarAccordionGroup>

              <SidebarAccordionGroup
                label="Control Financiero"
                icon={BarChart3}
                hidden={gFinanciero.length === 0}
                {...acc('g12', gFinanciero.some(i => isActive(i.to)))}
              >
                {gFinanciero.map(renderLink)}
              </SidebarAccordionGroup>

              <SidebarAccordionGroup
                label="Plataforma y Red"
                icon={Network}
                hidden={!gPlataformaVisible}
                {...acc('g13', isActive('/nexus') || gPlataformaResto.some(i => isActive(i.to)))}
              >
                {nexusVisible && (
                  <NexusLink navLinkClass={navLinkClass} handleNavClick={handleNavClick} userEmail={user?.email} isAdmin={isAdmin} />
                )}
                {gPlataformaResto.map(renderLink)}
              </SidebarAccordionGroup>

              <SidebarAccordionGroup
                label="Control de Calidad"
                icon={ClipboardCheck}
                hidden={gCalidad.length === 0}
                {...acc('g14', gCalidad.some(i => isActive(i.to)))}
              >
                {gCalidad.map(renderLink)}
              </SidebarAccordionGroup>
            </React.Fragment>
          )}
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-sidebar-border space-y-2">
          <Link
            to="/reportar-problema"
            onClick={handleNavClick}
            title="Reportar Problema"
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-sidebar-foreground/70 hover:text-amber-400 hover:bg-amber-500/10 transition-all duration-200"
          >
            <Wrench className="w-[18px] h-[18px]" />
            Reportar Problema
          </Link>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-sidebar-foreground/70 hover:text-red-400 hover:bg-red-500/10 transition-all duration-200"
          >
            <LogOut className="w-[18px] h-[18px]" />
            Cerrar sesión
          </button>
          <p className="text-[10px] font-bold text-sidebar-foreground/40 text-center uppercase tracking-tighter pt-1">
            Sistema RCMA © 2026
          </p>
        </div>
      </aside>
    </>
  );
}
