"use server";

import { revalidatePath } from "next/cache";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import {
  esSoloLectura,
  puedeRegistrarNoConformidad,
  puedeResponderLaDesviacion,
  requerirUsuario,
} from "@/lib/sesion";
import { departe, notificar } from "@/lib/notificaciones";
import { depurarInformados, idsAComprobar } from "@/lib/informados";
import { hoyEnAsuncion } from "@/lib/formato";
import {
  DEPARTAMENTOS,
  ORIGENES_NC_VIGENTES,
} from "@/lib/constantes";
import {
  archivosDelFormulario,
  quitarAdjunto,
  subirAdjuntos,
} from "@/lib/adjuntos-servidor";
import type {
  Departamento,
  EstadoAccion,
  EstadoNoConformidad,
  OrigenNoConformidad,
  ResultadoAccion,
} from "@/lib/tipos";

/** Alta de una desviacion. Cualquier persona puede registrarla, Direccion incluida. */
export async function crearNoConformidad(datos: FormData): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (!puedeRegistrarNoConformidad(usuario)) {
    return { exito: false, error: "Su perfil no puede registrar no conformidades." };
  }

  const supabase = crearClienteServidor();

  const titulo = String(datos.get("titulo") ?? "").trim();
  const descripcion = String(datos.get("descripcion") ?? "").trim();
  const consecuencias = String(datos.get("consecuencias") ?? "").trim();

  if (titulo.length < 5) {
    return { exito: false, error: "El título debe tener al menos 5 caracteres." };
  }
  if (descripcion.length < 15) {
    return {
      exito: false,
      error: "Describa la desviación con al menos 15 caracteres: es la evidencia del hallazgo.",
    };
  }
  if (consecuencias.length < 15) {
    return {
      exito: false,
      error:
        "Indique las consecuencias o el impacto con al menos 15 caracteres: es lo que define la severidad.",
    };
  }

  const area = String(datos.get("area") ?? "");
  if (!(area in DEPARTAMENTOS)) {
    return { exito: false, error: "Elija el departamento al que corresponde la desviación." };
  }

  const origen = String(datos.get("origen") ?? "proceso_interno");
  if (!ORIGENES_NC_VIGENTES.includes(origen as OrigenNoConformidad)) {
    return { exito: false, error: "El origen elegido no está en la lista de Calidad." };
  }

  // Los dos pasaron a obligatorios el 23 de septiembre. La correccion
  // inmediata es lo que se hizo para contener el problema mientras se
  // analiza la causa, y sin ella la desviacion queda sin ninguna
  // constancia de que alguien hizo algo el dia que ocurrio.
  const correccion = String(datos.get("correccion_inmediata") ?? "").trim();
  if (correccion.length < 5) {
    return {
      exito: false,
      error: "Escriba la corrección inmediata: qué se hizo en el momento para contener el problema.",
    };
  }

  // El correlativo NC-AAAA-NNN lo calcula la base de datos.
  const { data: codigo, error: errorCodigo } = await supabase.rpc(
    "siguiente_codigo_no_conformidad",
    { p_empresa_id: usuario.empresa_id },
  );

  if (errorCodigo || !codigo) {
    return { exito: false, error: "No se pudo generar el código de la no conformidad." };
  }

  // El responsable no es opcional en el alta: es quien recibe la no
  // conformidad, analiza la causa y propone la accion correctiva. Una
  // desviacion sin responsable es una desviacion que no le llega a nadie.
  const responsableId = String(datos.get("responsable_id") ?? "") || null;
  if (!responsableId) {
    return {
      exito: false,
      error:
        "Elija al responsable de la acción correctiva. Es quien recibe la no conformidad y " +
        "tiene que analizarla y responder.",
    };
  }

  const { data: noConformidad, error } = await supabase
    .from("no_conformidades")
    .insert({
      empresa_id: usuario.empresa_id,
      codigo,
      titulo,
      descripcion,
      consecuencias,
      origen,
      severidad: String(datos.get("severidad") ?? "menor"),
      estado: "abierta",
      area: area as Departamento,
      empresa_afectada_id: String(datos.get("empresa_afectada_id") ?? "") || usuario.empresa_id,
      proceso_id: String(datos.get("proceso_id") ?? "") || null,
      correccion_inmediata: String(datos.get("correccion_inmediata") ?? "").trim() || null,
      detectado_por: usuario.id,
      responsable_id: responsableId,
      fecha_deteccion: String(datos.get("fecha_deteccion") ?? hoyEnAsuncion()),
      // fecha_limite_cierre no se manda: la fija el disparador
      // completar_no_conformidad(). Son DIAS_LIMITE_CIERRE_NC dias corridos
      // desde la deteccion, y es el plazo para RESPONDER la desviacion
      // —cargar la accion correctiva—, no para cerrarla: las acciones
      // pueden necesitar mas tiempo y eso no es un incumplimiento.
      creado_por: usuario.id,
    })
    .select("id, codigo, titulo")
    .single();

  if (error) {
    return { exito: false, error: `No se pudo registrar la no conformidad: ${error.message}` };
  }

  // La evidencia elegida en el formulario. Se sube recien aca porque la
  // ruta del archivo lleva el id de la desviacion, que no existe hasta
  // despues del insert. Si alguna falla, la NC igual quedo registrada: el
  // mensaje lo dice y se vuelve a intentar desde Editar, que es mejor que
  // perder lo que la persona acaba de escribir.
  const archivos = archivosDelFormulario(datos, "archivos");
  let fallidosAlSubir: string[] = [];

  if (archivos.length > 0) {
    const carga = await subirAdjuntos(supabase, {
      entidad: "no_conformidades",
      entidadId: noConformidad.id,
      carpeta: "no-conformidades",
      archivos,
      empresaId: usuario.empresa_id,
      usuarioId: usuario.id,
    });
    fallidosAlSubir = carga.fallidos;
  }

  if (responsableId && responsableId !== usuario.id) {
    const { data: responsable } = await supabase
      .from("usuarios")
      .select("id, correo")
      .eq("id", responsableId)
      .maybeSingle();

    if (responsable) {
      await notificar(supabase, {
        deParteDe: departe(usuario),
        usuarioId: responsable.id,
        correoDestino: responsable.correo,
        tipo: "no_conformidad_asignada",
        titulo: `No conformidad asignada: ${noConformidad.codigo}`,
        mensaje:
          `${usuario.nombre_completo} le asignó el tratamiento de "${noConformidad.titulo}". ` +
          "Corresponde analizar la causa raíz y definir el plan de acción.",
        enlace: `/no-conformidades/${noConformidad.id}`,
        entidad: "no_conformidades",
        entidadId: noConformidad.id,
        claveUnicidad: `nc-asignada:${noConformidad.id}:${responsableId}`,
      });
    }
  }

  revalidatePath("/no-conformidades");
  if (fallidosAlSubir.length > 0) {
    return {
      exito: true,
      id: noConformidad.id,
      mensaje:
        `${noConformidad.codigo} registrada, pero no se pudo adjuntar: ` +
        `${fallidosAlSubir.join("; ")}. Agregue los archivos desde Editar.`,
    };
  }

  return { exito: true, id: noConformidad.id, mensaje: `${noConformidad.codigo} registrada.` };
}

