// Páginas de coordinación de Cumplimiento (Dashboard, Seguimiento, Alertas,
// Catálogo, Reportes Ejecutivos): el personal de un colegio no entra; se le
// manda a las Vigencias de su colegio.
import React from 'react';
import { Navigate } from 'react-router-dom';
import { useColegioPropio } from '@/hooks/useScope';

export default function SoloCoordinacionCN({ children }: { children: React.ReactNode }) {
  const colegioPropio = useColegioPropio();
  if (colegioPropio) return <Navigate to="/cumplimiento/vigencias" replace />;
  return <>{children}</>;
}
