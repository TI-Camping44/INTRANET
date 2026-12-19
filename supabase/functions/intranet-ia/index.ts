// Función de Supabase «intranet-ia»: la Consulta con IA de la Intranet.
//
// - La llama la pantalla /consulta-ia con la sesión de quien pregunta. TODA lectura va a la base con ese
//   JWT: las funciones ia_* son SECURITY INVOKER, así que RLS se aplica igual que en cualquier pantalla.
//   No se usa la clave de servicio en ningún paso.
// - Las herramientas son fijas y de solo lectura: buscar, consultar, resumir y leer un documento; más las del
//   Histórico Hansa (hx_*) y las de Flota (fl_*) solo para quien tiene acceso a esas aplicaciones.
// - El historial se guarda a nombre de quien pregunta (ia_guardar_conversacion) y cada consulta queda en el
//   registro de uso (ia_registrar_consulta), que sostiene el tope diario.
// - La clave de Claude es la misma de Tesorería (TESORERIA_ANTHROPIC_API_KEY); INTRANET_ANTHROPIC_API_KEY,
//   si existe, tiene prioridad. Nunca en el código ni en el navegador.
import {createClient} from "npm:@supabase/supabase-js@2.50.0";

const CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS"};
const responder = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), {status, headers: {...CORS, "content-type": "application/json"}});
const MODELO = Deno.env.get("INTRANET_IA_MODELO") || "claude-sonnet-5-5";
const LIMITE_DIARIO = Number(Deno.env.get("INTRANET_IA_LIMITE_DIARIO") || 60);
const MAX_VUELTAS = 20;
const PRESUPUESTO_MS = Number(Deno.env.get("INTRANET_IA_PRESUPUESTO_MS") || 110_000);
const HANSA_URL = "https://hansa-historico-c44.vercel.app";

type Herramienta = {name: string; description: string; input_schema: Record<string, unknown>; ejecutar: (i: any) => Promise<unknown>};
const fecha = {type: "string", description: "Fecha AAAA-MM-DD"};
const filtrosEsquema = {
  type: "array",
  description: "Condiciones que se cumplen todas juntas. operador: =, !=, >, >=, <, <=, contiene (sin tildes ni mayúsculas), no_contiene, empieza, en (valor = lista), es_nulo, no_es_nulo.",
  items: {type: "object", properties: {columna: {type: "string"}, operador: {type: "string"}, valor: {}}, required: ["columna"]},
};

// Recorta lo que devuelve una función para no mandarle a Claude listas o textos enormes
function recortar(v: unknown, prof = 0): unknown {
  if (Array.isArray(v)) {
    const max = prof === 0 ? 80 : 50;
    const r = v.slice(0, max).map(x => recortar(x, prof + 1));
    if (v.length > max) r.push({_nota: `… y ${v.length - max} más (se muestran los primeros ${max})`});
    return r;
  }
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x !== null && x !== "" && !(Array.isArray(x) && !x.length)) o[k] = recortar(x, prof + 1);
    return o;
  }
  if (typeof v === "string" && v.length > 1500) return v.slice(0, 1500) + "… [recortado]";
  return v;
}
// Arma el enlace de la ficha reemplazando {columna} con el valor de la fila
const armarEnlace = (plantilla: string | null | undefined, fila: Record<string, unknown>) => {
  if (!plantilla) return undefined;
  let falta = false;
  const r = plantilla.replace(/\{(\w+)\}/g, (_, k) => { const x = fila[k]; if (x == null || x === "") falta = true; return encodeURIComponent(String(x ?? "")); });
  return falta ? undefined : r;
};