/** Edicion de los datos de cabecera. */
export async function actualizarNoConformidad(
  id: string,
  datos: FormData,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const supabase = crearClienteServidor();

  const titulo = String(datos.get("titulo") ?? "").trim();
  const descripcion = String(datos.get("descripcion") ?? "").trim();
  const consecuencias = String(datos.get("consecuencias") ?? "").trim();

  if (titulo.length < 5) {
    return { exito: false, error: "El título debe tener al menos 5 caracteres." };
  }
  if (descripcion.length < 15) {
    return {
      exito: false,
      error: "La descripción debe tener al menos 15 caracteres: es la evidencia del hallazgo.",
    };
  }
  if (consecuencias.length < 15) {
    return {
      exito: false,
      error:
        "Indique las consecuencias o el impacto con al menos 15 caracteres: es lo que define la severidad.",
    };
  }

  // Los mismos dos obligatorios que en el alta: es el mismo formulario y
  // seria raro que se pudiera vaciar editando lo que no se puede dejar
  // vacio al cargar.
  const correccion = String(datos.get("correccion_inmediata") ?? "").trim();
  if (correccion.length < 5) {
    return {
      exito: false,
      error: "Escriba la corrección inmediata: qué se hizo en el momento para contener el problema.",
    };
  }

  const { error } = await supabase
    .from("no_conformidades")
    .update({
      titulo: String(datos.get("titulo") ?? "").trim(),
      descripcion: String(datos.get("descripcion") ?? "").trim(),
      consecuencias,
      origen: String(datos.get("origen") ?? "proceso_interno"),
      severidad: String(datos.get("severidad") ?? "menor"),
      area: String(datos.get("area") ?? "") || null,
      empresa_afectada_id: String(datos.get("empresa_afectada_id") ?? "") || null,
      proceso_id: String(datos.get("proceso_id") ?? "") || null,
      responsable_id: String(datos.get("responsable_id") ?? "") || null,
      correccion_inmediata: correccion,
      // `propuestas_mejora` NO se toca. El campo salio del formulario el
      // 9 de octubre y la columna quedo: si se escribiera aca, editar
      // una no conformidad vieja le borraria las propuestas que tiene.
      fecha_deteccion: String(datos.get("fecha_deteccion") ?? "") || undefined,
    })
    .eq("id", id);

  if (error) return { exito: false, error: `No se pudo actualizar: ${error.message}` };

  // La evidencia que se sume al editar. Es el camino que queda para
  // agregar un archivo despues del alta, porque la ficha ahora solo los
  // muestra. Los que ya estaban no se tocan.
  const archivos = archivosDelFormulario(datos, "archivos");
  const fallidos =
    archivos.length > 0
      ? (
          await subirAdjuntos(supabase, {
            entidad: "no_conformidades",
            entidadId: id,
            carpeta: "no-conformidades",
            archivos,
            empresaId: usuario.empresa_id,
            usuarioId: usuario.id,
          })
        ).fallidos
      : [];

  revalidatePath(`/no-conformidades/${id}`);

  if (fallidos.length > 0) {
    return {
      exito: true,
      mensaje: `No conformidad actualizada, pero no se pudo adjuntar: ${fallidos.join("; ")}.`,
    };
  }

  return { exito: true, mensaje: "No conformidad actualizada." };
}

