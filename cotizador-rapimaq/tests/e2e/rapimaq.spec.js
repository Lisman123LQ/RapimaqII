import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const EVIDENCIAS_DIR = path.resolve(process.cwd(), "..", "evidencias-modulo3");
fs.mkdirSync(EVIDENCIAS_DIR, { recursive: true });

function crearMockSupabase() {
  let sesionActiva = null;
  let nextId = 7;

  const cotizaciones = [
    {
      id: 6,
      fecha: "2026-11-18T14:20:00.000Z",
      cliente: "Juan Sandoval Bermúdez",
      servicio: "Alquiler de retroexcavadora",
      cantidad: 5,
      unidad: "hora",
      subtotal: 600,
      igv: 108,
      total: 708,
      estado: "Pendiente",
      atendido_por: null,
      atendido_en: null,
    },
    {
      id: 5,
      fecha: "2026-11-16T11:05:00.000Z",
      cliente: "Jordan Blas Zavala",
      servicio: "Construcción en general (mano de obra)",
      cantidad: 20,
      unidad: "m2",
      subtotal: 9000,
      igv: 1620,
      total: 10620,
      estado: "Atendido",
      atendido_por: "admin@rapimaq.pe",
      atendido_en: "2026-11-16T15:30:00.000Z",
    },
    {
      id: 4,
      fecha: "2026-11-14T09:15:00.000Z",
      cliente: "Juana Gonzalez Bravo",
      servicio: "Demolición y eliminación",
      cantidad: 10,
      unidad: "m2",
      subtotal: 350,
      igv: 63,
      total: 413,
      estado: "Pendiente",
      atendido_por: null,
      atendido_en: null,
    },
    {
      id: 3,
      fecha: "2026-11-12T16:40:00.000Z",
      cliente: "Pedro Baltazar Torrez",
      servicio: "Concreto premezclado f'c=210",
      cantidad: 8,
      unidad: "m3",
      subtotal: 3040,
      igv: 547.2,
      total: 3587.2,
      estado: "Atendido",
      atendido_por: "admin@rapimaq.pe",
      atendido_en: "2026-11-12T18:10:00.000Z",
    },
  ];

  const auditoria = [
    {
      id: 103,
      fecha_evento: "2026-11-18T14:20:00.000Z",
      accion: "INSERT",
      cotizacion_id: 6,
      usuario_email: "cliente_publico",
      estado_anterior: null,
      estado_nuevo: "Pendiente",
      detalle: "Registro parametrizado RPC: Juan Sandoval Bermúdez (Total S/ 708.00)",
    },
    {
      id: 102,
      fecha_evento: "2026-11-16T15:30:00.000Z",
      accion: "UPDATE",
      cotizacion_id: 5,
      usuario_email: "admin@rapimaq.pe",
      estado_anterior: "Pendiente",
      estado_nuevo: "Atendido",
      detalle: "Actualización de estado: Pendiente -> Atendido (Jordan Blas Zavala)",
    },
    {
      id: 101,
      fecha_evento: "2026-11-12T18:10:00.000Z",
      accion: "UPDATE",
      cotizacion_id: 3,
      usuario_email: "admin@rapimaq.pe",
      estado_anterior: "Pendiente",
      estado_nuevo: "Atendido",
      detalle: "Actualización de estado: Pendiente -> Atendido (Pedro Baltazar Torrez)",
    },
  ];

  const tarifas = {
    retroexcavadora: { nombre: "Alquiler de retroexcavadora", unidad: "hora", precio: 120 },
    demolicion: { nombre: "Demolición y eliminación", unidad: "m2", precio: 35 },
    concreto: { nombre: "Concreto premezclado f'c=210", unidad: "m3", precio: 380 },
    construccion: { nombre: "Construcción en general (mano de obra)", unidad: "m2", precio: 450 },
  };

  async function instalarEnPagina(page) {
    // Mock Supabase Auth
    await page.route("**/auth/v1/token**", async (route) => {
      const body = route.request().postDataJSON() || {};
      if (body.email === "admin@rapimaq.pe" && body.password === "Rapimaq2026!") {
        sesionActiva = {
          access_token: "mock-jwt-rapimaq-mod3",
          token_type: "bearer",
          expires_in: 3600,
          refresh_token: "mock-refresh-token",
          user: {
            id: "user-admin-rapimaq-01",
            email: "admin@rapimaq.pe",
            role: "authenticated",
          },
        };
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(sesionActiva),
        });
      } else {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: "invalid_grant",
            error_description: "Invalid login credentials",
          }),
        });
      }
    });

    await page.route("**/auth/v1/logout**", async (route) => {
      sesionActiva = null;
      await route.fulfill({ status: 204, body: "" });
    });

    await page.route("**/auth/v1/user**", async (route) => {
      if (!sesionActiva) {
        await route.fulfill({ status: 401, body: JSON.stringify({ message: "Unauthorized" }) });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(sesionActiva.user),
        });
      }
    });

    // Mock RPC parametrizada registrar_cotizacion_segura
    await page.route("**/rest/v1/rpc/registrar_cotizacion_segura**", async (route) => {
      const { p_cliente, p_servicio_id, p_cantidad } = route.request().postDataJSON();
      const t = tarifas[p_servicio_id];
      const subtotal = Math.round(p_cantidad * t.precio * 100) / 100;
      const igv = Math.round(subtotal * 0.18 * 100) / 100;
      const total = Math.round((subtotal + igv) * 100) / 100;
      const nueva = {
        id: nextId++,
        fecha: new Date().toISOString(),
        cliente: p_cliente,
        servicio: t.nombre,
        cantidad: p_cantidad,
        unidad: t.unidad,
        subtotal,
        igv,
        total,
        estado: "Pendiente",
        atendido_por: null,
        atendido_en: null,
      };
      cotizaciones.unshift(nueva);
      auditoria.unshift({
        id: 200 + nextId,
        fecha_evento: nueva.fecha,
        accion: "INSERT",
        cotizacion_id: nueva.id,
        usuario_email: sesionActiva ? sesionActiva.user.email : "cliente_publico",
        estado_anterior: null,
        estado_nuevo: "Pendiente",
        detalle: `Registro parametrizado RPC: ${nueva.cliente} — ${nueva.servicio} (Total S/ ${nueva.total.toFixed(2)})`,
      });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(nueva),
      });
    });

    // Mock tabla cotizaciones (con simulación estricta de RLS)
    await page.route("**/rest/v1/cotizaciones**", async (route) => {
      const method = route.request().method();
      const url = new URL(route.request().url());

      if (method === "GET") {
        if (!sesionActiva) {
          // Simulación de política RLS: anónimo no ve filas
          await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(cotizaciones),
        });
        return;
      }

      if (method === "PATCH") {
        if (!sesionActiva) {
          await route.fulfill({ status: 403, body: JSON.stringify({ message: "RLS denied" }) });
          return;
        }
        const idMatch = (url.searchParams.get("id") || "").replace("eq.", "");
        const idNum = Number(idMatch);
        const body = route.request().postDataJSON();
        const fila = cotizaciones.find((c) => c.id === idNum);
        if (fila) {
          const anterior = fila.estado;
          Object.assign(fila, body);
          auditoria.unshift({
            id: 300 + auditoria.length,
            fecha_evento: new Date().toISOString(),
            accion: "UPDATE",
            cotizacion_id: fila.id,
            usuario_email: sesionActiva.user.email,
            estado_anterior: anterior,
            estado_nuevo: fila.estado,
            detalle: `Actualización de estado: ${anterior} -> ${fila.estado} (${fila.cliente})`,
          });
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([fila]),
          });
          return;
        }
      }

      if (method === "DELETE") {
        const idNum = Number((url.searchParams.get("id") || "").replace("eq.", ""));
        const idx = cotizaciones.findIndex((c) => c.id === idNum);
        if (idx >= 0) {
          const [eliminada] = cotizaciones.splice(idx, 1);
          auditoria.unshift({
            id: 400 + auditoria.length,
            fecha_evento: new Date().toISOString(),
            accion: "DELETE",
            cotizacion_id: eliminada.id,
            usuario_email: sesionActiva?.user?.email || "sistema",
            estado_anterior: eliminada.estado,
            estado_nuevo: null,
            detalle: `Eliminación de cotización #${eliminada.id} (${eliminada.cliente})`,
          });
        }
        await route.fulfill({ status: 204, body: "" });
        return;
      }

      await route.continue();
    });

    // Mock tabla auditoria_cotizaciones (solo lectura autenticada)
    await page.route("**/rest/v1/auditoria_cotizaciones**", async (route) => {
      if (!sesionActiva) {
        await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(auditoria),
      });
    });
  }

  return { instalarEnPagina };
}

