-- ══════════════════════════════════════════════════════════════════════════
-- Secciones del portal del compliance: Generales / Requisitos
--   La descarga masiva no trae la sección; el sistema la toma del concepto.
--   · secciones: en qué sección(es) del portal aparece (3 conceptos en ambas)
--   · nombre_portal: cómo se llama en el portal (referencia)
--   Conceptos sin sección se muestran como "Otros (solo sistema)".
-- ══════════════════════════════════════════════════════════════════════════
alter table public.compliance_conceptos
  add column if not exists secciones text[] not null default '{}',
  add column if not exists nombre_portal text;

update public.compliance_conceptos c
   set secciones = v.secciones, nombre_portal = v.portal
  from (values
  ('Poder Notarial del Representante Legal', array['Generales']::text[], 'Poder Notarial'),
  ('Identificación Oficial del Representante Legal', array['Generales']::text[], 'Identificación Representante Legal'),
  ('Constancia de Situación Fiscal (RFC)', array['Generales']::text[], 'Constancia de identificación fiscal'),
  ('Registro Patronal IMSS con Grado de Riesgo', array['Generales']::text[], 'Registro Patronal IMSS con grado y clase de riesgo'),
  ('Reglamento Interior de Trabajo Depositado', array['Generales']::text[], 'Reglamento interior de trabajo depositado ante el Centro de Conciliación y Registro Laboral'),
  ('Acta Constitutiva de la Sociedad / Asociación', array['Generales']::text[], 'Acta constitutiva'),
  ('Póliza de Seguro Escolar (Alumnos)', array['Generales']::text[], 'Póliza de seguro escolar (Alumnos)'),
  ('Dictamen / Licencia de Uso de Suelo Educativo', array['Generales']::text[], 'Uso de suelo'),
  ('Comprobante de Domicilio (CFE o Agua)', array['Generales']::text[], 'Comprobante de luz'),
  ('Acuerdo de Incorporación RVOE Iniciales', array['Generales']::text[], 'Acuerdo de Incorporación RVOE Iniciales'),
  ('Licencia de Funcionamiento Municipal', array['Generales']::text[], 'Licencia de funcionamiento'),
  ('Contrato de Comodato o Arrendamiento', array['Generales']::text[], 'Contrato de comodato'),
  ('Seguro de Responsabilidad Civil Generación/Terceros', array['Generales']::text[], 'Seguro de Responsabilidad Civil Generación/Terceros'),
  ('Seguro de Inmuebles y Contenidos', array['Generales']::text[], 'Seguro de Inmuebles y Contenidos'),
  ('Evaluación de Impacto Estatal (COIME)', array['Generales']::text[], 'Evaluación de Impacto Estatal (COIME)'),
  ('Escrituras del Inmueble', array['Generales']::text[], 'Escrituras del Inmueble'),
  ('Opinión de Cumplimiento de Obligaciones Fiscales (32-D)', array['Generales']::text[], 'Opinión de cumplimiento de Obligaciones Fiscales'),
  ('Contrato de Adhesión (PROFECO)', array['Generales']::text[], 'Contrato de Adhesión (PROFECO)'),
  ('Aviso de Privacidad Integral (LFPDPPP) (Ley Antilavado)', array['Generales']::text[], 'Aviso de Privacidad Integral (Ley anti lavado)'),
  ('Licencia de Anuncios y Publicidad Exterior', array['Generales']::text[], 'Licencia de Anuncios y Publicidad exterior'),
  ('Autorización / Nombramiento del Director', array['Generales','Requisitos']::text[], 'Autorización / Nombramiento del Director'),
  ('Clave de Centro de Trabajo (CCT)', array['Generales','Requisitos']::text[], 'Clave de Centro de Trabajo (CCT)'),
  ('Estudio de Factibilidad Educativa', array['Generales','Requisitos']::text[], 'Estudio de Factibilidad Educativa'),
  ('Acervo Bibliográfico Mínimo', array['Requisitos']::text[], 'Acervo Bibliográfico Mínimo'),
  ('Análisis Fisicoquímico y Bacteriológico del Agua', array['Requisitos']::text[], 'Análisis Fisicoquímico y Bacteriológico del Agua'),
  ('Autorización de la Denominación del Plantel', array['Requisitos']::text[], 'Autorización de la Denominación del Plantel'),
  ('Bitácora de Lavado y Desinfección de Cisternas', array['Requisitos']::text[], 'Bitácora de Lavado y Desinfección de Cisternas'),
  ('Bitácora de Mantenimiento a Subestación / Planta', array['Requisitos']::text[], 'Bitácora de Mantenimiento a Subestación / Planta'),
  ('Botiquines e Insumos Médicos Equipados (Bitacora e Inventario)', array['Requisitos']::text[], 'Botiquines e Insumos Médicos Equipados'),
  ('Calendario y Bitácora de Simulacros', array['Requisitos']::text[], 'Calendario y Bitácora de Simulacros'),
  ('Carta Responsiva y Mantenimiento de Extintores', array['Requisitos']::text[], 'Carta Responsiva y Mantenimiento de Extintores'),
  ('Certificado de Fumigación y Control de Plagas', array['Requisitos']::text[], 'Certificado de Fumigación y Control de Plagas'),
  ('Comité Interno de Protección Civil', array['Requisitos']::text[], 'Comité Interno de Protección Civil'),
  ('Constancias de Capacitación de Brigadistas (DC-3)', array['Requisitos']::text[], 'Constancias de Capacitación de Brigadistas (DC-3)'),
  ('Convenio de Apoyo Económico', array['Requisitos']::text[], 'Convenio de Apoyo Económico'),
  ('Cronograma de Mantenimiento en Instalaciones', array['Requisitos']::text[], 'Cronograma de Mantenimiento en las Instalaciones'),
  ('Detectores de Humo y Alarma Contraincendios (Bitacora e Inventario)', array['Requisitos']::text[], 'Detectores de Humo y Alarma Contraincendios (Bitácora)'),
  ('Diagrama Unifilar de Instalaciones Eléctricas', array['Requisitos']::text[], 'Diagrama Unifilar de las Instalaciones Eléctricas'),
  ('Constancia de Seguridad Estructural (DRO)', array['Requisitos']::text[], 'Dictamen avalado por DRO y Corresponsable Estructural (Numérico Profundo)'),
  ('Dictamen de Gas (LP / Natural)', array['Requisitos']::text[], 'Dictamen de Gas'),
  ('Dictamen Eléctrico (UVIE)', array['Requisitos']::text[], 'Dictamen Eléctrico'),
  ('Lámparas de Iluminación de Emergencia (Bitacora e Inventario)', array['Requisitos']::text[], 'Lámparas de Iluminación de Emergencia (Bitácora)'),
  ('Memoria de Cálculo y Planos As-Built', array['Requisitos']::text[], 'Memoria de Cálculo y Planos As-Built'),
  ('Plan de Continuidad de Operaciones', array['Requisitos']::text[], 'Plan de Continuidad de Operaciones'),
  ('Planes, Programas de Estudio y Horarios', array['Requisitos']::text[], 'Planes, Programas de Estudio y Horarios'),
  ('Plano: Accesibilidad para Personas con Discapacidad', array['Requisitos']::text[], 'Plano: Accesibilidad de Personas con Discapacidad'),
  ('Plano: Cajones de Estacionamiento y Ascenso/Descenso', array['Requisitos']::text[], 'Plano: Cajones de Estacionamiento'),
  ('Plano: Rutas de Evacuación y Equipos de Emergencia', array['Requisitos']::text[], 'Plano: Rutas de Evacuación y Equipos de Emergencia'),
  ('Plano: Ubicación de Botiquines de Primeros Auxilios', array['Requisitos']::text[], 'Plano: Ubicación de Botiquines de Primeros Auxilios'),
  ('Planta Docente y Directiva (Títulos y Cédulas)', array['Requisitos']::text[], 'Planta Docente y Directiva (Títulos y Cédulas)'),
  ('Boleta Predial Vigente', array['Requisitos']::text[], 'Predial'),
  ('Programa Interno de Protección Civil (PIPC)', array['Requisitos']::text[], 'Programa Interno de Protección Civil'),
  ('Refrendo de Incorporación de RVOE', array['Requisitos']::text[], 'Refrendo de Incorporación de RVOE'),
  ('Registro de Constancia Estructural', array['Requisitos']::text[], 'Registro de Constancia Estructural'),
  ('Registro del Consultor / Tercer Acreditado', array['Requisitos']::text[], 'Registro del Consultor / Tercero Acreditado'),
  ('Reglamento Escolar Interno', array['Requisitos']::text[], 'Reglamento Escolar Interno (Manual de Convivencia)'),
  ('Señalética Oficial Instalada (Bitacora e Inventario)', array['Requisitos']::text[], 'Señalética Oficial Instalada'),
  ('Sistema de Alerta Sísmica (Bitacora de Pruebas y Mantenimiento)', array['Requisitos']::text[], 'Sistema de Alerta Sísmica'),
  ('Visto Bueno de Programa de Protección Civil (Municipal o Estatal)', array['Requisitos']::text[], 'Visto Bueno de Programa de Protección Civil'),
  ('Visto Bueno de Seguridad y Operación (Visto Bueno de Bomberos)', array['Requisitos']::text[], 'Visto Bueno de Seguridad y Operación (Visto Bueno Bomberos)')
  ) as v(nombre, secciones, portal)
 where c.nombre = v.nombre;

