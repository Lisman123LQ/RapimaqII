# RAPIMAQ E.I.R.L. — Plataforma Web y Gestión de Infraestructura TI (Módulo III)

Evolución del proyecto del Módulo II (`RapimaqII`) incorporando prácticas de **Pruebas y Calidad de Software (ISO/IEC 25000)**, **Gestión de Servicios TI (ITIL 4)** y **Soporte de Auditoría de TI (Seguridad, RLS, Consultas Parametrizadas RPC y Trazabilidad)**.

## Estructura del proyecto

- `index.html`, `servicios.html`, `como-trabajamos.html`, `cobertura.html`, `contacto.html`, `styles.css`, `img/`: Portal corporativo responsivo (HTML5, CSS3, Bootstrap 5).
- `cotizador/`: Compilación de producción del cotizador lista para GitHub Pages.
- `cotizador-rapimaq/`: Código fuente editable del cotizador (React + Vite + Vitest + Playwright).
- `supabase/migrations/`: Scripts SQL endurecidos (esquema `NUMERIC(12,2)`, políticas RLS, función RPC parametrizada `registrar_cotizacion_segura`, tabla y trigger `auditoria_cotizaciones`).
- `docs/`: Documentación ITIL 4 (`GESTION_CAMBIOS_ITIL.md`) y Matriz de Pruebas (`MATRIZ_PRUEBAS_ISO25000.md`).
- `evidencias-modulo3/`: Capturas automatizadas generadas con Playwright para los anexos del informe.

## Ejecución en Windows (PowerShell)

```powershell
cd C:\lismanProyecto\rapimaq-modulo3\cotizador-rapimaq
Copy-Item .env.example .env
npm install

# 1. Pruebas unitarias y de seguridad (Vitest)
npm test

# 2. Compilar e integrar en /cotizador/
npm run build:portal

# 3. Pruebas E2E + generación de capturas de evidencia (Playwright)
npm run evidencias
```
