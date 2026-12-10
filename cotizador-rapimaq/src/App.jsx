import { useState, useEffect, useMemo } from "react";
import { servicios, categorias } from "./data/servicios";
import { supabase, supabaseConfigurado } from "./supabaseClient";
import {
  calcularMontos,
  validarCotizacion,
  formatearCantidad,
  formatearFecha,
  formatearFechaHora,
  construirUrlWhatsApp,
  generarCsvCotizaciones,
} from "./utils/cotizacion";
import "./App.css";

export default function App() {
  const [vista, setVista] = useState("catalogo");
  const [session, setSession] = useState(null);
  const [authListo, setAuthListo] = useState(!supabaseConfigurado);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [errorLogin, setErrorLogin] = useState("");
  const [enviandoLogin, setEnviandoLogin] = useState(false);

  const [categoriaActiva, setCategoriaActiva] = useState("Todos");
  const [servicioId, setServicioId] = useState(servicios[0].id);
  const [cantidad, setCantidad] = useState("");
  const [cliente, setCliente] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [mensajeCotizacion, setMensajeCotizacion] = useState(null);
  const [ultimaCotizacion, setUltimaCotizacion] = useState(null);

  const [cotizaciones, setCotizaciones] = useState([]);
  const [auditoria, setAuditoria] = useState([]);
  const [fuenteAuditoria, setFuenteAuditoria] = useState("tabla");
  const [estadoFiltro, setEstadoFiltro] = useState("Todos");
  const [busqueda, setBusqueda] = useState("");
  const [mensajeHistorial, setMensajeHistorial] = useState(null);
  const [idPendienteEliminar, setIdPendienteEliminar] = useState(null);

  const lista =
    categoriaActiva === "Todos"
      ? servicios
      : servicios.filter((s) => s.categoria === categoriaActiva);

  const serv = servicios.find((s) => s.id === servicioId) || servicios[0];
  const cantNum = Number(cantidad) || 0;
  const { subtotal, igv, total } = calcularMontos(serv, cantidad);
  const bajoMinimo = cantNum > 0 && cantNum < serv.minimo;
  const sobreMaximo = serv.maximo && cantNum > serv.maximo;

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthListo(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function cargarCotizaciones() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("cotizaciones")
      .select("*")
      .order("fecha", { ascending: false });

    if (error) {
      setMensajeHistorial({
        tipo: "error",
        texto: `Error al cargar cotizaciones (RLS/BD): ${error.message}`,
      });
      return;
    }
    setCotizaciones(data || []);
  }

  async function cargarAuditoria(cotizacionesActuales = []) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("auditoria_cotizaciones")
      .select("*")
      .order("fecha_evento", { ascending: false })
      .limit(50);

    if (!error && Array.isArray(data)) {
      setFuenteAuditoria("tabla");
      setAuditoria(data);
      return;
    }

    // Respaldo de lectura en caso de que la tabla de auditoría aún no esté migrada
    setFuenteAuditoria("derivada");
    const eventos = cotizacionesActuales.flatMap((c) => {
      const listaEv = [
        {
          id: `reg-${c.id}`,
          cotizacion_id: c.id,
          accion: "INSERT",
          usuario_email: "cliente_publico",
          estado_anterior: null,
          estado_nuevo: "Pendiente",
          detalle: `Cotización registrada: ${c.cliente} (${c.servicio})`,
          fecha_evento: c.fecha,
        },
      ];
      if (c.atendido_por) {
        listaEv.push({
          id: `att-${c.id}`,
          cotizacion_id: c.id,
          accion: "UPDATE",
          usuario_email: c.atendido_por,
          estado_anterior: "Pendiente",
          estado_nuevo: c.estado,
          detalle: `Cambio de estado a ${c.estado}`,
          fecha_evento: c.atendido_en || c.fecha,
        });
      }
      return listaEv;
    });
    setAuditoria(eventos);
  }

  useEffect(() => {
    if (session) {
      cargarCotizaciones();
    } else {
      setCotizaciones([]);
      setAuditoria([]);
      if (vista === "auditoria") setVista("catalogo");
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      cargarAuditoria(cotizaciones);
    }
  }, [session, cotizaciones]);

  async function iniciarSesion(e) {
    e.preventDefault();
    if (!supabase) {
      setErrorLogin("Supabase no está configurado en las variables de entorno (.env).");
      return;
    }
    setEnviandoLogin(true);
    setErrorLogin("");
    const { error } = await supabase.auth.signInWithPassword({
      email: login.email.trim(),
      password: login.password,
    });
    setEnviandoLogin(false);
    if (error) {
      setErrorLogin("Correo o contraseña incorrectos. Acceso denegado por Supabase Auth.");
      return;
    }
    setLogin({ email: "", password: "" });
  }

  async function cerrarSesion() {
    if (supabase) await supabase.auth.signOut();
    setVista("catalogo");
  }

  async function registrarCotizacion(e) {
    e.preventDefault();
    setMensajeCotizacion(null);
    setUltimaCotizacion(null);

    const resultado = validarCotizacion({
      cliente,
      servicio: serv,
      cantidad,
    });

    if (!resultado.valido) {
      setMensajeCotizacion({ tipo: "error", texto: resultado.errores[0] });
      return;
    }

    if (!supabase) {
      setMensajeCotizacion({
        tipo: "error",
        texto: "Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env para registrar cotizaciones.",
      });
      return;
    }

    setGuardando(true);
    const montosSeguros = calcularMontos(serv, resultado.datosLimpios.cantidad);

    // 1. Intento preferente: RPC parametrizada en PostgreSQL (calcula y valida en servidor)
    let errorFinal = null;
    const { error: rpcError } = await supabase.rpc("registrar_cotizacion_segura", {
      p_cliente: resultado.datosLimpios.cliente,
      p_servicio_id: serv.id,
      p_cantidad: resultado.datosLimpios.cantidad,
    });

    if (rpcError) {
      // 2. Respaldo parametrizado vía PostgREST si la función RPC aún no fue desplegada
      const { error: insertError } = await supabase.from("cotizaciones").insert({
        cliente: resultado.datosLimpios.cliente,
        servicio: serv.nombre,
        cantidad: resultado.datosLimpios.cantidad,
        unidad: serv.unidad,
        subtotal: montosSeguros.subtotal,
        igv: montosSeguros.igv,
        total: montosSeguros.total,
        estado: "Pendiente",
      });
      errorFinal = insertError;
    }

    setGuardando(false);

    if (errorFinal) {
      setMensajeCotizacion({
        tipo: "error",
        texto: `No se pudo guardar la cotización: ${errorFinal.message}`,
      });
      return;
    }

    const resumenEnviado = {
      cliente: resultado.datosLimpios.cliente,
      servicio: serv.nombre,
      cantidad: resultado.datosLimpios.cantidad,
      unidad: serv.unidad,
      ...montosSeguros,
    };

    setUltimaCotizacion(resumenEnviado);
    setCliente("");
    setCantidad("");
    setMensajeCotizacion({
      tipo: "exito",
      texto: "Cotización registrada de forma segura. RAPIMAQ se comunicará contigo.",
    });

    if (session) {
      await cargarCotizaciones();
    }
  }

  async function cambiarEstado(cot) {
    if (!supabase || !session) return;
    setMensajeHistorial(null);
    const cambios =
      cot.estado === "Pendiente"
        ? {
            estado: "Atendido",
            atendido_por: session.user.email,
            atendido_en: new Date().toISOString(),
          }
        : {
            estado: "Pendiente",
            atendido_por: null,
            atendido_en: null,
          };

    const { data, error } = await supabase
      .from("cotizaciones")
      .update(cambios)
      .eq("id", cot.id)
      .select();

    if (error) {
      setMensajeHistorial({
        tipo: "error",
        texto: `No se pudo cambiar el estado: ${error.message}`,
      });
      return;
    }

    if (!data || data.length === 0) {
      setMensajeHistorial({
        tipo: "error",
        texto: "No se actualizó ninguna fila. Verifica las políticas RLS en Supabase.",
      });
      return;
    }

    setCotizaciones((prev) =>
      prev.map((item) => (item.id === cot.id ? { ...item, ...cambios } : item))
    );
    setMensajeHistorial({
      tipo: "exito",
      texto: `Cotización #${cot.id} actualizada a "${cambios.estado}" por ${session.user.email}.`,
    });
  }

  async function confirmarEliminacion(id) {
    if (!supabase || !session) return;
    setMensajeHistorial(null);
    const { error } = await supabase.from("cotizaciones").delete().eq("id", id);
    setIdPendienteEliminar(null);

    if (error) {
      setMensajeHistorial({
        tipo: "error",
        texto: `No se pudo eliminar: ${error.message}`,
      });
      return;
    }

    setCotizaciones((prev) => prev.filter((item) => item.id !== id));
    setMensajeHistorial({
      tipo: "exito",
      texto: `Cotización #${id} eliminada y evento registrado en auditoría.`,
    });
  }

  function abrirWhatsApp(cot) {
    window.open(construirUrlWhatsApp(cot), "_blank", "noopener,noreferrer");
  }

  function exportarRespaldoCsv() {
    const csv = generarCsvCotizaciones(cotizaciones);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `rapimaq-respaldo-cotizaciones-${new Date().toISOString().slice(0, 10)}.csv`;
    enlace.click();
    URL.revokeObjectURL(url);
    setMensajeHistorial({
      tipo: "exito",
      texto: `Respaldo CSV exportado con ${cotizaciones.length} registro(s).`,
    });
  }

  const cotizacionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return cotizaciones.filter((c) => {
      const okEstado = estadoFiltro === "Todos" || c.estado === estadoFiltro;
      const okTexto =
        !q ||
        (c.cliente || "").toLowerCase().includes(q) ||
        (c.servicio || "").toLowerCase().includes(q);
      return okEstado && okTexto;
    });
  }, [cotizaciones, estadoFiltro, busqueda]);

  const kpis = useMemo(() => {
    const totalReg = cotizaciones.length;
    const pendientes = cotizaciones.filter((c) => c.estado === "Pendiente").length;
    const atendidas = cotizaciones.filter((c) => c.estado === "Atendido").length;
    const montoTotal = cotizaciones.reduce((acc, c) => acc + Number(c.total || 0), 0);
    return { totalReg, pendientes, atendidas, montoTotal };
  }, [cotizaciones]);

  const botonTab = (idVista, etiqueta) => (
    <button
      type="button"
      data-testid={`tab-${idVista}`}
      className={`btn ${vista === idVista ? "btn-primary" : "btn-outline-secondary"}`}
      onClick={() => setVista(idVista)}
    >
      {etiqueta}
    </button>
  );

  return (
    <div className="app">
      <nav className="navbar navbar-expand-lg sitio-navbar">
        <div className="container-fluid wrap">
          <a className="navbar-brand brand d-flex align-items-center" href="../index.html">
            <img src="../img/logo.jpg" alt="RAPIMAQ E.I.R.L." className="logo-rapimaq" />
            <span>Inicio</span>
          </a>
          <button
            className="navbar-toggler"
            type="button"
            data-bs-toggle="collapse"
            data-bs-target="#menuSitio"
            aria-label="Abrir menú de navegación"
          >
            <span className="navbar-toggler-icon" />
          </button>
          <div className="collapse navbar-collapse" id="menuSitio">
            <ul className="navbar-nav ms-auto align-items-lg-center gap-lg-3">
              <li className="nav-item">
                <a className="nav-link" href="../servicios.html">
                  Servicios
                </a>
              </li>
              <li className="nav-item">
                <a className="nav-link" href="../como-trabajamos.html">
                  Cómo trabajamos
                </a>
              </li>
              <li className="nav-item">
                <a className="nav-link" href="../cobertura.html">
                  Cobertura
                </a>
              </li>
              <li className="nav-item">
                <a className="nav-link active" href="./">
                  Cotizador
                </a>
              </li>
              <li className="nav-item">
                <a className="nav-link" href="../contacto.html">
                  Contacto
                </a>
              </li>
              <li className="nav-item mt-2 mt-lg-0">
                <a
                  className="btn btn-primary"
                  href="https://wa.me/51966934715?text=Hola%20RAPIMAQ%2C%20quiero%20cotizar%20un%20trabajo"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
              </li>
            </ul>
          </div>
        </div>
      </nav>

      <header className="app-tabs">
        <div className="wrap d-flex justify-content-end align-items-center flex-wrap gap-2 py-2">
          {session && (
            <span className="sesion-info" data-testid="sesion-usuario">
              Personal: {session.user.email}
            </span>
          )}
          {botonTab("catalogo", "Catálogo")}
          {botonTab("cotizador", "Cotizador")}
          {botonTab("historial", `Historial${session ? ` (${cotizaciones.length})` : ""}`)}
          {session && botonTab("auditoria", `Auditoría TI (${auditoria.length})`)}
          {session && (
            <button
              type="button"
              data-testid="btn-salir"
              className="btn btn-outline-secondary"
              onClick={cerrarSesion}
            >
              Salir
            </button>
          )}
        </div>
      </header>

      <main className="app-main">
        {vista === "catalogo" && (
          <section>
            <h2>Catálogo de servicios</h2>
            <div className="filtros">
              {categorias.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  className={categoriaActiva === cat ? "filtro activo" : "filtro"}
                  onClick={() => setCategoriaActiva(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="row g-4">
              {lista.map((s) => (
                <div className="col-12 col-md-6 col-lg-3" key={s.id}>
                  <div className="card h-100 tarjeta-bs">
                    <div
                      className="tarjeta-img"
                      style={{ backgroundImage: `url(${s.imagen})` }}
                    />
                    <div className="card-body d-flex flex-column">
                      <span className="tarjeta-categoria">{s.categoria}</span>
                      <h3 className="h5">{s.nombre}</h3>
                      <p>{s.descripcion}</p>
                      <div className="tarjeta-precio">
                        S/ {s.precioUnitario.toFixed(2)} / {s.unidad}
                      </div>
                      <div className="tarjeta-min">
                        Mínimo: {s.minimo} {s.unidad}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary mt-auto"
                        onClick={() => {
                          setServicioId(s.id);
                          setMensajeCotizacion(null);
                          setUltimaCotizacion(null);
                          setVista("cotizador");
                        }}
                      >
                        Cotizar este servicio
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {vista === "cotizador" && (
          <section>
            <h2>Cotizador automático</h2>
            <form className="form-cotizador" onSubmit={registrarCotizacion} noValidate>
              <div className="aviso-seguridad">
                <strong>Seguridad activa (Módulo III):</strong> Validación de entrada,
                cálculo exacto de IGV (18%), envío parametrizado y políticas RLS en Supabase.
              </div>

              <label>
                Nombre del cliente
                <input
                  type="text"
                  name="cliente"
                  maxLength={100}
                  value={cliente}
                  onChange={(e) => {
                    setCliente(e.target.value);
                    if (mensajeCotizacion) setMensajeCotizacion(null);
                  }}
                  placeholder="Ej. Juan Pérez"
                />
              </label>

              <label>
                Servicio
                <select
                  name="servicio"
                  value={servicioId}
                  onChange={(e) => {
                    setServicioId(e.target.value);
                    if (mensajeCotizacion) setMensajeCotizacion(null);
                  }}
                >
                  {servicios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre} (S/ {s.precioUnitario}/{s.unidad})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Cantidad ({serv.unidad})
                <input
                  type="number"
                  name="cantidad"
                  min="0"
                  step="any"
                  value={cantidad}
                  onChange={(e) => {
                    setCantidad(e.target.value);
                    if (mensajeCotizacion) setMensajeCotizacion(null);
                  }}
                  placeholder={`Ej. ${serv.minimo}`}
                />
              </label>

              {bajoMinimo && (
                <div className="aviso" role="alert" data-testid="aviso-minimo">
                  El mínimo para este servicio es {serv.minimo} {serv.unidad}.
                </div>
              )}

              {sobreMaximo && (
                <div className="aviso aviso-error" role="alert">
                  La cantidad máxima permitida en línea es {serv.maximo} {serv.unidad}.
                </div>
              )}

              <div className="resumen" data-testid="resumen-montos">
                <div className="resumen-fila">
                  <span>Subtotal</span>
                  <span data-testid="monto-subtotal">S/ {subtotal.toFixed(2)}</span>
                </div>
                <div className="resumen-fila">
                  <span>IGV (18%)</span>
                  <span data-testid="monto-igv">S/ {igv.toFixed(2)}</span>
                </div>
                <div className="resumen-fila resumen-total">
                  <span>Total</span>
                  <span data-testid="monto-total">S/ {total.toFixed(2)}</span>
                </div>
              </div>

              {mensajeCotizacion && (
                <div
                  role="status"
                  data-testid="mensaje-cotizacion"
                  className={`aviso ${
                    mensajeCotizacion.tipo === "error" ? "aviso-error" : "aviso-exito"
                  }`}
                >
                  {mensajeCotizacion.texto}
                </div>
              )}

              <button type="submit" className="btn-primario" disabled={guardando}>
                {guardando ? "Registrando..." : "Registrar cotización"}
              </button>

              {ultimaCotizacion && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => abrirWhatsApp(ultimaCotizacion)}
                >
                  Enviar resumen por WhatsApp
                </button>
              )}
            </form>
          </section>
        )}

        {vista === "historial" && (
          <section>
            <h2>Historial de cotizaciones</h2>

            {!authListo ? (
              <p className="vacio">Verificando sesión...</p>
            ) : !session ? (
              <form className="form-cotizador form-login" onSubmit={iniciarSesion}>
                <h3>Acceso del personal autorizado</h3>
                <div className="aviso-seguridad">
                  Este módulo está protegido mediante <strong>Supabase Authentication</strong>{" "}
                  y políticas <strong>Row Level Security (RLS)</strong>. Los usuarios anónimos
                  no tienen permisos de lectura ni modificación.
                </div>

                <label>
                  Correo institucional
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="username"
                    value={login.email}
                    onChange={(e) => setLogin({ ...login, email: e.target.value })}
                    placeholder="personal@rapimaq.pe"
                  />
                </label>

                <label>
                  Contraseña
                  <input
                    type="password"
                    name="password"
                    required
                    autoComplete="current-password"
                    value={login.password}
                    onChange={(e) => setLogin({ ...login, password: e.target.value })}
                  />
                </label>

                {errorLogin && (
                  <div className="aviso aviso-error" role="alert" data-testid="error-login">
                    {errorLogin}
                  </div>
                )}

                <button type="submit" className="btn-primario" disabled={enviandoLogin}>
                  {enviandoLogin ? "Validando..." : "Iniciar sesión"}
                </button>
              </form>
            ) : (
              <>
                <div className="kpi-grid" data-testid="kpis-historial">
                  <div className="kpi-card">
                    <div className="kpi-label">Total cotizaciones</div>
                    <div className="kpi-valor">{kpis.totalReg}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Pendientes</div>
                    <div className="kpi-valor">{kpis.pendientes}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Atendidas</div>
                    <div className="kpi-valor">{kpis.atendidas}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Monto acumulado</div>
                    <div className="kpi-valor">S/ {kpis.montoTotal.toFixed(2)}</div>
                  </div>
                </div>

                <div className="barra-herramientas">
                  <div className="d-flex flex-wrap gap-2 align-items-center">
                    <input
                      type="search"
                      className="barra-busqueda"
                      placeholder="Buscar por cliente o servicio..."
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                    />
                    {["Todos", "Pendiente", "Atendido"].map((est) => (
                      <button
                        type="button"
                        key={est}
                        className={`btn btn-sm ${
                          estadoFiltro === est ? "btn-primary" : "btn-outline-secondary"
                        }`}
                        onClick={() => setEstadoFiltro(est)}
                      >
                        {est}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    data-testid="btn-exportar-csv"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={exportarRespaldoCsv}
                    disabled={cotizaciones.length === 0}
                  >
                    Exportar respaldo CSV
                  </button>
                </div>

                {mensajeHistorial && (
                  <div
                    role="status"
                    data-testid="mensaje-historial"
                    className={`aviso mb-3 ${
                      mensajeHistorial.tipo === "error" ? "aviso-error" : "aviso-exito"
                    }`}
                  >
                    {mensajeHistorial.texto}
                  </div>
                )}

                {cotizacionesFiltradas.length === 0 ? (
                  <p className="vacio">No hay cotizaciones que coincidan con el filtro.</p>
                ) : (
                  <div className="tabla-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Cliente</th>
                          <th>Servicio</th>
                          <th>Cantidad</th>
                          <th>Total</th>
                          <th>Estado</th>
                          <th>Atendido por</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cotizacionesFiltradas.map((c) => (
                          <tr key={c.id} data-testid={`fila-cotizacion-${c.id}`}>
                            <td className="nowrap">{formatearFecha(c.fecha)}</td>
                            <td>{c.cliente}</td>
                            <td>{c.servicio}</td>
                            <td className="nowrap">
                              {formatearCantidad(c.cantidad, c.unidad)}
                            </td>
                            <td className="nowrap">S/ {Number(c.total).toFixed(2)}</td>
                            <td>
                              <button
                                type="button"
                                data-testid={`btn-estado-${c.id}`}
                                className={`estado estado-${(c.estado || "Pendiente").toLowerCase()}`}
                                onClick={() => cambiarEstado(c)}
                              >
                                {c.estado}
                              </button>
                            </td>
                            <td className="atendido-por">
                              {c.atendido_por ? (
                                <>
                                  {c.atendido_por}
                                  <small>{formatearFecha(c.atendido_en)}</small>
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>
                              <div className="acciones">
                                <button type="button" onClick={() => abrirWhatsApp(c)}>
                                  WhatsApp
                                </button>
                                {idPendienteEliminar === c.id ? (
                                  <>
                                    <button
                                      type="button"
                                      data-testid={`confirmar-eliminar-${c.id}`}
                                      onClick={() => confirmarEliminacion(c.id)}
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setIdPendienteEliminar(null)}
                                    >
                                      Cancelar
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    data-testid={`btn-eliminar-${c.id}`}
                                    onClick={() => setIdPendienteEliminar(c.id)}
                                  >
                                    Eliminar
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {vista === "auditoria" && session && (
          <section data-testid="vista-auditoria">
            <h2>Soporte de Auditoría TI y Trazabilidad</h2>

            <div className="panel-controles">
              <div className="control-item">
                <strong>Control de Acceso (RLS + Auth)</strong>
                Solo personal autenticado consulta o modifica el historial.
              </div>
              <div className="control-item">
                <strong>Consultas Parametrizadas (RPC)</strong>
                Cálculo de precios y validaciones reforzadas en PostgreSQL.
              </div>
              <div className="control-item">
                <strong>Integridad Monetaria</strong>
                Redondeo exacto a 2 decimales sin errores de punto flotante.
              </div>
              <div className="control-item">
                <strong>Continuidad y Respaldos</strong>
                Exportación CSV protegida contra CSV Injection + backup SQL.
              </div>
            </div>

            <div className="aviso-seguridad mb-3">
              Fuente de registros:{" "}
              <strong>
                {fuenteAuditoria === "tabla"
                  ? "Tabla inmutable auditoria_cotizaciones (Trigger PostgreSQL)"
                  : "Trazabilidad derivada de tabla cotizaciones"}
              </strong>
            </div>

            {auditoria.length === 0 ? (
              <p className="vacio">Aún no existen eventos de auditoría registrados.</p>
            ) : (
              <div className="tabla-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha y Hora</th>
                      <th>Acción</th>
                      <th>Cotización</th>
                      <th>Usuario responsable</th>
                      <th>Cambio de estado</th>
                      <th>Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditoria.map((ev) => (
                      <tr key={ev.id}>
                        <td className="nowrap">{formatearFechaHora(ev.fecha_evento)}</td>
                        <td>
                          <span
                            className={`badge-accion badge-${(ev.accion || "insert").toLowerCase()}`}
                          >
                            {ev.accion}
                          </span>
                        </td>
                        <td className="nowrap">#{ev.cotizacion_id ?? "—"}</td>
                        <td>{ev.usuario_email || "sistema"}</td>
                        <td className="nowrap">
                          {ev.estado_anterior ? `${ev.estado_anterior} → ` : ""}
                          {ev.estado_nuevo || "—"}
                        </td>
                        <td>{ev.detalle || "Operación registrada"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="app-footer">
        <div className="wrap app-footer-inner">
          <span>RAPIMAQ E.I.R.L. — RUC 20608823698 · Módulo III (v3.0)</span>
          <span>Chimbote y Nuevo Chimbote, Áncash, Perú</span>
        </div>
      </footer>
    </div>
  );
}
