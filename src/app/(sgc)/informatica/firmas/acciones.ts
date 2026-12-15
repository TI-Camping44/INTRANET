"use server";

import { revalidatePath } from "next/cache";

import { quitarAdjunto, subirAdjuntos } from "@/lib/adjuntos-servidor";
import { enviarCorreo, urlAbsoluta } from "@/lib/correo";
import {
  ETIQUETAS_TIPO_REGISTRO,
  LARGO_MAXIMO_OBSERVACIONES,
  LARGO_MAXIMO_OBSERVACION_ITEM,
  PREFIJO_ARCHIVO_EVIDENCIA,
  codigoRegistro,
  descripcionDeEvidencia,
  MAXIMO_ITEMS_REGISTRO,
  RESPUESTAS_PREDEFINIDAS,
  armarEncabezadoDesdeTexto,
  armarItemsDesdeTexto,
  esConclusion,
  esTipoRegistro,
} from "@/lib/firmas";
import { generarPdfDeRegistros } from "@/lib/firmas-pdf";
import { CAMPOS_REGISTRO_FIRMA, aRegistroFirma, leerRegistrosConFirmantes } from "@/lib/firmas-servidor";
import { obtenerPermisos, requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import type { ResultadoAccion } from "@/lib/tipos";

const RUTA = "/informatica/firmas";
/** El tope de espera del correo dentro de una petición, como en `lib/notificaciones.ts`. */
const ESPERA_MAXIMA_CORREO = 6000;

/**
 * Quién escribe lo decide RLS (`registros_firma_gestion`, que mira
 * `puede_editar('informatica')`). Se pregunta antes para devolver un
 * mensaje que se entienda en vez del error crudo de la base.
 */
async function exigirEdicion(): Promise<string | null> {
  const permisos = await obtenerPermisos();
  return permisos.informatica.editar ? null : "Su rol no permite modificar los registros de Informática.";
}

/**
 * Guarda lo que se completó: el resultado y la observación de cada ítem,
 * la conclusión y las observaciones generales.
 *
 * DE LOS ÍTEMS SOLO SE TOMA LA RESPUESTA. El texto y las opciones salen
 * de lo guardado en la base, no de lo que manda el navegador: así nadie
 * puede cambiar qué se controló desde la consola del navegador. Una
 * respuesta que no está entre las opciones del ítem se rechaza.
 */
export async function guardarRegistro(registroId: string, datos: FormData): Promise<ResultadoAccion> {
  await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const supabase = await crearClienteServidor();
  const { data: fila } = await supabase.from("registros_firma").select(CAMPOS_REGISTRO_FIRMA).eq("id", registroId).maybeSingle();
  if (!fila) return { exito: false, error: "El registro no existe o no tiene acceso." };
  const registro = aRegistroFirma(fila as unknown as Record<string, unknown>);
  if (registro.estado !== "borrador") {
    return { exito: false, error: "El registro ya se mandó a firmar. Retírelo de la firma para corregirlo." };
  }

  let respuestas: Record<string, { valor?: unknown; observacion?: unknown }> = {};
  try {
    respuestas = JSON.parse(String(datos.get("respuestas") ?? "{}"));
  } catch {
    return { exito: false, error: "No se pudieron leer las respuestas. Recargue la página e intente de nuevo." };
  }

  const items = [];
  for (const item of registro.items) {
    const respuesta = respuestas[item.id] ?? {};
    const valor = typeof respuesta.valor === "string" && respuesta.valor ? respuesta.valor : null;
    const observacion =
      typeof respuesta.observacion === "string" ? respuesta.observacion.trim().slice(0, LARGO_MAXIMO_OBSERVACION_ITEM) : "";
    if (valor !== null && item.opciones.length > 0 && !item.opciones.includes(valor)) {
      return { exito: false, error: `«${item.texto.slice(0, 60)}»: la respuesta no está entre las opciones.` };
    }
    items.push({ ...item, valor: item.opciones.length > 0 ? valor : null, observacion: observacion || null });
  }

  const conclusionCruda = String(datos.get("conclusion") ?? "");
  const conclusion = esConclusion(conclusionCruda) ? conclusionCruda : null;
  const observaciones = String(datos.get("observaciones") ?? "").trim().slice(0, LARGO_MAXIMO_OBSERVACIONES) || null;

  const { error } = await supabase
    .from("registros_firma")
    .update({ items, conclusion, observaciones })
    .eq("id", registroId);
  if (error) return { exito: false, error: "No se pudo guardar el registro. Intente de nuevo." };

  revalidatePath(`${RUTA}/${registroId}`);
  revalidatePath(RUTA);
  return { exito: true, mensaje: "Registro guardado." };
}

/**
 * Corrige quién firma: el nombre, el correo y el rol de cada firmante.
 * Solo mientras el registro es borrador.
 */
export async function guardarFirmantes(registroId: string, datos: FormData): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const supabase = await crearClienteServidor();
  const { data: registro } = await supabase.from("registros_firma").select("id, estado").eq("id", registroId).maybeSingle();
  if (!registro) return { exito: false, error: "El registro no existe o no tiene acceso." };
  if ((registro as { estado: string }).estado !== "borrador") {
    return { exito: false, error: "Los firmantes se corrigen antes de mandar a firmar." };
  }

  let lista: { rol_firma?: unknown; nombre?: unknown; correo?: unknown }[] = [];
  try {
    lista = JSON.parse(String(datos.get("firmantes") ?? "[]"));
  } catch {
    return { exito: false, error: "No se pudo leer la lista de firmantes." };
  }

  const firmantes = lista.map((firmante, indice) => ({
    empresa_id: usuario.empresa_id,
    registro_id: registroId,
    orden: indice + 1,
    rol_firma: String(firmante.rol_firma ?? "").trim(),
    nombre: String(firmante.nombre ?? "").trim(),
    correo: String(firmante.correo ?? "").trim().toLowerCase(),
  }));

  if (firmantes.length === 0) return { exito: false, error: "El registro necesita al menos un firmante." };
  for (const firmante of firmantes) {
    if (firmante.rol_firma.length < 3 || firmante.nombre.length < 3) {
      return { exito: false, error: "Cada firmante necesita su rol y su nombre." };
    }
    if (!/^[^@\s]+@(camping44|vitalica)\.com\.py$/.test(firmante.correo)) {
      return {
        exito: false,
        error: `«${firmante.correo || "(vacío)"}»: el firmante tiene que tener una cuenta de la empresa (@camping44.com.py o @vitalica.com.py).`,
      };
    }
  }
  if (new Set(firmantes.map((firmante) => firmante.correo)).size !== firmantes.length) {
    return { exito: false, error: "Hay un correo repetido entre los firmantes." };
  }

  const { error: errorBorrado } = await supabase.from("registro_firmantes").delete().eq("registro_id", registroId);
  if (errorBorrado) return { exito: false, error: "No se pudieron actualizar los firmantes." };
  const { error } = await supabase.from("registro_firmantes").insert(firmantes);
  if (error) return { exito: false, error: "No se pudieron guardar los firmantes. Revise los correos." };

  revalidatePath(`${RUTA}/${registroId}`);
  return { exito: true, mensaje: "Firmantes guardados." };
}

