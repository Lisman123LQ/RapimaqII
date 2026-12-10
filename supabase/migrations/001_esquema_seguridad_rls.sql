-- =============================================================================
-- RAPIMAQ E.I.R.L. — Módulo III: Gestión de Infraestructura TI
-- Migración 001: Esquema endurecido, restricciones CHECK, índices y políticas RLS
-- =============================================================================

-- 1. Tabla principal de cotizaciones con tipos monetarios exactos (NUMERIC(12,2))
CREATE TABLE IF NOT EXISTS public.cotizaciones (
  id BIGSERIAL PRIMARY KEY,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cliente TEXT NOT NULL,
  servicio TEXT NOT NULL,
  cantidad NUMERIC(10, 2) NOT NULL,
  unidad TEXT NOT NULL,
  subtotal NUMERIC(12, 2) NOT NULL,
  igv NUMERIC(12, 2) NOT NULL,
  total NUMERIC(12, 2) NOT NULL,
  estado TEXT NOT NULL DEFAULT 'Pendiente',
  atendido_por TEXT,
  atendido_en TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Restricciones de integridad (previenen registros inválidos desde cliente)
  CONSTRAINT chk_cliente_longitud CHECK (char_length(trim(cliente)) BETWEEN 3 AND 100),
  CONSTRAINT chk_cantidad_positiva CHECK (cantidad > 0 AND cantidad <= 10000),
  CONSTRAINT chk_unidad_valida CHECK (unidad IN ('hora', 'm2', 'm3', 'día', 'dia')),
  CONSTRAINT chk_montos_no_negativos CHECK (subtotal >= 0 AND igv >= 0 AND total >= 0),
  CONSTRAINT chk_total_coherente CHECK (total = ROUND(subtotal + igv, 2)),
  CONSTRAINT chk_estado_valido CHECK (estado IN ('Pendiente', 'Atendido'))
);

-- 2. Índices para consultas frecuentes del historial administrativo
CREATE INDEX IF NOT EXISTS idx_cotizaciones_fecha ON public.cotizaciones (fecha DESC);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_estado ON public.cotizaciones (estado);

-- 3. Activación obligatoria de Row Level Security (RLS)
ALTER TABLE public.cotizaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizaciones FORCE ROW LEVEL SECURITY;

-- Limpieza idempotente de políticas previas
DROP POLICY IF EXISTS "anon_insert_cotizaciones" ON public.cotizaciones;
DROP POLICY IF EXISTS "auth_select_cotizaciones" ON public.cotizaciones;
DROP POLICY IF EXISTS "auth_update_cotizaciones" ON public.cotizaciones;
DROP POLICY IF EXISTS "auth_delete_cotizaciones" ON public.cotizaciones;

-- Política 1: Usuarios públicos (anon) SOLO pueden registrar cotizaciones en estado Pendiente
-- y sin manipular campos de auditoría (atendido_por / atendido_en).
CREATE POLICY "anon_insert_cotizaciones"
  ON public.cotizaciones
  FOR INSERT
  TO anon
  WITH CHECK (
    estado = 'Pendiente'
    AND atendido_por IS NULL
    AND atendido_en IS NULL
  );

-- Política 2: Personal autenticado puede consultar el historial completo
CREATE POLICY "auth_select_cotizaciones"
  ON public.cotizaciones
  FOR SELECT
  TO authenticated
  USING (true);

-- Política 3: Personal autenticado puede actualizar estado y trazabilidad
CREATE POLICY "auth_update_cotizaciones"
  ON public.cotizaciones
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (estado IN ('Pendiente', 'Atendido'));

-- Política 4: Personal autenticado puede eliminar registros de prueba o duplicados
CREATE POLICY "auth_delete_cotizaciones"
  ON public.cotizaciones
  FOR DELETE
  TO authenticated
  USING (true);
