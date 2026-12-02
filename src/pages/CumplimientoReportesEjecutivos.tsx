import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '@/components/shared/PageHeader';
import { FileBarChart, FileSpreadsheet, Loader2, ShieldCheck, Database, Handshake } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { COLEGIOS } from '@/lib/colegios';
import { LoadingBlock, ErrorBlock, HOJA_POR_COLEGIO } from '@/lib/complianceShared';
import { generarExcelMatrizBase } from '@/lib/reportesCumplimiento';
import {
  calcularVigencias, generarPDFVigenciasGeneral, generarPDFSeguimientoCompliance, generarPDFSeguimientoColegio, generarPDFVigenciasColegio, generarExcelVigencias, COLEGIOS_MA,
  type ConceptoV, type DocV, type CargaV,
} from '@/lib/reportesVigencias';
import { usePermissions } from '@/hooks/usePermissions';
import AccesoRestringido from '@/components/shared/AccesoRestringido';

// Reportes de Cumplimiento Normativo — se arman con la última carga de la
// "Descarga masiva" del compliance (mismo cálculo que Vigencias de Cumplimiento).
export default function CumplimientoReportesEjecutivos() {
  const { isAdmin, can } = usePermissions();
  const puede = isAdmin || can('ver_cumplimiento');

  const [territorioFiltro, setTerritorioFiltro] = useState('Todos');
  const [colegioFiltro, setColegioFiltro] = useState('Todos');
  const [generando, setGenerando] = useState<'' | 'pdf' | 'excel' | 'matriz' | 'seguimiento'>('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cn_reportes_vigencias'], enabled: puede,
    queryFn: async () => {
      const [con, exc, docs, cargas] = await Promise.all([
        supabase.from('compliance_conceptos').select('id, nombre, materia, orden, secciones').eq('activo', true).order('orden'),
        supabase.from('compliance_excepciones').select('colegio, concepto_id'),
        supabase.from('compliance_documentos').select('colegio, tipo_documento, estado, vigente, vigente_hasta').eq('activo', true).range(0, 4999),
        supabase.from('compliance_cargas').select('archivo, fecha_corte, created_at').order('created_at', { ascending: false }).limit(1),
      ]);
      for (const r of [con, exc, docs, cargas]) if (r.error) throw r.error;
      return {
        conceptos: (con.data ?? []) as ConceptoV[],
        excepciones: (exc.data ?? []) as { colegio: string; concepto_id: string }[],
        docs: (docs.data ?? []) as DocV[],
        carga: ((cargas.data ?? [])[0] ?? null) as CargaV | null,
      };
    },
  });

  const colegiosAlcance = useMemo(
    () => COLEGIOS_MA.filter(c => territorioFiltro === 'Todos' || c.territorio === territorioFiltro),
    [territorioFiltro]
  );
  const datos = useMemo(() => data ? calcularVigencias(data.conceptos, data.docs, data.excepciones,
    colegiosAlcance.map(c => ({ colegio: c.colegio, territorio: c.territorio }))) : null, [data, colegiosAlcance]);

  const alcanceLabel = colegioFiltro !== 'Todos' ? colegioFiltro
    : territorioFiltro !== 'Todos' ? `Territorio ${territorioFiltro === 'MEXICO' ? 'México' : 'Norte'}` : 'Nivel nacional';

  const generarPDF = async () => {
    if (!datos) return;
    if (!data?.docs.length) { toast.error('Aún no hay una carga del compliance'); return; }
    setGenerando('pdf');
    try {
      if (colegioFiltro !== 'Todos') await generarPDFVigenciasColegio(calcularVigencias(data.conceptos, data.docs, data.excepciones), colegioFiltro, data.carga);
      else await generarPDFVigenciasGeneral(datos, data.carga, alcanceLabel);
      toast.success('PDF generado');
    } catch (err: any) {
      toast.error(`No se pudo generar el PDF: ${err?.message ?? 'error desconocido'}`);
    } finally { setGenerando(''); }
  };

  // Seguimiento con la ORS-SER: versión compacta, respeta territorio/colegio elegidos
  const generarSeguimiento = async () => {
    if (!datos || !data) return;
    if (!data.docs.length) { toast.error('Aún no hay una carga del compliance'); return; }
    setGenerando('seguimiento');
    try {
      if (colegioFiltro !== 'Todos') await generarPDFSeguimientoColegio(calcularVigencias(data.conceptos, data.docs, data.excepciones), colegioFiltro, data.carga);
      else await generarPDFSeguimientoCompliance(datos, data.carga, alcanceLabel);
      toast.success('Seguimiento generado');
    } catch (err: any) {
      toast.error(`No se pudo generar el seguimiento: ${err?.message ?? 'error desconocido'}`);
    } finally { setGenerando(''); }
  };

  const generarExcel = async () => {
    if (!datos || !data) return;
    if (!data.docs.length) { toast.error('Aún no hay una carga del compliance'); return; }
    setGenerando('excel');
    try {
      const d = colegioFiltro !== 'Todos'
        ? calcularVigencias(data.conceptos, data.docs, data.excepciones, colegiosAlcance.filter(c => c.colegio === colegioFiltro).map(c => ({ colegio: c.colegio, territorio: c.territorio })))
        : datos;
      await generarExcelVigencias(d, data.carga, alcanceLabel);
      toast.success('Excel generado');
    } catch (err: any) {
      toast.error(`No se pudo generar el Excel: ${err?.message ?? 'error desconocido'}`);
    } finally { setGenerando(''); }
  };

  // Matriz de datos base: catálogo de conceptos + lista de costos por colegio.
  // La hoja de costos solo la descarga el administrador (igual que Lista de Costos).
  const puedeMatriz = isAdmin || can('editar_cumplimiento');
  const generarMatriz = async () => {
    setGenerando('matriz');
    try {
      const traer = async (tabla: string, cols = '*') => {
        let desde = 0; let todo: any[] = [];
        while (true) {
          const { data, error } = await supabase.from(tabla).select(cols).range(desde, desde + 999);
          if (error) throw error;
          todo = todo.concat(data ?? []);
          if (!data || data.length < 1000) break;
          desde += 1000;
        }
        return todo;
      };
      const conceptos = await traer('compliance_conceptos');
      const [costos, desglose, subconceptos] = isAdmin
        ? await Promise.all([traer('costos_conceptos'), traer('costos_desglose'), traer('costos_subconceptos', 'id, nombre')])
        : [undefined, [], []];
      await generarExcelMatrizBase({
        conceptos,
        colegios: COLEGIOS.filter(c => c.territorio !== 'FMA' && !c.colegio.startsWith('CLIN')),
        costos, desglose, subconceptos, hojaPorColegio: HOJA_POR_COLEGIO,
      });
      toast.success('Matriz de datos base generada');
    } catch (err: any) {
      toast.error(`No se pudo generar la matriz: ${err?.message ?? 'error desconocido'}`);
    } finally { setGenerando(''); }
  };

  if (!puede) {
    return (
      <div className="p-6 lg:p-8 max-w-[1200px] mx-auto">
        <PageHeader title="Generador de Reportes Ejecutivos" subtitle="Resumen de Cumplimiento listo para Dirección" />
        <AccesoRestringido />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-[1200px] mx-auto space-y-6">
      <PageHeader title="Generador de Reportes Ejecutivos" subtitle="Resumen de Cumplimiento listo para Dirección" />

      {isError ? <ErrorBlock onRetry={() => refetch()} /> : isLoading ? <LoadingBlock /> : (
        <>
          {/* ─── Filtros de alcance ─────────────────────────────────────────── */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-3">Alcance del reporte</p>
            <div className="flex flex-wrap gap-3">
              <select value={territorioFiltro} onChange={e => { setTerritorioFiltro(e.target.value); setColegioFiltro('Todos'); }}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                <option value="Todos">Todo territorio</option>
                <option value="MEXICO">México</option>
                <option value="NORTE">Norte</option>
              </select>
              <select value={colegioFiltro} onChange={e => setColegioFiltro(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                <option value="Todos">Todos los colegios</option>
                {colegiosAlcance.map(c => <option key={c.colegio} value={c.colegio}>{c.colegio}</option>)}
              </select>
            </div>
            <p className="text-xs text-slate-400 mt-3">
              <ShieldCheck className="w-3 h-3 inline mr-1 -mt-0.5" />{alcanceLabel}
              {datos && colegioFiltro === 'Todos' && <> · cumplimiento {datos.total.pct}% ({datos.total.vig} vigentes, {datos.total.exp} por expirar, {datos.total.nov} no vigentes)</>}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 italic">
              {data?.carga
                ? <>Con la última carga del compliance: {data.carga.archivo} · corte {data.carga.fecha_corte?.split('-').reverse().join('/') ?? '—'}.</>
                : 'Aún no hay una carga del compliance.'}
            </p>
          </div>

          {/* ─── Generar ─────────────────────────────────────────────────────── */}
          <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${puedeMatriz ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            <button onClick={generarPDF} disabled={generando !== ''}
              className="bg-white border border-slate-200 hover:border-[#00295A] rounded-xl p-6 text-left transition-colors disabled:opacity-50 group">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-lg bg-[#00295A] flex items-center justify-center shrink-0">
                  {generando === 'pdf' ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <FileBarChart className="w-5 h-5 text-white" />}
                </div>
                <p className="font-bold text-[#00295A]">PDF Ejecutivo</p>
              </div>
              <p className="text-xs text-slate-500">
                {colegioFiltro !== 'Todos'
                  ? 'Vigencias del colegio por materia, con el concentrado de no vigentes y por expirar.'
                  : 'Cumplimiento por colegio y por materia, documentos por expirar y no vigentes — listo para Dirección.'}
              </p>
            </button>

            <button onClick={generarSeguimiento} disabled={generando !== ''}
              className="bg-white border border-slate-200 hover:border-[#E87722] rounded-xl p-6 text-left transition-colors disabled:opacity-50 group">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-lg bg-[#E87722] flex items-center justify-center shrink-0">
                  {generando === 'seguimiento' ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Handshake className="w-5 h-5 text-white" />}
                </div>
                <p className="font-bold text-[#E87722]">Seguimiento Vigencias Compliance</p>
              </div>
              <p className="text-xs text-slate-500">
                {colegioFiltro !== 'Todos'
                  ? `Hoja compacta de ${colegioFiltro} para la mesa con la ORS-SER: avance por materia y al final el concentrado de no vigentes y por expirar.`
                  : 'Versión compacta para la mesa con la ORS-SER: avance por colegio y materia, y al final el concentrado de no vigentes y por expirar. Elige un colegio arriba para sacarlo por colegio.'}
              </p>
            </button>

            <button onClick={generarExcel} disabled={generando !== ''}
              className="bg-white border border-slate-200 hover:border-emerald-600 rounded-xl p-6 text-left transition-colors disabled:opacity-50 group">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
                  {generando === 'excel' ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <FileSpreadsheet className="w-5 h-5 text-white" />}
                </div>
                <p className="font-bold text-emerald-700">Excel de Respaldo</p>
              </div>
              <p className="text-xs text-slate-500">
                Resumen por colegio, matriz colegio × documento y detalle de cada vigencia — para revisar a fondo.
              </p>
            </button>

            {puedeMatriz && (
              <button onClick={generarMatriz} disabled={generando !== ''}
                className="bg-white border border-slate-200 hover:border-orange-500 rounded-xl p-6 text-left transition-colors disabled:opacity-50 group">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
                    {generando === 'matriz' ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Database className="w-5 h-5 text-white" />}
                  </div>
                  <p className="font-bold text-orange-600">Matriz de Datos Base</p>
                </div>
                <p className="text-xs text-slate-500">
                  Excel con el catálogo de conceptos (materia, notas y fundamento, periodicidad y partida presupuestal){isAdmin ? ' y la lista de costos por colegio, con sus sub-conceptos agrupados' : ''}. No depende de los filtros de arriba.
                </p>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