/**
 * Manda a firmar uno o varios registros. Exige la conclusión y que todos
 * los ítems con opciones tengan respuesta: se firma un resultado, no un
 * formulario a medio llenar. Los que no cumplen se informan y no se mandan.
 */
export async function enviarAFirmar(registroIds: string[]): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };
  if (registroIds.length === 0) return { exito: false, error: "No hay registros para mandar a firmar." };

  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("registros_firma").select(CAMPOS_REGISTRO_FIRMA).in("id", registroIds);
  const registros = ((data ?? []) as unknown as Record<string, unknown>[]).map(aRegistroFirma);

  const listos: string[] = [];
  const incompletos: string[] = [];
  for (const registro of registros) {
    if (registro.estado !== "borrador") continue;
    const sinResponder = registro.items.filter((item) => item.opciones.length > 0 && !item.valor).length;
    if (!registro.conclusion || sinResponder > 0) {
      incompletos.push(codigoRegistro(registro.numero));
      continue;
    }
    listos.push(registro.id);
  }

  if (listos.length === 0) {
    return {
      exito: false,
      error:
        incompletos.length > 0
          ? `Falta completar antes de mandar a firmar (resultado de cada ítem y conclusión): ${incompletos.join(", ")}.`
          : "Los registros elegidos ya se mandaron a firmar.",
    };
  }

  const { error } = await supabase
    .from("registros_firma")
    .update({ estado: "en_firma", enviado_en: new Date().toISOString() })
    .in("id", listos);
  if (error) return { exito: false, error: "No se pudieron mandar a firmar. Intente de nuevo." };

  const avisos = await enviarAvisosPendientes(usuario.correo);

  revalidatePath(RUTA);
  for (const id of listos) revalidatePath(`${RUTA}/${id}`);
  revalidatePath("/mis-firmas");
  return {
    exito: true,
    mensaje:
      `${listos.length} registro(s) en firma. ${avisos}` +
      (incompletos.length > 0 ? ` Quedaron sin mandar por estar incompletos: ${incompletos.join(", ")}.` : ""),
  };
}

