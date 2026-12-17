/**
 * Consulta con IA: tipos y reglas que comparten la pantalla y las
 * acciones de servidor.
 *
 * La IA corre en la función de Supabase `intranet-ia` y lee la base con
 * la sesión de quien pregunta, así que RLS se aplica igual que en
 * cualquier pantalla: ve solo lo que esa persona puede ver. El detalle
 * está en `20261217000100_consulta_con_ia.sql`.
 */

/** Nombre de la función de Supabase que responde. */
export const FUNCION_CONSULTA_IA = "intranet-ia";

/** Tope de consultas por persona y por día. Lo controla la función; acá solo se informa. */
export const CONSULTAS_IA_POR_DIA = 60;

/** Hasta cuántos archivos se adjuntan por pregunta y cuánto pesa cada uno. */
export const MAXIMO_ADJUNTOS_IA = 4;
export const PESO_MAXIMO_ADJUNTO_IA = 10 * 1024 * 1024;

/** Dominios externos a los que la respuesta puede enlazar. Todo lo demás se muestra como texto. */
export const DOMINIOS_ENLACE_IA = ["hansa-historico-c44.vercel.app"];

export interface AdjuntoIA {
  nombre: string;
  tipo: string;
  /** Base64 sin encabezado, para PDF e imágenes. No se guarda en el historial. */
  datos?: string;
  /** Texto plano, para planillas y archivos de texto. No se guarda en el historial. */
  texto?: string;
}

export interface PasoIA {
  herramienta: string;
  entrada?: Record<string, unknown>;
  error?: string;
}

export interface MensajeIA {
  rol: "user" | "assistant";
  texto: string;
  adjuntos?: AdjuntoIA[];
  pasos?: PasoIA[];
  error?: boolean;
  /** Solo en pantalla: la respuesta todavía no llegó. */
  cargando?: boolean;
}

export interface ConversacionResumida {
  id: string;
  titulo: string;
  preguntas: number;
  actualizado_en: string;
}

export interface ConversacionCompleta extends ConversacionResumida {
  mensajes: MensajeIA[];
}

export type ResultadoLecturaConversacion =
  | { exito: true; conversacion: ConversacionCompleta }
  | { exito: false; error: string };

/** Cómo se cuenta cada búsqueda en «Cómo lo buscó». */
export const NOMBRE_PASO_IA: Record<string, string> = {
  buscar: "Buscó",
  consultar: "Consultó",
  resumir: "Calculó",
  leer_documento: "Leyó el documento",
  hansa_buscar: "Buscó en Hansa",
  hansa_buscar_en_ventas: "Buscó en las ventas de Hansa",
  hansa_documento: "Abrió en Hansa",
  hansa_listar_documentos: "Listó en Hansa",
  hansa_cliente: "Abrió el cliente en Hansa",
  hansa_proveedor: "Abrió el proveedor en Hansa",
  hansa_articulo: "Abrió el artículo en Hansa",
  hansa_estado_de_cuenta: "Armó el estado de cuenta en Hansa",
  hansa_ventas: "Revisó las ventas de Hansa",
  hansa_ingresos_mercaderia: "Revisó los ingresos de Hansa",
  flota_vehiculos: "Revisó los vehículos",
  flota_cargas: "Revisó las cargas de combustible",
  flota_consumo: "Revisó el consumo",
  flota_resumen: "Revisó el resumen de flota",
  flota_alertas: "Revisó las alertas de flota",
};

/** Describe un paso en una línea, sin mostrar estructuras internas. */
export function describirPasoIA(paso: PasoIA): string {
  const verbo = NOMBRE_PASO_IA[paso.herramienta] ?? paso.herramienta;
  const e = paso.entrada ?? {};
  const partes: string[] = [];
  if (typeof e.texto === "string") partes.push(`«${e.texto}»`);
  if (typeof e.tabla === "string") partes.push(String(e.tabla).replace(/^(public|tesoreria|comex)\./, ""));
  if (typeof e.codigo === "string") partes.push(e.codigo);
  if (typeof e.tipo === "string" && typeof e.nro !== "undefined") partes.push(`${e.tipo} ${String(e.nro)}`);
  if (Array.isArray(e.filtros) && e.filtros.length) partes.push(`${e.filtros.length} filtro${e.filtros.length > 1 ? "s" : ""}`);
  return partes.length ? `${verbo}: ${partes.join(" · ")}` : verbo;
}

/** Grupo de fecha del historial: Hoy, Ayer, Últimos 7 días, Últimos 30 días, Anteriores. */
export function grupoDeFechaIA(valor: string, ahora = new Date()): string {
  const d = new Date(valor);
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dias = Math.round((hoy.getTime() - dia.getTime()) / 864e5);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias < 7) return "Últimos 7 días";
  if (dias < 30) return "Últimos 30 días";
  return "Anteriores";
}

/** Título de la conversación: la primera pregunta, en una línea. */
export function tituloDeConversacion(mensajes: MensajeIA[]): string {
  const primera = mensajes.find((m) => m.rol === "user");
  return (primera?.texto || primera?.adjuntos?.[0]?.nombre || "Consulta").replace(/\s+/g, " ").trim().slice(0, 90);
}

/** Ejemplos para la pantalla vacía. Cubren módulos distintos a propósito. */
export const EJEMPLOS_IA = [
  "¿Qué no conformidades están vencidas y quién es el responsable de cada una?",
  "¿Cómo va el ticket TI-0187 y qué se hizo hasta ahora?",
  "¿Qué licencias de software vencen en los próximos 60 días?",
  "¿Cuánto se gastó en TI este año, por proveedor?",
  "¿Quién es el responsable de Logística y a quién reporta?",
  "¿Qué dice el procedimiento de compras sobre las aprobaciones?",
];