test.describe("RAPIMAQ Módulo III — Calidad, Seguridad RLS, Auditoría y Evidencias", () => {
  test("Flujo completo E2E y captura de evidencias del Módulo III", async ({ page }) => {
    const mock = crearMockSupabase();
    await mock.instalarEnPagina(page);

    // 1. Portal corporativo principal (index.html)
    await page.goto("/index.html");
    await expect(page).toHaveTitle(/RAPIMAQ/i);
    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "01-portal-inicio.png"),
      fullPage: false,
    });

    // 2. Navegación al módulo Cotizador -> Catálogo
    await page.goto("/cotizador/");
    await expect(page.getByRole("heading", { name: "Catálogo de servicios" })).toBeVisible();
    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "02-catalogo-servicios.png"),
      fullPage: true,
    });

    // 3. Prueba de filtrado de catálogo + cálculo exacto IGV 18% (Concreto 8 m3 = 547.20 exacto)
    await page.getByRole("button", { name: "Concreto" }).click();
    await expect(page.getByText("Concreto premezclado f'c=210")).toBeVisible();
    await page.getByRole("button", { name: "Cotizar este servicio" }).click();

    await page.locator('input[name="cliente"]').fill("Constructora Chimbote SAC");
    await page.locator('input[name="cantidad"]').fill("8");

    await expect(page.getByTestId("monto-subtotal")).toHaveText("S/ 3040.00");
    await expect(page.getByTestId("monto-igv")).toHaveText("S/ 547.20");
    await expect(page.getByTestId("monto-total")).toHaveText("S/ 3587.20");

    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "03-cotizador-calculo-exacto.png"),
      fullPage: true,
    });

    // Registrar cotización mediante RPC parametrizada
    await page.getByRole("button", { name: "Registrar cotización" }).click();
    await expect(page.getByTestId("mensaje-cotizacion")).toContainText("registrada de forma segura");

    // 4. Caso borde: cantidad menor al mínimo + sanitización de entrada maliciosa
    await page.locator('select[name="servicio"]').selectOption("retroexcavadora");
    await page.locator('input[name="cliente"]').fill("<script>alert(1)</script> Obra Norte");
    await page.locator('input[name="cantidad"]').fill("2");
    await expect(page.getByTestId("aviso-minimo")).toContainText("mínimo");

    await page.getByRole("button", { name: "Registrar cotización" }).click();
    await expect(page.getByTestId("mensaje-cotizacion")).toContainText("mínimo");
    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "04-validacion-minimo-seguridad.png"),
      fullPage: true,
    });

    // 5. Seguridad RLS / Auth: usuario anónimo no accede al historial
    await page.getByTestId("tab-historial").click();
    await expect(page.getByRole("heading", { name: "Acceso del personal autorizado" })).toBeVisible();
    await expect(page.getByTestId("tab-auditoria")).toHaveCount(0);

    // Intento con credenciales inválidas
    await page.locator('input[name="email"]').fill("intruso@correo.com");
    await page.locator('input[name="password"]').fill("claveIncorrecta");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page.getByTestId("error-login")).toContainText("Acceso denegado");
    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "05-seguridad-acceso-restringido.png"),
      fullPage: true,
    });

    // 6. Login autorizado -> Historial con KPIs + cambio de estado trazable
    await page.locator('input[name="email"]').fill("admin@rapimaq.pe");
    await page.locator('input[name="password"]').fill("Rapimaq2026!");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();

    await expect(page.getByTestId("sesion-usuario")).toContainText("admin@rapimaq.pe");
    await expect(page.getByTestId("kpis-historial")).toBeVisible();

    // Cambiar estado de la cotización #6 (Pendiente -> Atendido)
    await page.getByTestId("btn-estado-6").click();
    await expect(page.getByTestId("btn-estado-6")).toHaveText("Atendido");
    await expect(page.getByTestId("mensaje-historial")).toContainText("admin@rapimaq.pe");

    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "06-historial-autenticado-kpis.png"),
      fullPage: true,
    });

    // 7. Auditoría TI: verificar bitácora inmutable con el INSERT RPC y el UPDATE reciente
    await page.getByTestId("tab-auditoria").click();
    await expect(page.getByTestId("vista-auditoria")).toBeVisible();
    await expect(page.getByText("Constructora Chimbote SAC").first()).toBeVisible();
    await expect(
      page.getByText("Actualización de estado: Pendiente -> Atendido (Juan Sandoval Bermúdez)")
    ).toBeVisible();

    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "07-auditoria-ti-trazabilidad.png"),
      fullPage: true,
    });

    // 8. Prueba de diseño responsivo en móvil (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("tab-cotizador").click();
    await page.locator('select[name="servicio"]').selectOption("concreto");
    await page.locator('input[name="cliente"]').fill("Obra Nuevo Chimbote");
    await page.locator('input[name="cantidad"]').fill("10");
    await expect(page.getByTestId("monto-total")).toHaveText("S/ 4484.00");

    // Verificar que no hay desbordamiento horizontal en móvil
    const sinDesborde = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(sinDesborde).toBe(true);

    await page.screenshot({
      path: path.join(EVIDENCIAS_DIR, "08-responsive-movil.png"),
      fullPage: true,
    });
  });
});
