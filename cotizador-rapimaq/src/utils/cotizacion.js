import { IGV, WHATSAPP_TELEFONO } from "../data/servicios";

/**
 * Redondeo determinístico a 2 decimales para evitar errores de punto flotante
 * (ej. 3040 * 0.18 = 547.1999999999999 -> 547.20).
 */
export function redondearMoneda(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return 0;
  return Math.round((numero + Number.EPSILON) * 100) / 100;
}

/**
 * Sanitiza texto ingresado por el usuario eliminando etiquetas HTML,
 * caracteres de control y espacios redundantes (prevención básica XSS / inyección).
 */
export function sanitizarTexto(texto, maxLen = 100) {
  if (typeof texto !== "string") return "";
  return texto
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[<>`"'\\;]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Valida la entrada de una cotización antes de enviarla al servidor.
 * Retorna { valido, errores, datosLimpios }.
 */
export function validarCotizacion({ cliente, servicio, cantidad }) {
  const errores = [];
  const clienteLimpio = sanitizarTexto(cliente, 100);
  const cantNum = Number(cantidad);

  if (!clienteLimpio || clienteLimpio.length < 3) {
    errores.push("Ingresa el nombre del cliente (mínimo 3 caracteres).");
  }

  if (!servicio) {
    errores.push("Selecciona un servicio válido del catálogo.");
  }

  if (!Number.isFinite(cantNum) || cantNum <= 0) {
    errores.push("Ingresa una cantidad numérica mayor a cero.");
  } else if (servicio) {
    if (cantNum < servicio.minimo) {
      errores.push(`El mínimo para ${servicio.nombre} es ${servicio.minimo} ${servicio.unidad}.`);
    }
    if (servicio.maximo && cantNum > servicio.maximo) {
      errores.push(`La cantidad máxima permitida por cotización en línea es ${servicio.maximo} ${servicio.unidad}.`);
    }
  }

  return {
    valido: errores.length === 0,
    errores,
    datosLimpios: {
      cliente: clienteLimpio,
      cantidad: Number.isFinite(cantNum) ? redondearMoneda(cantNum) : 0,
    },
  };
}

/**
 * Calcula subtotal, IGV (18%) y total con precisión exacta de 2 decimales.
 */
export function calcularMontos(servicio, cantidad) {
  const cantNum = Number(cantidad);
  if (!servicio || !Number.isFinite(cantNum) || cantNum <= 0) {
    return { subtotal: 0, igv: 0, total: 0 };
  }
  const subtotal = redondearMoneda(cantNum * servicio.precioUnitario);
  const igv = redondearMoneda(subtotal * IGV);
  const total = redondearMoneda(subtotal + igv);
  return { subtotal, igv, total };
}

export function formatearCantidad(n, unidad) {
  const pluralizable = ["hora", "día", "dia"].includes(unidad);
  return `${n} ${pluralizable && Number(n) !== 1 ? `${unidad}s` : unidad}`;
}

export function formatearFecha(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatearFechaHora(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function construirUrlWhatsApp(cotizacion) {
  const mensaje =
    `Hola, soy ${cotizacion.cliente}. Quiero confirmar mi cotización de RAPIMAQ:\n` +
    `Servicio: ${cotizacion.servicio}\n` +
    `Cantidad: ${formatearCantidad(cotizacion.cantidad, cotizacion.unidad)}\n` +
    `Subtotal: S/ ${Number(cotizacion.subtotal).toFixed(2)}\n` +
    `IGV (18%): S/ ${Number(cotizacion.igv).toFixed(2)}\n` +
    `Total: S/ ${Number(cotizacion.total).toFixed(2)}`;
  return `https://wa.me/${WHATSAPP_TELEFONO}?text=${encodeURIComponent(mensaje)}`;
}

/**
 * Genera contenido CSV seguro contra CSV Injection (=, +, -, @ al inicio de celda)
 * para respaldos operativos desde el panel autenticado.
 */
export function generarCsvCotizaciones(cotizaciones) {
  const escaparCelda = (val) => {
    let str = val == null ? "" : String(val);
    if (/^[=+\-@]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const encabezados = [
    "ID",
    "Fecha",
    "Cliente",
    "Servicio",
    "Cantidad",
    "Unidad",
    "Subtotal",
    "IGV",
    "Total",
    "Estado",
    "Atendido por",
    "Atendido en",
  ];

  const filas = cotizaciones.map((c) =>
    [
      c.id,
      c.fecha ?? "",
      c.cliente,
      c.servicio,
      c.cantidad,
      c.unidad,
      Number(c.subtotal).toFixed(2),
      Number(c.igv).toFixed(2),
      Number(c.total).toFixed(2),
      c.estado,
      c.atendido_por ?? "",
      c.atendido_en ?? "",
    ]
      .map(escaparCelda)
      .join(",")
  );

  return "\uFEFF" + [encabezados.join(","), ...filas].join("\r\n");
}