/**
 * Completa el area y la empresa de una no conformidad ya registrada.
 *
 * Hace falta porque no todas nacen del formulario: las que genera el
 * sistema desde un hallazgo de auditoria o desde un reclamo de cliente
 * llegan sin area, y sin esto Calidad no tenia como ponersela.
 */
export async function clasificarNoConformidad(
  id: string,
  area: string,
  empresaAfectadaId: string,
): Promise<ResultadoAccion> {
  await requerirUsuario();
  const supabase = crearClienteServidor();

  if (!(area in DEPARTAMENTOS)) {
    return { exito: false, error: "Elija el departamento al que corresponde la desviación." };
  }

  const { error } = await supabase
    .from("no_conformidades")
    .update({ area, empresa_afectada_id: empresaAfectadaId || null })
    .eq("id", id);

  if (error) return { exito: false, error: `No se pudo guardar: ${error.message}` };

  revalidatePath(`/no-conformidades/${id}`);
  revalidatePath("/no-conformidades");
  return { exito: true, mensaje: "Clasificación actualizada." };
}

/**
 * Cambio de estado dentro del ciclo de tratamiento.
 *
 * El cierre esta reservado a Calidad y solo despues de verificar la
 * eficacia. Lo controla tambien el disparador controlar_cierre_nc(): lo
 * de aca es para dar un mensaje entendible antes de llegar a la base.
 */
export async function cambiarEstadoNoConformidad(
  id: string,
  estado: EstadoNoConformidad,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const cambios: Record<string, unknown> = { estado };

  if (estado === "cerrada") {
    if (usuario.rol !== "administrador_sgc") {
      return {
        exito: false,
        error:
          "Cerrar una no conformidad es atribución de Calidad, después de verificar la " +
          "eficacia de la acción correctiva.",
      };
    }

    const { data: noConformidad } = await supabase
      .from("no_conformidades")
      .select("eficacia")
      .eq("id", id)
      .maybeSingle();

    if (!noConformidad || noConformidad.eficacia === "pendiente") {
      return {
        exito: false,
        error:
          "Registre primero la verificación de eficacia: una no conformidad no se cierra sin ella.",
      };
    }

    // Antes de cerrar, todas las acciones deben estar ejecutadas o verificadas.
    const { data: acciones } = await supabase
      .from("nc_acciones")
      .select("estado")
      .eq("no_conformidad_id", id);

    const abiertas = (acciones ?? []).filter((accion: { estado: EstadoAccion }) =>
      ["pendiente", "en_curso"].includes(accion.estado),
    );

    if (abiertas.length > 0) {
      return {
        exito: false,
        error: `Quedan ${abiertas.length} acciones sin ejecutar. No se puede cerrar la no conformidad.`,
      };
    }

    cambios.fecha_cierre = hoyEnAsuncion();
    cambios.cerrado_por = usuario.id;
  }

  const { error } = await supabase.from("no_conformidades").update(cambios).eq("id", id);

  if (error) return { exito: false, error: `No se pudo cambiar el estado: ${error.message}` };

  revalidatePath(`/no-conformidades/${id}`);
  revalidatePath("/no-conformidades");
  return { exito: true, mensaje: "Estado actualizado." };
}

/**
 * Guarda la cadena de los cinco porques.
 *
 * HOY NO LA LLAMA NADA. Los cinco porques salieron del formulario el 4
 * de noviembre, a pedido de Calidad, y queda escrita por si vuelven a
 * pedirlos —como `hoja.ts` y `campo-propuestas.tsx`—. Si se la
 * reconecta, tenga en cuenta que ninguna otra via escribe `nc_porques`:
 * esta seria la unica.
 *
 * Los cinco eran obligatorios por una razon concreta: cuando se permite
 * cortar antes, se corta en el segundo, y el segundo porque casi nunca
 * es la causa raiz sino otro sintoma.
 */
export async function guardarPorques(
  noConformidadId: string,
  porques: { pregunta: string; respuesta: string }[],
): Promise<ResultadoAccion> {
  await requerirUsuario();
  const supabase = crearClienteServidor();

  const validos = porques.filter((porque) => porque.respuesta.trim().length > 0);

  if (validos.length < porques.length) {
    return {
      exito: false,
      error: "Complete los cinco porqués: la cadena tiene que llegar hasta la causa raíz.",
    };
  }

  await supabase.from("nc_porques").delete().eq("no_conformidad_id", noConformidadId);

  if (validos.length > 0) {
    const { error } = await supabase.from("nc_porques").insert(
      validos.map((porque, indice) => ({
        no_conformidad_id: noConformidadId,
        orden: indice + 1,
        pregunta: porque.pregunta.trim() || `¿Por qué? (${indice + 1})`,
        respuesta: porque.respuesta.trim(),
      })),
    );

    if (error) return { exito: false, error: `No se pudo guardar el análisis: ${error.message}` };
  }

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  return { exito: true, mensaje: "Análisis de los cinco porqués guardado." };
}

