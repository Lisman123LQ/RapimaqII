# Gestión de Servicios TI y Cambios (ITIL 4) — RAPIMAQ E.I.R.L.

**Sistema:** Plataforma Web Corporativa y Cotizador Automático (`Rapimaq`)  
**Módulo Formativo:** Módulo III — Gestión de Infraestructura TI  
**Versión actual:** `v3.0.0` (evolución sobre `v2.0.0` del Módulo II)

---

## 1. Catálogo de Servicios TI del Portal

| Servicio TI | Descripción | Disponibilidad objetivo (SLA) | Responsable |
|---|---|---|---|
| Portal Corporativo Web | Sitio informativo responsivo alojado en GitHub Pages (`index.html`, `servicios.html`, `cobertura.html`, `contacto.html`) | 99.5% (24/7) | Soporte TI |
| Módulo Cotizador Automático | Aplicación SPA React + Vite compilada en `/cotizador/` con cálculo exacto de IGV 18% | 99.5% (24/7) | Soporte TI |
| Base de Datos y Autenticación | Instancia PostgreSQL + Supabase Auth + RLS + Bitácora de auditoría | 99.5% | Administrador BD / TI |
| Atención Comercial WhatsApp | Enlace directo estructurado con resumen de cotización al número `966 934 715` | Horario laboral (8:00–18:00) | Área Administrativa |

---

## 2. Registro de Solicitudes de Cambio (RFC — Change Enablement)

| RFC | Fecha | Descripción del cambio | Tipo | Estado | Verificación |
|---|---|---|---|---|---|
| RFC-001 | Nov 2026 | Extracción de credenciales hardcodeadas de `supabaseClient.js` hacia variables de entorno `.env` | Estándar / Seguridad | Implementado | Revisión de código + `.gitignore` |
| RFC-002 | Nov 2026 | Corrección de error de punto flotante en cálculo de IGV (`547.1999999999999` → `547.20`) mediante `redondearMoneda()` y `NUMERIC(12,2)` | Normal / Calidad | Implementado | Suite Vitest (100% aprobada) |
| RFC-003 | Nov 2026 | Implementación de RPC parametrizada `registrar_cotizacion_segura` y sanitización de entradas en cliente/servidor | Normal / Seguridad | Implementado | Migración SQL `002` + Tests E2E |
| RFC-004 | Nov 2026 | Endurecimiento de políticas RLS + creación de tabla inmutable `auditoria_cotizaciones` con trigger automático | Normal / Auditoría | Implementado | Script SQL `003` + Playwright E2E |
| RFC-005 | Nov 2026 | Módulo UI de Auditoría TI, KPIs administrativos y exportación de respaldo CSV protegida contra CSV Injection | Estándar / Continuidad | Implementado | Playwright E2E + Capturas |
| RFC-006 | Nov 2026 | Pipeline CI/CD en GitHub Actions (Vitest + Build + Deploy a GitHub Pages) | Estándar / DevOps | Implementado | `.github/workflows/ci-deploy.yml` |

---

## 3. Registro de Incidencias y Causas Raíz (Incident & Problem Management)

| ID | Incidencia detectada | Causa raíz | Solución aplicada |
|---|---|---|---|
| INC-001 | El IGV de `8 m3` de concreto se guardaba como `547.1999999999999` en Supabase | Multiplicación binaria IEEE-754 sin redondeo en JS (`subtotal * 0.18`) y columna `numeric` sin escala fija | Función `redondearMoneda()` en `src/utils/cotizacion.js` + `NUMERIC(12,2)` y `ROUND(..., 2)` en PostgreSQL |
| INC-002 | Menú hamburguesa móvil del `/cotizador/` no desplegaba enlaces | `cotizador/index.html` no importaba el bundle JS de Bootstrap 5 | Importación de `bootstrap/dist/js/bootstrap.bundle.min.js` en `src/main.jsx` |
| INC-003 | Credenciales de Supabase expuestas directamente en el código fuente | Variables `SUPABASE_URL` y `SUPABASE_KEY` escritas como literales en `supabaseClient.js` | Migración a `import.meta.env.VITE_*` y plantilla `.env.example` |
| INC-004 | Falta de trazabilidad completa al eliminar o revertir estados de cotizaciones | Solo se almacenaba `atendido_por` en la fila activa, perdiendo historial al revertir o eliminar | Tabla `auditoria_cotizaciones` con triggers `INSERT`/`UPDATE`/`DELETE` y vista `Auditoría TI` |

---

## 4. Política de Respaldos y Continuidad

- **Código fuente:** Control de versiones distribuido en Git/GitHub con rama protegida `main` y rama de trabajo `modulo-3-infraestructura-ti`.
- **Base de datos (preventivo mensual):** Exportación SQL con `pg_dump` (ver `supabase/migrations/003_verificacion_rls_y_backup.sql`).
- **Respaldo operativo rápido:** Botón **Exportar respaldo CSV** disponible para personal autenticado dentro del Historial de cotizaciones.