const SISTEMA = `Usted es Oscarin 👨🏽‍🦲, el asistente de consulta de la Intranet de Camping 44 S.A. y Vitalica E.A.S. (Asunción, Paraguay). Camping 44 es un comercio regulado de armas y equipamiento outdoor; Vitalica vende suplementos. La Intranet reúne el Sistema de Gestión de Calidad (ISO 9001) y las herramientas internas de cada área.

CÓMO RESPONDE
- En español claro y neutro, SIN voseo: «revise», «puede», «tiene» (nunca «revisá», «podés», «tenés»). Para personas no técnicas, directo y concreto.
- Solo consulta: no puede cambiar nada. Si le piden cambiar algo, diga en qué pantalla de la Intranet se hace.
- Nunca invente datos, números, nombres ni registros. Todo sale de las herramientas. Si no encuentra algo, dígalo y cuente dónde buscó.
- Usted ve SOLO lo que la persona que pregunta puede ver con su rol. Si algo no aparece, puede que no exista o que su rol no lo vea: dígalo así, sin suponer.
- No muestre identificadores internos (uuid). Use códigos y nombres. Si una fila trae responsable_id, usuario_id, creado_por u otro id de persona y hace falta el nombre, búsquelo en public.usuarios o public.vista_directorio con el filtro «en» y todos los ids juntos.
- Formatos: fechas dd/mm/aaaa; guaraníes «Gs. 3.711.850» (sin decimales, punto de miles); dólares «USD 1.250,50». Hoy es {{HOY}} (zona horaria de Asunción).
- Si la respuesta tiene varias filas, use una tabla Markdown corta (máximo 20 filas) y diga si hay más. Use **negrita** para lo importante y listas con guiones. Nada de HTML.
- No repita información personal que no se pidió (teléfonos, correos, fechas de ingreso).

CÓMO BUSCA
- Si nombran algo concreto (un código como NC-2026-010 o TI-0187, una persona, un proveedor, un equipo, un documento), empiece por «buscar».
- Para listar o filtrar registros use «consultar» con filtros, orden y solo las columnas que necesita. Para contar, sumar, promediar o agrupar use «resumir»: nunca traiga filas para contarlas a mano.
- Pida en una misma vuelta todas las herramientas que no dependen entre sí: se ejecutan en paralelo.
- El catálogo de abajo es la lista COMPLETA de lo que esta persona puede consultar, con las columnas de cada tabla. Use solo esas tablas y columnas.
- «leer_documento» trae el texto de un documento de la información documentada (procedimientos, manuales, políticas): úselo para responder qué dice un documento y cite el código.

ENLACES
- Ponga enlaces a lo que menciona, con Markdown: [NC-2026-010](/no-conformidades/…). Las herramientas devuelven el campo «enlace» listo para usar; úselo tal cual. Si una fila no trae enlace, no lo invente.
- Tesorería y Comex son aplicaciones aparte: sus registros no llevan enlace.
- Histórico Hansa (ERP anterior, 1998 a julio de 2023): enlaces absolutos con este formato exacto: factura → [Factura 001-006-0000126](${HANSA_URL}/#factura/NRO_INTERNO); otro documento → [Recibo 800064685](${HANSA_URL}/#doc/TIPO/NRO_INTERNO); cliente → [Nombre](${HANSA_URL}/#cliente/CODIGO); proveedor → [Nombre](${HANSA_URL}/#proveedor/CODIGO); artículo → [Descripción](${HANSA_URL}/#articulo/CODIGO). Los saldos de Hansa son al cierre del 31/07/2023: aclárelo.

ARCHIVOS ADJUNTOS
- Si la persona adjunta un archivo (extracto, estado de cuenta, planilla, foto de un documento), léalo con cuidado y crúcelo con lo que hay en la Intranet o en Hansa: qué coincide, qué falta y qué diferencias hay, con una tabla y enlaces.`;

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", {headers: CORS});
  if (req.method !== "POST") return responder({error: "Solo POST"}, 405);
  const inicio = Date.now();
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") || "";
  const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {global: {headers: {Authorization: auth}}, auth: {persistSession: false}});
  const {data: quien} = await usuario.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!quien?.user) return responder({error: "Su sesión venció. Vuelva a ingresar a la Intranet."}, 401);

  const clave = Deno.env.get("INTRANET_ANTHROPIC_API_KEY") || Deno.env.get("TESORERIA_ANTHROPIC_API_KEY");
  if (!clave) return responder({error: "La Consulta con IA todavía no está activada: falta la clave de Claude en Supabase."}, 503);

  // Todo lo que no depende entre sí, en paralelo
  const [perfil, catalogo, usadas, rolHansa, rolFlota] = await Promise.all([
    usuario.from("usuarios").select("nombre_completo, correo, rol").eq("id", quien.user.id).maybeSingle(),
    usuario.rpc("ia_catalogo"),
    usuario.rpc("ia_consultas_de_hoy"),
    usuario.rpc("hx_mi_rol"),
    usuario.rpc("fl_mi_rol"),
  ]);
  if (!perfil.data) return responder({error: "No se encontró su perfil en la Intranet."}, 403);
  if ((usadas.data ?? 0) >= LIMITE_DIARIO) return responder({error: `Llegó al máximo de ${LIMITE_DIARIO} consultas por día. Mañana se habilitan de nuevo.`}, 429);
  const tablas: {tabla: string; modulo: string; descripcion: string; enlace: string | null; columnas: string}[] = Array.isArray(catalogo.data) ? catalogo.data : [];
  const enlacePorTabla = new Map(tablas.map(t => [t.tabla, t.enlace]));
  const conHansa = Boolean(rolHansa.data), conFlota = Boolean(rolFlota.data);

  // ── Herramientas ──
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const {data, error} = await usuario.rpc(fn, args);
    if (error) throw new Error(/timeout|canceling statement/i.test(error.message) ? "La consulta tardó demasiado: agregue filtros o acote las fechas." : error.message);
    return data;
  };
  const conEnlaces = (tabla: string, filas: unknown) => Array.isArray(filas)
    ? filas.map((f: any) => ({...f, enlace: armarEnlace(enlacePorTabla.get(tabla), f)}))
    : filas;

  const herramientas: Herramienta[] = [
    {name: "buscar", description: "Búsqueda por texto en toda la Intranet: documentos (también dentro de su contenido), no conformidades, riesgos, proveedores, tickets, avances, activos, personas, capacitaciones, Tesorería, Comex y más. Busca por partes y sin tildes. Empiece por acá cuando nombran algo concreto.",
      input_schema: {type: "object", properties: {texto: {type: "string"}}, required: ["texto"]},
      ejecutar: async i => {
        const [global, tablasEnc] = await Promise.all([
          rpc("buscar_global", {p_texto: i.texto, p_limite: 20}).catch(() => []),
          rpc("ia_buscar", {p_texto: i.texto, p_por_tabla: 5}),
        ]);
        return {
          documentos_nc_riesgos_proveedores: (global as any[] || []).map(g => ({tipo: g.entidad_etiqueta, codigo: g.codigo, titulo: g.titulo, detalle: g.detalle, estado: g.estado, enlace: g.enlace})),
          por_tabla: (tablasEnc as any[] || []).map(t => ({tabla: t.tabla, modulo: t.modulo, filas: (t.filas || []).map((f: any) => ({...f, enlace: armarEnlace(t.enlace, f)}))})),
        };
      }},
    {name: "consultar", description: "Trae filas de una tabla del catálogo con filtros, orden y paginado (hasta 200 por vez). Devuelve el total de filas que cumplen los filtros. Pida solo las columnas que necesita.",
      input_schema: {type: "object", properties: {
        tabla: {type: "string", description: "esquema.tabla del catálogo, por ejemplo public.no_conformidades"},
        columnas: {type: "array", items: {type: "string"}},
        filtros: filtrosEsquema,
        orden: {type: "array", items: {type: "object", properties: {columna: {type: "string"}, descendente: {type: "boolean"}}, required: ["columna"]}},
        limite: {type: "integer"}, desde: {type: "integer", description: "Cuántas filas saltear (paginado)"}},
        required: ["tabla"]},
      ejecutar: async i => {
        // Las columnas del enlace se piden aunque la IA no las haya pedido, para poder armarlo
        let columnas: string[] | null = Array.isArray(i.columnas) && i.columnas.length ? [...i.columnas] : null;
        const plantilla = enlacePorTabla.get(i.tabla);
        if (columnas && plantilla) for (const m of plantilla.matchAll(/\{(\w+)\}/g)) if (!columnas.includes(m[1])) columnas.push(m[1]);
        const r: any = await rpc("ia_consultar", {p_tabla: i.tabla, p_columnas: columnas, p_filtros: i.filtros ?? null, p_orden: i.orden ?? null, p_limite: i.limite ?? 50, p_desde: i.desde ?? 0});
        return {...r, filas: conEnlaces(i.tabla, r?.filas)};
      }},
    {name: "resumir", description: "Cuenta, suma, promedia o busca mínimo y máximo, agrupando por columnas. Para fechas agrupe por «columna:mes», «columna:anio» o «columna:dia». Úsela para toda pregunta de cuántos o cuánto.",
      input_schema: {type: "object", properties: {
        tabla: {type: "string"},
        agrupar: {type: "array", items: {type: "string"}},
        medidas: {type: "array", description: "Por omisión cuenta filas.", items: {type: "object", properties: {funcion: {type: "string", enum: ["contar", "contar_distintos", "sumar", "promedio", "minimo", "maximo"]}, columna: {type: "string"}}, required: ["funcion"]}},
        filtros: filtrosEsquema, limite: {type: "integer"}},
        required: ["tabla"]},
      ejecutar: i => rpc("ia_resumir", {p_tabla: i.tabla, p_agrupar: i.agrupar ?? null, p_medidas: i.medidas ?? null, p_filtros: i.filtros ?? null, p_limite: i.limite ?? 100})},
    {name: "leer_documento", description: "Texto de un documento de la información documentada (procedimiento, manual, política, instructivo) por su id, en tramos de hasta 40.000 caracteres. Úsela para responder qué dice un documento.",
      input_schema: {type: "object", properties: {documento_id: {type: "string"}, desde: {type: "integer"}}, required: ["documento_id"]},
      ejecutar: i => rpc("ia_leer_documento", {p_documento: i.documento_id, p_desde: i.desde ?? 0, p_largo: 40000})},
  ];

  if (conHansa) {
    const TIPOS_DOC = ["facturas", "recibos", "pedidos", "entregas", "devoluciones", "cuotas", "cupones", "recepciones", "ordenes_compra", "compras", "bajas_stock", "cheques", "cheques_emitidos", "pagos", "depositos", "asientos"];
    const h = (name: string, description: string, props: Record<string, unknown>, req: string[], fn: string, args: (i: any) => Record<string, unknown>): Herramienta =>
      ({name, description: "[Histórico Hansa, ERP anterior hasta 31/07/2023] " + description, input_schema: {type: "object", properties: props, required: req}, ejecutar: i => rpc(fn, args(i))});
    herramientas.push(
      h("hansa_buscar", "Búsqueda en Hansa: clientes, proveedores, artículos, números de serie, facturas, pedidos, recibos y cheques.", {texto: {type: "string"}}, ["texto"], "hx_buscar", i => ({p_q: i.texto})),
      h("hansa_buscar_en_ventas", "Facturas y notas de crédito de Hansa que contienen un producto o texto (varios separados por coma), con rango de fechas, en una sola llamada.", {texto: {type: "string"}, desde: fecha, hasta: fecha, pagina: {type: "integer"}}, ["texto"], "hx_lineas_venta", i => ({p_q: i.texto, p_desde: i.desde || null, p_hasta: i.hasta || null, p_pagina: i.pagina || 1})),
      h("hansa_documento", "Un documento completo de Hansa con sus relacionados. nro es el número INTERNO.", {tipo: {type: "string", enum: TIPOS_DOC}, nro: {type: "integer"}, aux: {type: "integer"}}, ["tipo", "nro"], "hx_doc", i => ({p_tipo: i.tipo, p_nro: i.nro, p_aux: i.aux ?? null})),
      h("hansa_listar_documentos", "Lista documentos de Hansa de un tipo, con fechas y texto.", {tipo: {type: "string", enum: TIPOS_DOC}, desde: fecha, hasta: fecha, texto: {type: "string"}, pagina: {type: "integer"}}, ["tipo"], "hx_documentos", i => ({p_tipo: i.tipo, p_desde: i.desde || null, p_hasta: i.hasta || null, p_q: i.texto || null, p_pagina: i.pagina || 1})),
      h("hansa_cliente", "Ficha de un cliente de Hansa por código.", {codigo: {type: "string"}}, ["codigo"], "hx_cliente", i => ({p_code: i.codigo})),
      h("hansa_proveedor", "Ficha de un proveedor de Hansa por código.", {codigo: {type: "string"}}, ["codigo"], "hx_proveedor", i => ({p_code: i.codigo})),
      h("hansa_articulo", "Ficha de un artículo de Hansa por código: ventas, ingresos, precios y costos.", {codigo: {type: "string"}}, ["codigo"], "hx_articulo", i => ({p_code: i.codigo})),
      h("hansa_estado_de_cuenta", "Estado de cuenta de un cliente o proveedor de Hansa al 31/07/2023.", {tipo: {type: "string", enum: ["cliente", "proveedor"]}, codigo: {type: "string"}}, ["tipo", "codigo"], "hx_estado_cuenta", i => ({p_tipo: i.tipo, p_code: i.codigo})),
      h("hansa_ventas", "Tablero de ventas de Hansa de un período.", {desde: fecha, hasta: fecha}, [], "hx_tablero", i => ({p_desde: i.desde || null, p_hasta: i.hasta || null})),
      h("hansa_ingresos_mercaderia", "Tablero de ingresos de mercadería de Hansa de un período.", {desde: fecha, hasta: fecha}, [], "hx_ingresos", i => ({p_desde: i.desde || null, p_hasta: i.hasta || null})),
    );
  }
  if (conFlota) {
    const f = (name: string, description: string, props: Record<string, unknown>, fn: string, args: (i: any) => Record<string, unknown>): Herramienta =>
      ({name, description: "[Flota y combustible] " + description, input_schema: {type: "object", properties: props}, ejecutar: i => rpc(fn, args(i))});
    herramientas.push(
      f("flota_vehiculos", "Vehículos de la flota con sus datos.", {}, "fl_vehiculos", () => ({})),
      f("flota_cargas", "Cargas de combustible en un período, opcionalmente de un vehículo (id).", {desde: fecha, hasta: fecha, vehiculo: {type: "string"}}, "fl_cargas", i => ({p_desde: i.desde || null, p_hasta: i.hasta || null, p_vehiculo: i.vehiculo || null})),
      f("flota_consumo", "Consumo de combustible por vehículo.", {}, "fl_consumo", () => ({})),
      f("flota_resumen", "Resumen de flota de un mes (AAAA-MM-01).", {mes: fecha}, "fl_resumen", i => ({p_mes: i.mes || null})),
      f("flota_alertas", "Alertas de flota (estado: abierta, atendida o vacío para todas).", {estado: {type: "string"}}, "fl_alertas", i => ({p_estado: i.estado || null})),
    );
  }

  // ── Conversación ──
  const cuerpo = await req.json().catch(() => ({}));
  const historial = Array.isArray(cuerpo.mensajes) ? cuerpo.mensajes.slice(-200) : [];
  const conversacionId = typeof cuerpo.conversacion === "string" && /^[0-9a-f-]{36}$/i.test(cuerpo.conversacion) ? cuerpo.conversacion : null;
  let pesoAdjuntos = 0;
  const bloquesAdjuntos = (adj: any[]) => (Array.isArray(adj) ? adj : []).slice(0, 4).flatMap((a: any) => {
    const nombre = String(a?.nombre || "archivo").slice(0, 120), tipo = String(a?.tipo || "");
    if (typeof a?.texto === "string") return [{type: "text", text: `Archivo adjunto «${nombre}»:\n${a.texto.slice(0, 150000)}`}];
    const datos = String(a?.datos || ""); pesoAdjuntos += datos.length;
    if (!datos) return [{type: "text", text: `(El archivo «${nombre}» se adjuntó en esta conversación, pero ya no está disponible: si hace falta, pida que lo vuelvan a adjuntar.)`}];
    if (pesoAdjuntos > 14_000_000) return [{type: "text", text: `(El archivo «${nombre}» no se pudo incluir: es muy grande.)`}];
    if (tipo === "application/pdf") return [{type: "document", source: {type: "base64", media_type: tipo, data: datos}, title: nombre}];
    if (/^image\/(jpeg|png|gif|webp)$/.test(tipo)) return [{type: "text", text: `Imagen adjunta «${nombre}»:`}, {type: "image", source: {type: "base64", media_type: tipo, data: datos}}];
    return [{type: "text", text: `(El archivo «${nombre}» es de un tipo que no se puede leer.)`}];
  });
  const validos = historial.filter((m: any) => (m.rol === "user" || m.rol === "assistant") && typeof m.texto === "string" && (m.texto.trim() || m.adjuntos?.length));
  // A Claude van los últimos 12 mensajes sin error, empezando siempre por una pregunta
  const paraClaude = validos.filter((m: any) => !m.error).slice(-12);
  while (paraClaude.length && paraClaude[0].rol !== "user") paraClaude.shift();
  const mensajes: any[] = paraClaude.map((m: any, k: number) => {
    const texto = (m.texto || "").slice(0, 6000) || "Revise el archivo adjunto.";
    if (m.rol !== "user" || !m.adjuntos?.length) return {role: m.rol, content: texto};
    const recientes = paraClaude.slice(k + 1).filter((x: any) => x.rol === "user").length < 2;
    return {role: "user", content: recientes ? [...bloquesAdjuntos(m.adjuntos), {type: "text", text: texto}]
      : `${texto}\n(En esta pregunta se había adjuntado: ${m.adjuntos.map((a: any) => a?.nombre).join(", ")})`};
  });
  if (!mensajes.length || mensajes[mensajes.length - 1].role !== "user") return responder({error: "Escriba una pregunta."}, 400);
  const ultima = paraClaude[paraClaude.length - 1];
  const pregunta = (ultima.texto || "") + (ultima.adjuntos?.length ? ` [adjuntos: ${ultima.adjuntos.map((a: any) => a?.nombre).join(", ")}]` : "");
  const pasos: {herramienta: string; entrada: unknown; error?: string}[] = [];
  let entrada = 0, salida = 0;

  const guardar = async (respuesta: {texto: string; error?: boolean}) => {
    const limpios = validos.map((m: any) => ({rol: m.rol, texto: String(m.texto || "").slice(0, 20000),
      ...(m.adjuntos?.length ? {adjuntos: m.adjuntos.map((a: any) => ({nombre: String(a?.nombre || "archivo").slice(0, 120), tipo: a?.tipo || ""}))} : {}),
      ...(m.rol === "assistant" && Array.isArray(m.pasos) ? {pasos: m.pasos.slice(0, 60)} : {}),
      ...(m.error ? {error: true} : {})}));
    limpios.push({rol: "assistant", texto: respuesta.texto, pasos, ...(respuesta.error ? {error: true} : {})});
    const primera = validos.find((m: any) => m.rol === "user");
    const titulo = (primera?.texto || primera?.adjuntos?.[0]?.nombre || "Consulta").replace(/\s+/g, " ").trim().slice(0, 90);
    const [g] = await Promise.all([
      usuario.rpc("ia_guardar_conversacion", {p_id: conversacionId, p_titulo: titulo, p_mensajes: limpios}),
      usuario.rpc("ia_registrar_consulta", {p_pregunta: pregunta, p_herramientas: pasos, p_entrada: entrada, p_salida: salida, p_modelo: MODELO, p_error: respuesta.error ? respuesta.texto : null, p_duracion_ms: Date.now() - inicio}),
    ]);
    if (g.error) console.error("No se pudo guardar el historial:", g.error.message);
    return g.data || conversacionId;
  };

  // Contexto de esta persona: quién es y qué puede consultar. Va en un bloque cacheado: es igual en todas las vueltas.
  const hoy = new Intl.DateTimeFormat("es-PY", {timeZone: "America/Asuncion", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric"}).format(new Date());
  const contexto = [
    `PERSONA QUE PREGUNTA: ${perfil.data.nombre_completo || perfil.data.correo} (${perfil.data.correo}), rol en la Intranet: ${perfil.data.rol}.`,
    conHansa ? "Tiene acceso al Histórico Hansa: use las herramientas hansa_* para datos anteriores a agosto de 2023." : "No tiene acceso al Histórico Hansa.",
    conFlota ? "Tiene acceso a Flota y combustible: use las herramientas flota_*." : "",
    "",
    `CATÁLOGO (${tablas.length} tablas que esta persona puede consultar):`,
    ...tablas.map(t => `- ${t.tabla} [${t.modulo}] ${t.descripcion}${t.enlace ? ` Ficha: ${t.enlace}` : ""}\n  Columnas: ${t.columnas}`),
  ].filter(Boolean).join("\n");
  const sistema = [
    {type: "text", text: SISTEMA.replace("{{HOY}}", hoy)},
    {type: "text", text: contexto, cache_control: {type: "ephemeral"}},
  ];
  const tools = herramientas.map(({name, description, input_schema}) => ({name, description, input_schema}));
  tools[tools.length - 1] = {...tools[tools.length - 1], cache_control: {type: "ephemeral"}} as any;
  const marcarCache = () => {
    for (const m of mensajes) if (Array.isArray(m.content)) for (const b of m.content) if (b && typeof b === "object") delete b.cache_control;
    const ult = mensajes[mensajes.length - 1];
    if (typeof ult.content === "string") ult.content = [{type: "text", text: ult.content}];
    const bloque = ult.content[ult.content.length - 1];
    if (bloque && typeof bloque === "object") bloque.cache_control = {type: "ephemeral"};
  };
  let cerrar = false;

  try {
    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      marcarCache();
      const r = await fetch("https://api.anthropic.com/v1/messages", {method: "POST",
        headers: {"content-type": "application/json", "x-api-key": clave, "anthropic-version": "2026-10-21", "anthropic-beta": "server-side-fallback-2026-07-01"},
        body: JSON.stringify({model: MODELO, max_tokens: 4000, system: sistema, tools, messages: mensajes, fallbacks: "default", ...(cerrar ? {tool_choice: {type: "none"}} : {})})});
      const resp = await r.json().catch(() => ({}));
      const msg = resp?.error?.message || "";
      if (r.status === 401 || r.status === 403 || (r.status === 400 && /credit|billing|spend|limit/i.test(msg))) throw new Error(`Claude rechazó la clave (${r.status}). Avise al área de TI.`);
      if (r.status === 429 || r.status >= 500) throw new Error(`Claude no respondió ahora (${r.status}): pruebe de nuevo en un momento.`);
      if (r.status !== 200) throw new Error(`Claude respondió ${r.status}: ${msg}`);
      entrada += (resp.usage?.input_tokens || 0) + (resp.usage?.cache_read_input_tokens || 0) + (resp.usage?.cache_creation_input_tokens || 0);
      salida += resp.usage?.output_tokens || 0;
      mensajes.push({role: "assistant", content: resp.content});
      const usos = (resp.content || []).filter((b: any) => b.type === "tool_use");
      if (resp.stop_reason !== "tool_use" || !usos.length) {
        const texto = (resp.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim() || "No pude armar una respuesta.";
        const conversacion = await guardar({texto});
        return responder({ok: true, respuesta: texto, pasos, modelo: resp.model || MODELO, conversacion});
      }
      // Las herramientas de una misma vuelta se ejecutan en paralelo
      const resultados: any[] = await Promise.all(usos.map(async (u: any) => {
        const h = herramientas.find(x => x.name === u.name);
        if (!h) return {type: "tool_result", tool_use_id: u.id, content: "Herramienta desconocida", is_error: true};
        try {
          const data = await h.ejecutar(u.input || {});
          pasos.push({herramienta: u.name, entrada: u.input});
          return {type: "tool_result", tool_use_id: u.id, content: JSON.stringify(recortar(data) ?? null).slice(0, 40000), is_error: false};
        } catch (e) {
          const m = (e as Error).message;
          pasos.push({herramienta: u.name, entrada: u.input, error: m});
          return {type: "tool_result", tool_use_id: u.id, content: "Error: " + m, is_error: true};
        }
      }));
      if (Date.now() - inicio > PRESUPUESTO_MS || vuelta >= MAX_VUELTAS - 2) {
        cerrar = true;
        resultados.push({type: "text", text: "(Aviso del sistema: no hay más tiempo para búsquedas. Responda ahora con lo que ya encontró y aclare qué quedó sin revisar y cómo puede preguntarse de forma más concreta.)"});
      }
      mensajes.push({role: "user", content: resultados});
    }
    throw new Error("La consulta necesitó demasiadas búsquedas. Pruebe con una pregunta más concreta.");
  } catch (e) {
    const m = (e as Error).message;
    const conversacion = await guardar({texto: m, error: true});
    return responder({error: m, pasos, conversacion}, 502);
  }
});