/** Conclusion del analisis de causa raiz. */
export async function guardarConclusionCausaRaiz(
  noConformidadId: string,
  conclusion: string,
): Promise<ResultadoAccion> {
  await requerirUsuario();
  const supabase = crearClienteServidor();

  const { error } = await supabase
    .from("no_conformidades")
    .update({ conclusion_causa_raiz: conclusion.trim() || null })
    .eq("id", noConformidadId);

  if (error) return { exito: false, error: `No se pudo guardar la conclusión: ${error.message}` };

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  return { exito: true, mensaje: "Conclusión de causa raíz guardada." };
}

/** Alta de una accion del plan, con aviso a su responsable. */
export async function crearAccion(
  noConformidadId: string,
  datos: FormData,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const descripcion = String(datos.get("descripcion") ?? "").trim();
  const fechaLimite = String(datos.get("fecha_limite") ?? "");
  const responsableId = String(datos.get("responsable_id") ?? "") || null;

  if (descripcion.length < 10) {
    return { exito: false, error: "Describa la acción con al menos 10 caracteres." };
  }
  if (!fechaLimite) {
    return { exito: false, error: "La acción necesita una fecha límite." };
  }

  const { error } = await supabase.from("nc_acciones").insert({
    no_conformidad_id: noConformidadId,
    tipo: String(datos.get("tipo") ?? "accion_correctiva"),
    descripcion,
    responsable_id: responsableId,
    fecha_limite: fechaLimite,
    estado: "pendiente",
  });

  if (error) return { exito: false, error: `No se pudo crear la acción: ${error.message}` };

  if (responsableId && responsableId !== usuario.id) {
    const [{ data: responsable }, { data: noConformidad }] = await Promise.all([
      supabase.from("usuarios").select("id, correo").eq("id", responsableId).maybeSingle(),
      supabase.from("no_conformidades").select("codigo").eq("id", noConformidadId).maybeSingle(),
    ]);

    if (responsable) {
      await notificar(supabase, {
        deParteDe: departe(usuario),
        usuarioId: responsable.id,
        correoDestino: responsable.correo,
        tipo: "no_conformidad_asignada",
        titulo: `Acción asignada · ${noConformidad?.codigo ?? ""}`,
        mensaje: `Tiene a su cargo: "${descripcion}". Fecha límite: ${fechaLimite}.`,
        enlace: `/no-conformidades/${noConformidadId}`,
        entidad: "no_conformidades",
        entidadId: noConformidadId,
      });
    }
  }

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  // Tambien el listado transversal: si no, la accion recien cargada
  // sigue apareciendo como «sin plan de accion» hasta la proxima visita.
  revalidatePath("/no-conformidades/acciones");
  return { exito: true, mensaje: "Acción agregada al plan." };
}

/**
 * Responder una no conformidad: descargo, causa raiz y accion.
 *
 * Es el camino que pidio Calidad. Quien recibe la desviacion contesta en
 * un solo paso: explica que paso, declara la causa raiz y propone la
 * accion. Los cinco porques salieron del formulario el 4 de noviembre.
 *
 * La accion QUEDA ABIERTA a proposito. Lo que hay que controlar de ahi en
 * adelante no es la desviacion, que ya tiene analisis y plan, sino que
 * ese plan se ejecute y despues resulte eficaz.
 *
 * El orden importa: primero el analisis y la accion, y el cierre al
 * final. El disparador `controlar_cierre_nc()` exige que las dos cosas
 * esten para dejar cerrar, asi que cerrar antes fallaria. Si el cierre
 * falla igual, lo cargado queda: es preferible una no conformidad
 * respondida y abierta que perder el descargo y el analisis.
 */
