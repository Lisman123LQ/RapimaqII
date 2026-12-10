# Changelog — RAPIMAQ E.I.R.L.

## [3.0.0] — Módulo III: Gestión de Infraestructura TI
### Seguridad y Base de Datos
- Migración de credenciales de Supabase a variables de entorno (`.env` + `.env.example`).
- Script SQL endurecido (`supabase/migrations/001_esquema_seguridad_rls.sql`) con `NUMERIC(12,2)`, restricciones `CHECK`, índices y políticas RLS con `FORCE ROW LEVEL SECURITY`.
- Función RPC parametrizada `registrar_cotizacion_segura` que valida límites y calcula montos en el servidor PostgreSQL.
- Tabla inmutable `auditoria_cotizaciones` con triggers automáticos en `INSERT`, `UPDATE` y `DELETE`.
- Sanitización de entradas de usuario y protección contra CSV Injection al exportar respaldos.

### Calidad y Pruebas
- Corrección de precisión de punto flotante en IGV (`3040 * 0.18 = 547.20` exacto).
- Suite automatizada de pruebas unitarias con **Vitest**.
- Suite E2E y captura automática de evidencias con **Playwright** (desktop y móvil).
- Corrección del menú desplegable móvil de Bootstrap en `/cotizador/`.

### Gestión de Servicios TI y DevOps
- Nuevo módulo de **Auditoría TI** y panel de KPIs administrativos con exportación de respaldo CSV.
- Documentación ITIL 4 (`docs/GESTION_CAMBIOS_ITIL.md`) y Matriz de Pruebas ISO 25000 (`docs/MATRIZ_PRUEBAS_ISO25000.md`).
- Pipeline automatizado de CI/CD con GitHub Actions (`.github/workflows/ci-deploy.yml`).

## [2.0.0] — Módulo II: Desarrollo de Software
- Portal web corporativo en HTML5, CSS3 y Bootstrap 5 (`index.html`, `servicios.html`, `como-trabajamos.html`, `cobertura.html`, `contacto.html`).
- Módulo Cotizador interactivo en React + Vite integrado en `/cotizador/`.
- Integración inicial con Supabase y despliegue manual en GitHub Pages.