/** Saca un registro de la firma para corregirlo. Solo si nadie firmó todavía. */
export async function retirarDeFirma(registroId: string): Promise<ResultadoAccion> {
  await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const supabase = await crearClienteServidor();
  const { error } = await supabase
    .from("registros_firma")
    .update({ estado: "borrador", enviado_en: null })
    .eq("id", registroId)
    .eq("estado", "en_firma");
  if (error) {
    return { exito: false, error: "No se puede retirar: alguien ya firmó. Si hay un error, anule el registro." };
  }
  await supabase.from("registro_firmantes").update({ avisado_en: null }).eq("registro_id", registroId);

  revalidatePath(`${RUTA}/${registroId}`);
  revalidatePath(RUTA);
  return { exito: true, mensaje: "El registro volvió a borrador." };
}

/** Anula un registro: queda en el historial, no se firma ni se adjunta. */
export async function anularRegistro(registroId: string): Promise<ResultadoAccion> {
  await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("registros_firma").update({ estado: "anulado" }).eq("id", registroId);
  if (error) return { exito: false, error: "No se pudo anular el registro." };

  revalidatePath(`${RUTA}/${registroId}`);
  revalidatePath(RUTA);
  return { exito: true, mensaje: "Registro anulado." };
}

/**
 * Avisa por correo a cada firmante que tenga firmas pendientes sin aviso.
 *
 * UN CORREO POR PERSONA, no uno por registro: a un jefe le tocan varios y
 * diez correos iguales seguidos se leen como spam. El correo lleva a «Mis
 * firmas», donde está todo lo suyo.
 *
 * El envío tiene el mismo tope de espera que el resto del sistema: lo que
 * no salió a tiempo queda sin `avisado_en` y se reintenta con «Reenviar
 * avisos». A quien manda a firmar no se le avisa: está mirando la pantalla.
 */
async function enviarAvisosPendientes(correoDeQuienEnvia: string): Promise<string> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("registro_firmantes")
    .select("id, correo, nombre, registro:registros_firma!inner(estado)")
    .is("firmado_en", null)
    .is("avisado_en", null)
    .eq("registro.estado", "en_firma");

  const pendientes = (data ?? []) as unknown as { id: string; correo: string; nombre: string }[];
  const porCorreo = new Map<string, { nombre: string; ids: string[] }>();
  for (const fila of pendientes) {
    if (fila.correo === correoDeQuienEnvia.toLowerCase()) continue;
    const grupo = porCorreo.get(fila.correo) ?? { nombre: fila.nombre, ids: [] };
    grupo.ids.push(fila.id);
    porCorreo.set(fila.correo, grupo);
  }
  if (porCorreo.size === 0) return "No había avisos por mandar.";

  const enlace = urlAbsoluta("/mis-firmas");
  const enviados: string[] = [];
  const envios = Array.from(porCorreo.entries()).map(async ([correo, grupo]) => {
    const cantidad = grupo.ids.length;
    const ok = await enviarCorreo({
      para: correo,
      asunto: cantidad === 1 ? "Tiene un registro para firmar en la Intranet" : `Tiene ${cantidad} registros para firmar en la Intranet`,
      titulo: "Registros para firmar",
      cuerpo:
        `Hola, ${grupo.nombre.split(" ")[0]}:\n\n` +
        `El Área de TI le pide su firma en ${cantidad === 1 ? "un registro" : `${cantidad} registros`} ` +
        `(controles y relevamientos de la auditoría interna). Se firma en la Intranet, desde el celular o la ` +
        `computadora: ingrese con su cuenta de Google de la empresa, revise cada registro y toque «Firmar». ` +
        `No hace falta imprimir nada.`,
      enlace,
      textoEnlace: "Ver mis firmas pendientes",
      deParteDe: { nombre: "Facundo Colman", correo: "facundocolman@camping44.com.py" },
    });
    if (ok) enviados.push(...grupo.ids);
  });

  await Promise.race([
    Promise.allSettled(envios),
    new Promise((resolver) => setTimeout(resolver, ESPERA_MAXIMA_CORREO)),
  ]);

  if (enviados.length > 0) {
    await supabase.from("registro_firmantes").update({ avisado_en: new Date().toISOString() }).in("id", enviados);
  }
  const personas = porCorreo.size;
  const avisadas = Array.from(porCorreo.values()).filter((grupo) =>
    grupo.ids.some((id: string) => enviados.includes(id)),
  ).length;
  return avisadas === personas
    ? `Se avisó por correo a ${personas} persona(s).`
    : `Se avisó por correo a ${avisadas} de ${personas} persona(s); a las demás se les reintenta con «Reenviar avisos».`;
}