export async function responderNoConformidad(
  noConformidadId: string,
  datos: FormData,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  // ESTA FUNCION NO TENIA NINGUN CONTROL DE SOLO LECTURA, a diferencia
  // de las otras seis escrituras del archivo. No era un agujero —RLS
  // exige ser el responsable, quien la detecto, el responsable del
  // proceso o Calidad— pero tampoco decia la regla en ningun lado. Ahora
  // la dice, que es lo que permite acotar la excepcion de Direccion a
  // «la desviacion que tiene a su cargo» en vez de abrirle el rol.
  const { data: duena } = await supabase
    .from("no_conformidades")
    .select("responsable_id")
    .eq("id", noConformidadId)
    .maybeSingle();

  const responsableId = (duena as { responsable_id: string | null } | null)?.responsable_id ?? null;

  if (!puedeResponderLaDesviacion(usuario, responsableId)) {
    return {
      exito: false,
      error:
        "El perfil de Dirección solo puede responder las desviaciones que tiene a su cargo.",
    };
  }

  const descargo = String(datos.get("descargo") ?? "").trim();
  const causaRaiz = String(datos.get("causa_raiz") ?? "").trim();

  // ¿EXISTEN NO CONFORMIDADES SIMILARES? El formulario lo pregunta desde
  // el alta, pero hasta el 17 de noviembre esta función no lo leía: la
  // respuesta y el análisis horizontal se perdían al responder y solo se
  // guardaban si después alguien editaba. Lo encontró la NC-2026-014,
  // que al editarla mostró la pregunta vacía. `null` es «no contestó»,
  // distinto de «no», y se valida igual que en `actualizarRespuesta()`.
  const respuestaSimilares = String(datos.get("hay_nc_similares") ?? "");
  const hayNcSimilares =
    respuestaSimilares === "si" ? true : respuestaSimilares === "no" ? false : null;
  const analisisHorizontal = String(datos.get("analisis_horizontal") ?? "").trim();

  // Las acciones llegan como tres listas paralelas y se arman por
  // posicion: la primera descripcion va con el primer responsable y el
  // primer plazo. El navegador conserva el orden de los campos, y el
  // formulario envia los tres siempre —aunque esten vacios— para que las
  // tres listas midan lo mismo.
  const descripciones = datos.getAll("accion_descripcion").map((valor) => String(valor).trim());
  const plazos = datos.getAll("accion_fecha_limite").map((valor) => String(valor));
  const responsables = datos.getAll("accion_responsable").map((valor) => String(valor));

  // Los dos informados van con nombres distintos y no con el mismo
  // repetido, para que la regla siga siendo «una entrada por bloque y
  // por posicion» como en los otros campos.
  const informadosUno = datos.getAll("accion_informado_1").map((valor) => String(valor));
  const informadosDos = datos.getAll("accion_informado_2").map((valor) => String(valor));

  const acciones = descripciones.map((descripcion, indice) => {
    const responsableId = responsables[indice] || null;
    return {
      descripcion,
      fechaLimite: plazos[indice] ?? "",
      responsableId,
      informados: depurarInformados(
        [informadosUno[indice], informadosDos[indice]],
        responsableId,
      ),
    };
  });

  if (descargo.length < 10) {
    return {
      exito: false,
      error: "Escriba el descargo: qué pasó y por qué, con al menos 10 caracteres.",
    };
  }
  if (acciones.length === 0) {
    return { exito: false, error: "Cargue al menos una acción." };
  }
  for (let indice = 0; indice < acciones.length; indice += 1) {
    const accion = acciones[indice];
    const cual = acciones.length === 1 ? "la acción" : `la acción ${indice + 1}`;
    if (accion.descripcion.length < 10) {
      return { exito: false, error: `Describa ${cual} con al menos 10 caracteres.` };
    }
    if (!accion.fechaLimite) {
      return { exito: false, error: `Indique la fecha límite de ${cual}.` };
    }
  }
  if (causaRaiz.length < 10) {
    return {
      exito: false,
      error:
        "Escriba la causa raíz con al menos 10 caracteres: qué es lo que falta o falla y " +
        "que, si se corrige, evita que la desviación vuelva a pasar.",
    };
  }
  if (hayNcSimilares === null) {
    return {
      exito: false,
      error: "Indique si existen no conformidades similares o que puedan ocurrir.",
    };
  }
  if (hayNcSimilares && analisisHorizontal.length < 15) {
    return {
      exito: false,
      error:
        "Detalle el análisis horizontal con al menos 15 caracteres: dónde más ocurrió o puede ocurrir.",
    };
  }

  // LOS INFORMADOS SE COMPRUEBAN CONTRA `usuarios`. La columna es un
  // arreglo y PostgreSQL no admite clave foranea sobre un arreglo, asi
  // que el control vive aca, igual que en `guardarAplicacion()`. Un id
  // que no existe no rompe nada, pero el aviso no le llegaria a nadie.
  const aComprobar = idsAComprobar(acciones.map((accion) => accion.informados));

  if (aComprobar.length > 0) {
    const { data: existen } = await supabase
      .from("usuarios")
      .select("id")
      .in("id", aComprobar);

    if ((existen?.length ?? 0) !== aComprobar.length) {
      return {
        exito: false,
        error:
          "Alguna de las personas a informar ya no existe. Vuelva a abrir el formulario y " +
          "elíjalas de nuevo.",
      };
    }
  }

  // 1 · Las acciones, con el descargo. Quedan pendientes: son lo que se
  // sigue. El tipo es siempre 'accion_correctiva': esta pantalla es la
  // respuesta a una desviacion y no hay otra cosa que pueda ser, asi que
  // el desplegable se saco del formulario.
  //
  // El descargo va en todas. Es de la persona y de la desviacion, no de
  // cada accion, y guardarlo solo en la primera haria que borrar esa
  // dejara la no conformidad sin explicacion.
  const { error: errorAccion } = await supabase.from("nc_acciones").insert(
    acciones.map((accion) => ({
      no_conformidad_id: noConformidadId,
      tipo: "accion_correctiva",
      descripcion: accion.descripcion,
      descargo,
      responsable_id: accion.responsableId,
      informados_ids: accion.informados,
      fecha_limite: accion.fechaLimite,
      estado: "pendiente",
    })),
  );

  if (errorAccion) {
    const cuantas = acciones.length === 1 ? "la acción" : "las acciones";
    return { exito: false, error: `No se pudo cargar ${cuantas}: ${errorAccion.message}` };
  }

  // 2 · LA CAUSA RAIZ, QUE ES LO QUE QUEDO DEL ANALISIS.
  //
  // Los cinco porques salieron del formulario el 4 de noviembre, a
  // pedido de Calidad. Lo que la norma pide es determinar la causa, no
  // el metodo con el que se la determina, asi que el campo queda y
  // sigue siendo obligatorio: sin causa declarada la accion correctiva
  // no tiene contra que medirse.
  //
  // `nc_porques` NO SE TOCA. Seis no conformidades tienen su cadena
  // cargada y la ficha de la accion correctiva las sigue mostrando;
  // esta funcion ya no las escribe ni las borra.
  await supabase
    .from("no_conformidades")
    .update({
      conclusion_causa_raiz: causaRaiz,
      hay_nc_similares: hayNcSimilares,
      // Si contestó que no, no queda guardado un análisis que contradice
      // la respuesta.
      analisis_horizontal: hayNcSimilares ? analisisHorizontal : null,
    })
    .eq("id", noConformidadId);

  // 3 · El estado NO se toca aca. La desviacion pasa a «En proceso»
  // sola, por el disparador `sincronizar_estado_nc_por_accion()`, en
  // cuanto existe la accion que se acaba de insertar.
  //
  // Hasta el 22 de septiembre responder cerraba la no conformidad. La
  // especificacion de Calidad del 23 lo cambio: cargar la accion la pasa
  // a «En proceso» y el cierre lo elige una persona desde la linea de
  // estados, diciendo si fue en plazo o fuera de plazo. Las dos cosas no
  // pueden convivir: si responder cerrara, «En proceso» no existiria.
  revalidatePath(`/no-conformidades/${noConformidadId}`);
  revalidatePath("/no-conformidades");
  revalidatePath("/no-conformidades/acciones");

  // Un aviso por persona y no por accion: si a alguien le tocaron dos, le
  // llega un correo con las dos y no dos correos.
  const porPersona = new Map<string, string[]>();
  for (const accion of acciones) {
    if (!accion.responsableId || accion.responsableId === usuario.id) continue;
    const suyas = porPersona.get(accion.responsableId) ?? [];
    suyas.push(`${accion.descripcion} (para el ${accion.fechaLimite})`);
    porPersona.set(accion.responsableId, suyas);
  }

  if (porPersona.size > 0) {
    const [{ data: personas }, { data: noConformidad }] = await Promise.all([
      supabase.from("usuarios").select("id, correo").in("id", Array.from(porPersona.keys())),
      supabase.from("no_conformidades").select("codigo").eq("id", noConformidadId).maybeSingle(),
    ]);

    for (const persona of (personas as { id: string; correo: string }[] | null) ?? []) {
      const suyas = porPersona.get(persona.id) ?? [];
      await notificar(supabase, {
        deParteDe: departe(usuario),
        usuarioId: persona.id,
        correoDestino: persona.correo,
        tipo: "no_conformidad_asignada",
        titulo: `${suyas.length === 1 ? "Acción asignada" : "Acciones asignadas"} · ${
          noConformidad?.codigo ?? ""
        }`,
        mensaje:
          suyas.length === 1
            ? `Tiene a su cargo: ${suyas[0]}.`
            : `Tiene a su cargo:\n${suyas.map((una) => `· ${una}`).join("\n")}`,
        enlace: `/no-conformidades/${noConformidadId}`,
        entidad: "no_conformidades",
        entidadId: noConformidadId,
      });
    }
  }

  // EL AVISO AL INFORMADO ES OTRO MENSAJE, no el mismo con otra lista.
  // Al responsable se le dice «tiene a su cargo», que es una obligacion
  // con plazo; al informado se le dice que lo mantienen al tanto. Usar
  // el texto del responsable le haria creer que la tarea es suya.
  //
  // Se agrupa por persona por el mismo motivo que arriba: si a alguien
  // lo informaron en dos acciones, recibe un correo con las dos y no
  // dos correos.
  const informadoPor = new Map<string, string[]>();
  for (const accion of acciones) {
    for (const informadoId of accion.informados) {
      if (informadoId === usuario.id) continue;
      const suyas = informadoPor.get(informadoId) ?? [];
      suyas.push(`${accion.descripcion} (para el ${accion.fechaLimite})`);
      informadoPor.set(informadoId, suyas);
    }
  }

  if (informadoPor.size > 0) {
    const [{ data: aInformar }, { data: noConformidad }] = await Promise.all([
      supabase.from("usuarios").select("id, correo").in("id", Array.from(informadoPor.keys())),
      supabase.from("no_conformidades").select("codigo").eq("id", noConformidadId).maybeSingle(),
    ]);

    for (const persona of (aInformar as { id: string; correo: string }[] | null) ?? []) {
      const suyas = informadoPor.get(persona.id) ?? [];
      await notificar(supabase, {
        deParteDe: departe(usuario),
        usuarioId: persona.id,
        correoDestino: persona.correo,
        tipo: "no_conformidad_asignada",
        titulo: `Para su conocimiento · ${noConformidad?.codigo ?? ""}`,
        mensaje:
          (suyas.length === 1
            ? `Se cargó una acción correctiva y lo pusieron como informado: ${suyas[0]}.`
            : `Se cargaron acciones correctivas y lo pusieron como informado:\n${suyas
                .map((una) => `· ${una}`)
                .join("\n")}`) +
          "\n\nNo queda a su cargo: es para que esté al tanto.",
        enlace: `/no-conformidades/${noConformidadId}`,
        entidad: "no_conformidades",
        entidadId: noConformidadId,
      });
    }
  }

  return {
    exito: true,
    id: noConformidadId,
    mensaje:
      `No conformidad respondida con ${acciones.length} ` +
      `${acciones.length === 1 ? "acción" : "acciones"}. Queda en proceso: el cierre se ` +
      "registra desde la ficha, indicando si fue en plazo o fuera de plazo.",
  };
}

