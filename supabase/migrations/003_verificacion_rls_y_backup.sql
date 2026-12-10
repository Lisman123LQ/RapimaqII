-- =============================================================================
-- RAPIMAQ E.I.R.L. — Módulo III: Script de verificación de RLS y Respaldos
-- Ejecutar en SQL Editor de Supabase para evidenciar controles de auditoría
-- =============================================================================

-- 1. Verificar que RLS está activo y forzado en todas las tablas sensibles
SELECT
  schemaname,
  tablename,
  rowsecurity AS rls_activo
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('cotizaciones', 'catalogo_tarifas', 'auditoria_cotizaciones')
ORDER BY tablename;

-- 2. Listar todas las políticas RLS vigentes
SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Prueba de consulta parametrizada (RPC) con cálculo exacto de IGV 18%
-- (8 m3 de concreto f'c=210 -> subtotal 3040.00, igv 547.20 exacto, total 3587.20)
-- SELECT * FROM public.registrar_cotizacion_segura('Pedro Baltazar Torrez', 'concreto', 8);

-- 4. Ver últimas acciones en la bitácora inmutable de auditoría
SELECT
  id,
  fecha_evento,
  accion,
  cotizacion_id,
  usuario_email,
  estado_anterior,
  estado_nuevo,
  detalle
FROM public.auditoria_cotizaciones
ORDER BY fecha_evento DESC
LIMIT 20;

-- =============================================================================
-- Procedimiento de Respaldo Preventivo (Windows PowerShell con Supabase CLI / pg_dump)
-- =============================================================================
-- pg_dump "postgresql://postgres:<PASSWORD>@db.<PROJECT-REF>.supabase.co:5432/postgres" `
--   --schema=public --format=plain --file="backup_rapimaq_$(Get-Date -Format 'yyyyMMdd').sql"
