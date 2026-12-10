import { describe, it, expect } from "vitest";
import { servicios } from "../../src/data/servicios";
import {
  redondearMoneda,
  sanitizarTexto,
  validarCotizacion,
  calcularMontos,
  formatearCantidad,
  construirUrlWhatsApp,
  generarCsvCotizaciones,
} from "../../src/utils/cotizacion";

const retro = servicios.find((s) => s.id === "retroexcavadora");
const concreto = servicios.find((s) => s.id === "concreto");

describe("Exactitud monetaria e IGV 18% (ISO 25010)", () => {
  it("corrige el error de punto flotante del Módulo II (8 m3 de concreto -> IGV 547.20 exacto)", () => {
    const montos = calcularMontos(concreto, 8);
    expect(montos.subtotal).toBe(3040);
    expect(montos.igv).toBe(547.2);
    expect(montos.total).toBe(3587.2);
    expect(String(montos.igv)).not.toContain("547.1999999999999");
  });

  it("calcula correctamente alquiler de retroexcavadora por 5 horas", () => {
    const montos = calcularMontos(retro, 5);
    expect(montos).toEqual({ subtotal: 600, igv: 108, total: 708 });
  });

  it("retorna ceros ante valores negativos, vacíos o NaN", () => {
    expect(calcularMontos(retro, "")).toEqual({ subtotal: 0, igv: 0, total: 0 });
    expect(calcularMontos(retro, -4)).toEqual({ subtotal: 0, igv: 0, total: 0 });
    expect(calcularMontos(retro, "abc")).toEqual({ subtotal: 0, igv: 0, total: 0 });
  });

  it("redondea correctamente casos decimales complejos", () => {
    expect(redondearMoneda(1.005)).toBe(1.01);
    expect(redondearMoneda(547.1999999999999)).toBe(547.2);
  });
});

describe("Validación de entradas y casos borde (Fiabilidad)", () => {
  it("rechaza cantidad inferior al mínimo del servicio", () => {
    const res = validarCotizacion({
      cliente: "Constructora Norte SAC",
      servicio: retro,
      cantidad: 2,
    });
    expect(res.valido).toBe(false);
    expect(res.errores[0]).toContain("mínimo");
  });

  it("rechaza cantidad superior al máximo permitido en línea", () => {
    const res = validarCotizacion({
      cliente: "Constructora Norte SAC",
      servicio: retro,
      cantidad: 9999,
    });
    expect(res.valido).toBe(false);
    expect(res.errores[0]).toContain("máxima");
  });

  it("rechaza nombre de cliente vacío o demasiado corto", () => {
    const res = validarCotizacion({
      cliente: "  Jo ",
      servicio: retro,
      cantidad: 4,
    });
    expect(res.valido).toBe(false);
    expect(res.errores[0]).toContain("mínimo 3 caracteres");
  });

  it("acepta una cotización válida y normaliza espacios", () => {
    const res = validarCotizacion({
      cliente: "   Pedro   Baltazar Torrez  ",
      servicio: concreto,
      cantidad: "8",
    });
    expect(res.valido).toBe(true);
    expect(res.datosLimpios.cliente).toBe("Pedro Baltazar Torrez");
    expect(res.datosLimpios.cantidad).toBe(8);
  });
});

describe("Seguridad: sanitización XSS / SQLi y CSV Injection", () => {
  it("elimina etiquetas HTML y caracteres peligrosos del nombre del cliente", () => {
    const limpio = sanitizarTexto("<script>alert('xss')</script> Juan'; DROP TABLE--");
    expect(limpio).not.toContain("<script>");
    expect(limpio).not.toContain("'");
    expect(limpio).not.toContain(";");
    expect(limpio).toContain("Juan");
  });

  it("neutraliza fórmulas maliciosas en exportación CSV (CSV Injection)", () => {
    const csv = generarCsvCotizaciones([
      {
        id: 10,
        fecha: "2026-11-15T10:00:00Z",
        cliente: "=CMD|' /C calc'!A0",
        servicio: "Alquiler de retroexcavadora",
        cantidad: 4,
        unidad: "hora",
        subtotal: 480,
        igv: 86.4,
        total: 566.4,
        estado: "Pendiente",
      },
    ]);
    expect(csv).toContain("\"'=CMD");
  });

  it("pluraliza unidades y construye URL válida de WhatsApp", () => {
    expect(formatearCantidad(1, "hora")).toBe("1 hora");
    expect(formatearCantidad(5, "hora")).toBe("5 horas");
    expect(formatearCantidad(8, "m3")).toBe("8 m3");
    const url = construirUrlWhatsApp({
      cliente: "Juan Pérez",
      servicio: "Alquiler de retroexcavadora",
      cantidad: 5,
      unidad: "hora",
      subtotal: 600,
      igv: 108,
      total: 708,
    });
    expect(url).toContain("https://wa.me/51966934715?text=");
    expect(url).toContain("708.00");
  });
});