export async function reenviarAvisos(): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };
  const mensaje = await enviarAvisosPendientes(usuario.correo);
  revalidatePath(RUTA);
  return { exito: true, mensaje };
}

/**
 * Arma el PDF con los registros FIRMADOS de una acción de no conformidad
 * y lo adjunta como evidencia, reemplazando el que se haya generado antes.
 *
 * Un solo archivo por acción, y se reemplaza: la evidencia admite cinco
 * archivos y las altas de regularización son 47 registros. Al regenerarlo
 * con más firmas, el anterior —que dice menos— se quita.
 */
export async function adjuntarEvidencia(accionId: string): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const supabase = await crearClienteServidor();
  const { data: accion } = await supabase
    .from("nc_acciones")
    .select("id, no_conformidad:no_conformidades(codigo)")
    .eq("id", accionId)
    .maybeSingle();
  if (!accion) return { exito: false, error: "La acción de la no conformidad no existe o no tiene acceso." };
  const codigoNc =
    ((accion as unknown as { no_conformidad: { codigo: string } | null }).no_conformidad?.codigo) ?? "NC";

  const { data: filas } = await supabase
    .from("registros_firma")
    .select("id, estado, tipo")
    .contains("nc_accion_ids", [accionId])
    .neq("estado", "anulado");
  const todos = (filas ?? []) as { id: string; estado: string; tipo: string }[];
  const firmados = todos.filter((fila) => fila.estado === "firmado");
  if (firmados.length === 0) {
    return { exito: false, error: "Todavía no hay registros firmados para esta acción." };
  }

  const registros = await leerRegistrosConFirmantes(supabase, { ids: firmados.map((fila) => fila.id) });
  const tipos = Array.from(new Set(registros.map((registro) => ETIQUETAS_TIPO_REGISTRO[registro.tipo]))).join(" y ");
  const titulo = `${codigoNc} · ${tipos}`;
  const bytes = await generarPdfDeRegistros(registros, titulo);

  // Se quita el PDF anterior de este módulo, si lo hay.
  const { data: anteriores } = await supabase
    .from("adjuntos")
    .select("id, nombre_archivo")
    .eq("entidad", "nc_acciones")
    .eq("entidad_id", accionId)
    .like("nombre_archivo", `${PREFIJO_ARCHIVO_EVIDENCIA}%`);
  for (const anterior of (anteriores ?? []) as { id: string }[]) {
    await quitarAdjunto(supabase, anterior.id, "nc_acciones", accionId);
  }

  const nombre = `${PREFIJO_ARCHIVO_EVIDENCIA}${codigoNc} - ${firmados.length} de ${todos.length}.pdf`;
  // Copia a un ArrayBuffer propio: `File` no acepta la vista de pdf-lib tal cual.
  const contenido = new Uint8Array(bytes.length);
  contenido.set(bytes);
  const archivo = new File([contenido], nombre, { type: "application/pdf" });
  const carga = await subirAdjuntos(supabase, {
    entidad: "nc_acciones",
    entidadId: accionId,
    carpeta: "acciones",
    archivos: [archivo],
    descripcion: descripcionDeEvidencia(todos.length, firmados.length),
    empresaId: usuario.empresa_id,
    usuarioId: usuario.id,
  });
  if (carga.subidos === 0) {
    return { exito: false, error: carga.fallidos[0] ?? "No se pudo adjuntar el PDF a la acción." };
  }

  revalidatePath(RUTA);
  return {
    exito: true,
    mensaje: `Se adjuntó a la ${codigoNc} el PDF con ${firmados.length} de ${todos.length} registro(s) firmados.`,
  };
}