-- ══════════════════════════════════════════════════════════════════════════
-- VALIDACIÓN — todas las filas deben decir true
-- ══════════════════════════════════════════════════════════════════════════
select 'Generales: 23 conceptos' as revision, (select count(*) from public.compliance_conceptos where 'Generales' = any(secciones)) = 23 as ok
union all select 'Requisitos: 40 conceptos', (select count(*) from public.compliance_conceptos where 'Requisitos' = any(secciones)) = 40
union all select 'En ambas secciones: 3', (select count(*) from public.compliance_conceptos where secciones @> array['Generales','Requisitos']) = 3
union all select 'Los 60 del portal encontrados', (select count(*) from public.compliance_conceptos where nombre in ('Poder Notarial del Representante Legal', 'Identificación Oficial del Representante Legal', 'Constancia de Situación Fiscal (RFC)', 'Registro Patronal IMSS con Grado de Riesgo', 'Reglamento Interior de Trabajo Depositado', 'Acta Constitutiva de la Sociedad / Asociación', 'Póliza de Seguro Escolar (Alumnos)', 'Dictamen / Licencia de Uso de Suelo Educativo', 'Comprobante de Domicilio (CFE o Agua)', 'Acuerdo de Incorporación RVOE Iniciales', 'Licencia de Funcionamiento Municipal', 'Contrato de Comodato o Arrendamiento', 'Seguro de Responsabilidad Civil Generación/Terceros', 'Seguro de Inmuebles y Contenidos', 'Evaluación de Impacto Estatal (COIME)', 'Escrituras del Inmueble', 'Opinión de Cumplimiento de Obligaciones Fiscales (32-D)', 'Contrato de Adhesión (PROFECO)', 'Aviso de Privacidad Integral (LFPDPPP) (Ley Antilavado)', 'Licencia de Anuncios y Publicidad Exterior', 'Autorización / Nombramiento del Director', 'Clave de Centro de Trabajo (CCT)', 'Estudio de Factibilidad Educativa', 'Acervo Bibliográfico Mínimo', 'Análisis Fisicoquímico y Bacteriológico del Agua', 'Autorización de la Denominación del Plantel', 'Bitácora de Lavado y Desinfección de Cisternas', 'Bitácora de Mantenimiento a Subestación / Planta', 'Botiquines e Insumos Médicos Equipados (Bitacora e Inventario)', 'Calendario y Bitácora de Simulacros', 'Carta Responsiva y Mantenimiento de Extintores', 'Certificado de Fumigación y Control de Plagas', 'Comité Interno de Protección Civil', 'Constancias de Capacitación de Brigadistas (DC-3)', 'Convenio de Apoyo Económico', 'Cronograma de Mantenimiento en Instalaciones', 'Detectores de Humo y Alarma Contraincendios (Bitacora e Inventario)', 'Diagrama Unifilar de Instalaciones Eléctricas', 'Constancia de Seguridad Estructural (DRO)', 'Dictamen de Gas (LP / Natural)', 'Dictamen Eléctrico (UVIE)', 'Lámparas de Iluminación de Emergencia (Bitacora e Inventario)', 'Memoria de Cálculo y Planos As-Built', 'Plan de Continuidad de Operaciones', 'Planes, Programas de Estudio y Horarios', 'Plano: Accesibilidad para Personas con Discapacidad', 'Plano: Cajones de Estacionamiento y Ascenso/Descenso', 'Plano: Rutas de Evacuación y Equipos de Emergencia', 'Plano: Ubicación de Botiquines de Primeros Auxilios', 'Planta Docente y Directiva (Títulos y Cédulas)', 'Boleta Predial Vigente', 'Programa Interno de Protección Civil (PIPC)', 'Refrendo de Incorporación de RVOE', 'Registro de Constancia Estructural', 'Registro del Consultor / Tercer Acreditado', 'Reglamento Escolar Interno', 'Señalética Oficial Instalada (Bitacora e Inventario)', 'Sistema de Alerta Sísmica (Bitacora de Pruebas y Mantenimiento)', 'Visto Bueno de Programa de Protección Civil (Municipal o Estatal)', 'Visto Bueno de Seguridad y Operación (Visto Bueno de Bomberos)')) = 60;

-- Conceptos activos sin sección (deben quedar solo los "Otros"):
select nombre, materia from public.compliance_conceptos where activo and cardinality(secciones) = 0;