/** Avance de una accion por parte de su responsable o de Calidad. */
export async function actualizarEstadoAccion(
  accionId: string,
  noConformidadId: string,
  estado: EstadoAccion,
  evidencia?: string,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const cambios: Record<string, unknown> = { estado };

  if (estado === "ejecutada") {
    cambios.fecha_ejecucion = hoyEnAsuncion();
    if (evidencia?.trim()) cambios.evidencia = evidencia.trim();
  }
  if (estado === "verificada") {
    cambios.verificado_por = usuario.id;
    cambios.fecha_verificacion = hoyEnAsuncion();
  }

  const { error } = await supabase.from("nc_acciones").update(cambios).eq("id", accionId);

  if (error) return { exito: false, error: `No se pudo actualizar la acción: ${error.message}` };

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  return { exito: true, mensaje: "Acción actualizada." };
}

export async function eliminarAccion(
  accionId: string,
  noConformidadId: string,
): Promise<ResultadoAccion> {
  await requerirUsuario();
  const supabase = crearClienteServidor();

  const { error } = await supabase.from("nc_acciones").delete().eq("id", accionId);
  if (error) return { exito: false, error: `No se pudo eliminar la acción: ${error.message}` };

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  return { exito: true, mensaje: "Acción eliminada." };
}

// El puente con el modulo de Riesgos —crear un riesgo desde el analisis
// de causa raiz y vincularlo— se retiro de la ficha. La columna riesgo_id
// sigue en la tabla: Riesgos y oportunidades se rehace con Calidad y ahi
// se decide como vuelve el vinculo.