/**
 * Crea un registro nuevo en borrador, con quien lo crea como primer
 * firmante. Los demás firmantes se agregan en la ficha, que es donde se
 * completa el control: así el alta pide lo mínimo y no duplica el editor.
 */
export async function crearRegistro(datos: FormData): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const tipo = String(datos.get("tipo") ?? "");
  const titulo = String(datos.get("titulo") ?? "").trim();
  const descripcion = String(datos.get("descripcion") ?? "").trim().slice(0, 2000) || null;
  const respuestas = RESPUESTAS_PREDEFINIDAS.find((r) => r.clave === String(datos.get("respuestas") ?? ""));
  const items = armarItemsDesdeTexto(String(datos.get("items") ?? ""), respuestas?.opciones ?? []);
  const encabezado = armarEncabezadoDesdeTexto(String(datos.get("encabezado") ?? ""));
  const acciones = datos.getAll("nc_accion_ids").map(String).filter((id) => /^[0-9a-f-]{36}$/.test(id));

  if (!esTipoRegistro(tipo)) return { exito: false, error: "Elija el tipo de registro." };
  if (titulo.length < 5 || titulo.length > 200) {
    return { exito: false, error: "El título tiene que tener entre 5 y 200 caracteres." };
  }
  if (!respuestas) return { exito: false, error: "Elija qué respuestas lleva cada ítem." };
  if (items.length === 0) return { exito: false, error: "Escriba al menos un ítem a controlar, uno por renglón." };
  if (items.length > MAXIMO_ITEMS_REGISTRO) {
    return { exito: false, error: `Un registro admite hasta ${MAXIMO_ITEMS_REGISTRO} ítems. Divídalo en dos.` };
  }

  const supabase = await crearClienteServidor();
  const { data: registro, error } = await supabase
    .from("registros_firma")
    .insert({
      empresa_id: usuario.empresa_id,
      tipo,
      titulo,
      descripcion,
      encabezado,
      items,
      nc_accion_ids: acciones,
      creado_por: usuario.id,
    })
    .select("id")
    .single();
  if (error || !registro) return { exito: false, error: "No se pudo crear el registro. Intente de nuevo." };

  await supabase.from("registro_firmantes").insert({
    empresa_id: usuario.empresa_id,
    registro_id: registro.id,
    orden: 1,
    rol_firma: "Responsable de TI",
    nombre: usuario.nombre_completo,
    correo: usuario.correo.toLowerCase(),
  });

  revalidatePath(RUTA);
  return { exito: true, mensaje: "Registro creado. Complete el control y agregue quién firma.", id: registro.id };
}

/**
 * Crea una copia en borrador: mismo contenido y mismos firmantes, sin
 * respuestas ni firmas. Es lo que se usa para un control que se repite
 * cada mes —licencias, legajos, la muestra de equipos—.
 */
export async function duplicarRegistro(registroId: string): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const sinPermiso = await exigirEdicion();
  if (sinPermiso) return { exito: false, error: sinPermiso };

  const supabase = await crearClienteServidor();
  const [original] = await leerRegistrosConFirmantes(supabase, { ids: [registroId] });
  if (!original) return { exito: false, error: "El registro no existe o no tiene acceso." };

  const titulo = `${original.titulo} (copia)`.slice(0, 200);
  const { data: copia, error } = await supabase
    .from("registros_firma")
    .insert({
      empresa_id: usuario.empresa_id,
      tipo: original.tipo,
      titulo,
      descripcion: original.descripcion,
      encabezado: original.encabezado,
      items: original.items.map((item) => ({ ...item, valor: null, observacion: null })),
      nc_accion_ids: original.nc_accion_ids,
      creado_por: usuario.id,
    })
    .select("id")
    .single();
  if (error || !copia) return { exito: false, error: "No se pudo duplicar el registro." };

  if (original.firmantes.length > 0) {
    await supabase.from("registro_firmantes").insert(
      original.firmantes.map((firmante) => ({
        empresa_id: usuario.empresa_id,
        registro_id: copia.id,
        orden: firmante.orden,
        rol_firma: firmante.rol_firma,
        nombre: firmante.nombre,
        correo: firmante.correo,
      })),
    );
  }

  revalidatePath(RUTA);
  return { exito: true, mensaje: "Copia creada en borrador. Corrija el título y complete el control.", id: copia.id };
}
