-- =============================================================================
-- RAPIMAQ E.I.R.L. — Módulo III: Gestión de Infraestructura TI
-- Migración 002: Consulta parametrizada (RPC) + Tabla y Trigger de Auditoría TI
-- =============================================================================

-- 1. Catálogo oficial de tarifas en servidor (fuente única de verdad para evitar manipulación de precios)
CREATE TABLE IF NOT EXISTS public.catalogo_tarifas (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  unidad TEXT NOT NULL,
  precio_unitario NUMERIC(10, 2) NOT NULL CHECK (precio_unitario > 0),
  minimo NUMERIC(10, 2) NOT NULL CHECK (minimo > 0),
  maximo NUMERIC(10, 2) NOT NULL CHECK (maximo >= minimo),
  activo BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO public.catalogo_tarifas (id, nombre, unidad, precio_unitario, minimo, maximo)
VALUES
  ('retroexcavadora', 'Alquiler de retroexcavadora', 'hora', 120.00, 4, 500),
  ('demolicion', 'Demolición y eliminación', 'm2', 35.00, 10, 10000),
  ('concreto', 'Concreto premezclado f''c=210', 'm3', 380.00, 8, 2000),
  ('construccion', 'Construcción en general (mano de obra)', 'm2', 450.00, 20, 5000)
ON CONFLICT (id) DO UPDATE
SET
  nombre = EXCLUDED.nombre,
  unidad = EXCLUDED.unidad,
  precio_unitario = EXCLUDED.precio_unitario,
  minimo = EXCLUDED.minimo,
  maximo = EXCLUDED.maximo,
  activo = true;

ALTER TABLE public.catalogo_tarifas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public_select_tarifas" ON public.catalogo_tarifas;
CREATE POLICY "public_select_tarifas"
  ON public.catalogo_tarifas
  FOR SELECT
  TO anon, authenticated
  USING (activo = true);

-- 2. Función RPC parametrizada (SECURITY INVOKER: respeta RLS nativo y evita manipulación de precios)
CREATE OR REPLACE FUNCTION public.registrar_cotizacion_segura(
  p_cliente TEXT,
  p_servicio_id TEXT,
  p_cantidad NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tarifa public.catalogo_tarifas%ROWTYPE;
  v_cliente_limpio TEXT;
  v_subtotal NUMERIC(12, 2);
  v_igv NUMERIC(12, 2);
  v_total NUMERIC(12, 2);
BEGIN
  -- Sanitización básica y validación de longitud
  v_cliente_limpio := trim(regexp_replace(coalesce(p_cliente, ''), '<[^>]*>|[<>`"'';]', '', 'g'));
  IF char_length(v_cliente_limpio) < 3 OR char_length(v_cliente_limpio) > 100 THEN
    RAISE EXCEPTION 'Nombre de cliente inválido (debe tener entre 3 y 100 caracteres).';
  END IF;

  -- Búsqueda parametrizada en el catálogo oficial
  SELECT * INTO v_tarifa
  FROM public.catalogo_tarifas
  WHERE id = p_servicio_id AND activo = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Servicio no válido o inactivo: %', p_servicio_id;
  END IF;

  IF p_cantidad IS NULL OR p_cantidad < v_tarifa.minimo OR p_cantidad > v_tarifa.maximo THEN
    RAISE EXCEPTION 'Cantidad fuera de rango permitido (% a % %).',
      v_tarifa.minimo, v_tarifa.maximo, v_tarifa.unidad;
  END IF;

  -- Cálculo exacto con redondeo monetario a 2 decimales (evita error de punto flotante)
  v_subtotal := ROUND(p_cantidad * v_tarifa.precio_unitario, 2);
  v_igv := ROUND(v_subtotal * 0.18, 2);
  v_total := ROUND(v_subtotal + v_igv, 2);

  INSERT INTO public.cotizaciones (
    cliente, servicio, cantidad, unidad, subtotal, igv, total, estado
  )
  VALUES (
    v_cliente_limpio,
    v_tarifa.nombre,
    ROUND(p_cantidad, 2),
    v_tarifa.unidad,
    v_subtotal,
    v_igv,
    v_total,
    'Pendiente'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'cliente', v_cliente_limpio,
    'servicio', v_tarifa.nombre,
    'cantidad', ROUND(p_cantidad, 2),
    'unidad', v_tarifa.unidad,
    'subtotal', v_subtotal,
    'igv', v_igv,
    'total', v_total,
    'estado', 'Pendiente'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_cotizacion_segura(TEXT, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_cotizacion_segura(TEXT, TEXT, NUMERIC) TO anon, authenticated;

-- 3. Tabla inmutable de Auditoría TI (trazabilidad de operaciones)
CREATE TABLE IF NOT EXISTS public.auditoria_cotizaciones (
  id BIGSERIAL PRIMARY KEY,
  fecha_evento TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accion TEXT NOT NULL CHECK (accion IN ('INSERT', 'UPDATE', 'DELETE')),
  cotizacion_id BIGINT,
  usuario_email TEXT NOT NULL DEFAULT 'cliente_publico',
  estado_anterior TEXT,
  estado_nuevo TEXT,
  detalle TEXT NOT NULL,
  datos_snapshot JSONB
);

CREATE INDEX IF NOT EXISTS idx_auditoria_fecha ON public.auditoria_cotizaciones (fecha_evento DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_cotizacion ON public.auditoria_cotizaciones (cotizacion_id);

ALTER TABLE public.auditoria_cotizaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auditoria_cotizaciones FORCE ROW LEVEL SECURITY;

-- Solo lectura para personal autenticado; nadie puede modificar ni borrar la bitácora desde la API
DROP POLICY IF EXISTS "auth_select_auditoria" ON public.auditoria_cotizaciones;
CREATE POLICY "auth_select_auditoria"
  ON public.auditoria_cotizaciones
  FOR SELECT
  TO authenticated
  USING (true);

-- 4. Trigger automático de auditoría sobre public.cotizaciones
CREATE OR REPLACE FUNCTION public.fn_auditar_cotizaciones()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usuario TEXT;
BEGIN
  v_usuario := coalesce(auth.jwt() ->> 'email', 'cliente_publico');

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.auditoria_cotizaciones (
      accion, cotizacion_id, usuario_email, estado_anterior, estado_nuevo, detalle, datos_snapshot
    )
    VALUES (
      'INSERT',
      NEW.id,
      v_usuario,
      NULL,
      NEW.estado,
      format('Registro de cotización: %s — %s (Total S/ %s)', NEW.cliente, NEW.servicio, NEW.total),
      to_jsonb(NEW)
    );
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    NEW.updated_at := NOW();
    INSERT INTO public.auditoria_cotizaciones (
      accion, cotizacion_id, usuario_email, estado_anterior, estado_nuevo, detalle, datos_snapshot
    )
    VALUES (
      'UPDATE',
      NEW.id,
      v_usuario,
      OLD.estado,
      NEW.estado,
      format('Actualización de estado: %s -> %s (%s)', OLD.estado, NEW.estado, NEW.cliente),
      jsonb_build_object('antes', to_jsonb(OLD), 'despues', to_jsonb(NEW))
    );
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.auditoria_cotizaciones (
      accion, cotizacion_id, usuario_email, estado_anterior, estado_nuevo, detalle, datos_snapshot
    )
    VALUES (
      'DELETE',
      OLD.id,
      v_usuario,
      OLD.estado,
      NULL,
      format('Eliminación de cotización #%s (%s — %s)', OLD.id, OLD.cliente, OLD.servicio),
      to_jsonb(OLD)
    );
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_auditoria_cotizaciones ON public.cotizaciones;
CREATE TRIGGER trg_auditoria_cotizaciones
  AFTER INSERT OR DELETE ON public.cotizaciones
  FOR EACH ROW EXECUTE FUNCTION public.fn_auditar_cotizaciones();

DROP TRIGGER IF EXISTS trg_auditoria_cotizaciones_upd ON public.cotizaciones;
CREATE TRIGGER trg_auditoria_cotizaciones_upd
  BEFORE UPDATE ON public.cotizaciones
  FOR EACH ROW EXECUTE FUNCTION public.fn_auditar_cotizaciones();