/** Verificacion de la eficacia del tratamiento. */
export async function registrarEficacia(
  noConformidadId: string,
  eficacia: string,
  observacion: string,
): Promise<ResultadoAccion> {
  await requerirUsuario();
  const supabase = crearClienteServidor();

  const { error } = await supabase
    .from("no_conformidades")
    .update({ eficacia, observacion_eficacia: observacion.trim() || null })
    .eq("id", noConformidadId);

  if (error) return { exito: false, error: `No se pudo registrar la eficacia: ${error.message}` };

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  return { exito: true, mensaje: "Verificación de eficacia registrada." };
}


/**
 * Cierra la no conformidad, diciendo si fue en plazo o fuera de plazo.
 *
 * El cierre lo elige una persona. El sistema sugiere cual corresponde
 * comparando la fecha de la primera accion correctiva con la de
 * deteccion, pero no decide: quien cierra puede saber algo que el
 * sistema no, y lo que vale en una auditoria es que la decision este
 * tomada por alguien y quede registrada.
 *
 * Lo unico obligatorio es que haya una accion correctiva cargada. Lo
 * controla tambien el disparador `controlar_cierre_nc()`; aca se repite
 * para poder dar un mensaje entendible en vez del error de PostgreSQL.
 *
 * Reemplaza al cierre automatico al responder que se habia definido el
 * 22 de septiembre: con el nuevo circuito, cargar la accion pasa la
 * desviacion a «En proceso» y el cierre es el paso siguiente.
 */
export async function cerrarNoConformidad(
  id: string,
  enPlazo: boolean,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const supabase = crearClienteServidor();

  const { count } = await supabase
    .from("nc_acciones")
    .select("id", { count: "exact", head: true })
    .eq("no_conformidad_id", id);

  if (!count) {
    return {
      exito: false,
      error:
        "No se puede cerrar una no conformidad sin acción correctiva. Cargue primero la " +
        "acción desde «Acciones correctivas».",
    };
  }

  const { error } = await supabase
    .from("no_conformidades")
    .update({
      estado: "cerrada",
      cierre_en_plazo: enPlazo,
      fecha_cierre: hoyEnAsuncion(),
      cerrado_por: usuario.id,
    })
    .eq("id", id);

  if (error) return { exito: false, error: `No se pudo cerrar: ${error.message}` };

  revalidatePath(`/no-conformidades/${id}`);
  revalidatePath("/no-conformidades");

  return {
    exito: true,
    mensaje: enPlazo ? "Cerrada en plazo." : "Cerrada fuera de plazo.",
  };
}

/**
 * Reabre una no conformidad cerrada.
 *
 * Vuelve al estado que le corresponda por sus acciones: si tiene alguna,
 * «En proceso»; si no, «Abierto». El disparador limpia la fecha y la
 * clasificacion del cierre, para que si vuelve a cerrarse se decida de
 * nuevo en vez de arrastrar la decision anterior.
 */
