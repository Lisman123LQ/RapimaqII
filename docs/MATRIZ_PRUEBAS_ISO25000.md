# Matriz de Pruebas de Calidad y Seguridad (ISO/IEC 25000) — RAPIMAQ E.I.R.L.

**Herramientas de verificación:**
- **Pruebas unitarias y casos borde:** Vitest (`cotizador-rapimaq/tests/unit/cotizacion.test.js`)
- **Pruebas funcionales, seguridad RLS/Auth y responsividad:** Playwright (`cotizador-rapimaq/tests/e2e/rapimaq.spec.js`)

| ID | Categoría ISO 25010 | Caso de prueba | Entrada / Acción | Resultado esperado | Evidencia |
|---|---|---|---|---|---|
| CP-01 | Adecuación Funcional | Navegación del portal corporativo | Abrir `index.html` y verificar secciones y enlace a `/cotizador/` | Carga sin errores de consola y navega correctamente | `01-portal-inicio.png` |
| CP-02 | Adecuación Funcional | Filtrado de catálogo por categoría | Seleccionar filtro `Concreto` en el catálogo | Muestra únicamente `Concreto premezclado f'c=210` | `02-catalogo-servicios.png` |
| CP-03 | Exactitud Funcional | Cálculo exacto de IGV 18% (caso bug Módulo II) | Servicio `Concreto` (`S/ 380/m3`), cantidad `8 m3` | Subtotal `S/ 3040.00`, IGV `S/ 547.20` exacto, Total `S/ 3587.20` | `03-cotizador-calculo-exacto.png` |
| CP-04 | Fiabilidad / Casos borde | Validación de cantidad menor al mínimo | Retroexcavadora (`mín. 4 h`) con cantidad `2` | Bloquea registro y muestra alerta de mínimo requerido | `04-validacion-minimo-seguridad.png` |
| CP-05 | Seguridad | Sanitización de entrada maliciosa (XSS / SQLi) | Cliente `<script>alert(1)</script> Constructora Norte` | Limpia etiquetas peligrosas antes del envío parametrizado RPC | Test Vitest + E2E |
| CP-06 | Seguridad (RLS / Auth) | Control de acceso anónimo al Historial | Acceder a pestaña `Historial` sin sesión iniciada | Muestra formulario de acceso restringido; 0 filas expuestas | `05-seguridad-acceso-restringido.png` |
| CP-07 | Seguridad (Auth) | Rechazo de credenciales inválidas | Intentar login con contraseña incorrecta | Mensaje de acceso denegado; sesión permanece nula | Test Playwright |
| CP-08 | Seguridad + Trazabilidad | Login autorizado, KPIs y cambio de estado | Iniciar sesión como personal y marcar cotización `Atendido` | Actualiza estado, registra `atendido_por` y actualiza KPIs | `06-historial-autenticado-kpis.png` |
| CP-09 | Auditabilidad (Soporte TI) | Bitácora inmutable de Auditoría TI | Abrir pestaña `Auditoría TI` tras cambio de estado | Lista eventos `INSERT` / `UPDATE` con usuario responsable y hora | `07-auditoria-ti-trazabilidad.png` |
| CP-10 | Usabilidad / Portabilidad | Vista móvil responsiva (390x844) | Renderizar cotizador en viewport móvil y abrir menú | Layout sin desbordamiento horizontal; controles legibles | `08-responsive-movil.png` |