export async function reabrirNoConformidad(id: string): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const supabase = crearClienteServidor();

  const { count } = await supabase
    .from("nc_acciones")
    .select("id", { count: "exact", head: true })
    .eq("no_conformidad_id", id);

  const { error } = await supabase
    .from("no_conformidades")
    .update({ estado: count ? "en_tratamiento" : "abierta", cerrado_por: null })
    .eq("id", id);

  if (error) return { exito: false, error: `No se pudo reabrir: ${error.message}` };

  revalidatePath(`/no-conformidades/${id}`);
  revalidatePath("/no-conformidades");
  return { exito: true, mensaje: "No conformidad reabierta." };
}

/**
 * Elimina una no conformidad con todo lo que cuelga de ella.
 *
 * Es para lo que no deberia haberse cargado: una prueba, un duplicado,
 * un registro mal abierto. No es la forma de dar por terminada una
 * desviacion real —para eso esta el cierre, que la conserva con su
 * historial, que es lo que pide la norma—.
 *
 * Solo el Administrador SGC, que es lo que ya dice RLS
 * (`no_conformidades_baja`). Se repite aca para dar un mensaje en vez de
 * un borrado que afecta cero filas y no avisa nada.
 *
 * La bitacora conserva la constancia: el disparador registra la baja con
 * quien la hizo antes de que la fila desaparezca.
 */
export async function eliminarNoConformidad(id: string): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();

  if (usuario.rol !== "administrador_sgc") {
    return {
      exito: false,
      error:
        "Solo el Administrador SGC puede eliminar una no conformidad. " +
        "Si la desviación es real, ciérrela en vez de borrarla.",
    };
  }

  const supabase = crearClienteServidor();

  const { data: noConformidad } = await supabase
    .from("no_conformidades")
    .select("codigo, titulo")
    .eq("id", id)
    .maybeSingle();

  if (!noConformidad) {
    return { exito: false, error: "La no conformidad no existe o no tiene acceso." };
  }

  // Las acciones y los porques se van solos: su clave foranea cascadea.
  const { error } = await supabase.from("no_conformidades").delete().eq("id", id);

  if (error) return { exito: false, error: `No se pudo eliminar: ${error.message}` };

  revalidatePath("/no-conformidades");
  revalidatePath("/no-conformidades/acciones");

  return {
    exito: true,
    mensaje: `${noConformidad.codigo} eliminada junto con sus acciones y su análisis.`,
  };
}

// ---------------------------------------------------------------------
// Archivos de la no conformidad
// ---------------------------------------------------------------------
// La descripcion y la correccion inmediata eran solo texto. Lo que
// sostiene una desviacion ante una auditoria de certificacion suele ser
// un archivo: la foto del producto fallado, el remito firmado, la captura
// del sistema, el correo del cliente. Sin donde ponerlos, esos archivos
// terminan en el WhatsApp de quien detecto el problema y no llegan al
// legajo.
//
// Se guardan en la tabla `adjuntos`, que ya es generica (`entidad` +
// `entidad_id`) y ya tiene su RLS y su tope de 20 MB, y se entregan por
// la ruta /adjuntos/[id], que firma el enlace en el momento del clic.
// No hizo falta tocar el esquema.

/** Sube uno o varios archivos a la no conformidad. */
export async function adjuntarArchivosNoConformidad(
  noConformidadId: string,
  datos: FormData,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const archivos = archivosDelFormulario(datos, "archivos");
  if (archivos.length === 0) {
    return { exito: false, error: "Elija al menos un archivo." };
  }

  const supabase = crearClienteServidor();

  // Se comprueba que la desviacion exista y sea visible ANTES de subir
  // nada: sin esto un id equivocado dejaba archivos en el bucket que no
  // colgaban de ningun registro.
  const { data: existe } = await supabase
    .from("no_conformidades")
    .select("codigo")
    .eq("id", noConformidadId)
    .maybeSingle();

  if (!existe) {
    return { exito: false, error: "La no conformidad no existe o no tiene acceso." };
  }

  const { subidos, fallidos } = await subirAdjuntos(supabase, {
    entidad: "no_conformidades",
    entidadId: noConformidadId,
    carpeta: "no-conformidades",
    archivos,
    descripcion: String(datos.get("descripcion") ?? ""),
    empresaId: usuario.empresa_id,
    usuarioId: usuario.id,
  });

  revalidatePath(`/no-conformidades/${noConformidadId}`);

  if (subidos === 0) {
    return { exito: false, error: `No se pudo adjuntar: ${fallidos.join("; ")}.` };
  }

  if (fallidos.length > 0) {
    return {
      exito: true,
      mensaje:
        `Se adjuntaron ${subidos} de ${archivos.length}. No se pudieron subir: ` +
        `${fallidos.join("; ")}.`,
    };
  }

  return {
    exito: true,
    mensaje: subidos === 1 ? "Archivo adjuntado." : `Se adjuntaron ${subidos} archivos.`,
  };
}

/** Quita un archivo de la no conformidad. */
export async function eliminarAdjuntoNoConformidad(
  adjuntoId: string,
  noConformidadId: string,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const supabase = crearClienteServidor();
  const quitado = await quitarAdjunto(
    supabase,
    adjuntoId,
    "no_conformidades",
    noConformidadId,
  );

  if (!quitado.ok) return { exito: false, error: quitado.error };

  revalidatePath(`/no-conformidades/${noConformidadId}`);
  return { exito: true, mensaje: `Se quitó «${quitado.nombre}».` };
}
