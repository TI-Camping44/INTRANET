"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/lib/supabase/servidor";
import { hoyEnAsuncion } from "@/lib/formato";
import { esSoloLectura, requerirUsuario } from "@/lib/sesion";
import {
  puedePasarA,
  ROLES_QUE_APRUEBAN_CAMBIOS,
  ROLES_QUE_SIGUEN_CAMBIOS,
  type DecisionCambio,
  type EstadoCambio,
} from "@/lib/cambios";
import type { ResultadoAccion, RolUsuario } from "@/lib/tipos";

/**
 * Escrituras del modulo de Planificacion y Gestion de Cambios.
 *
 * TODO LO QUE EL PROCEDIMIENTO EXIGE SE VALIDA ACA, ademas de en los
 * CHECK de la base. La validacion del navegador es comodidad: quien mande
 * el formulario por otro camino tiene que chocar contra lo mismo.
 */

/**
 * Los campos que el procedimiento exige documentar de todo cambio.
 *
 * QUÉ SALIÓ EL 14 DE DICIEMBRE, por pedido de Calidad y en dos vueltas
 * del mismo día. En la primera: las consecuencias potenciales —que
 * pasaron a escribirse dentro del propósito— y las responsabilidades a
 * asignar. En la segunda: el plan de comunicación entero —a quiénes,
 * cuándo y por qué canal— y los dos campos de evaluación de la eficacia,
 * que habían entrado esa misma mañana.
 */
const CAMPOS_OBLIGATORIOS: { nombre: string; etiqueta: string; minimo: number }[] = [
  { nombre: "titulo", etiqueta: "el título", minimo: 5 },
  { nombre: "proposito", etiqueta: "el propósito y las consecuencias potenciales", minimo: 15 },
  { nombre: "impacto_integridad_sgc", etiqueta: "el impacto en la integridad del SGC", minimo: 15 },
  { nombre: "recursos_necesarios", etiqueta: "los recursos e información necesarios", minimo: 10 },
  { nombre: "indicador_exito", etiqueta: "el indicador del cambio", minimo: 5 },
  { nombre: "criterio_exito", etiqueta: "el criterio de éxito", minimo: 5 },
  {
    nombre: "seguimiento_metodo",
    etiqueta: "cómo se hará el seguimiento y se revisarán los resultados",
    minimo: 10,
  },
];

interface CamposDelCambio {
  valores: Record<string, string>;
  fechaRevision: string;
  responsableId: string | null;
}

function leerCampos(datos: FormData): CamposDelCambio {
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_OBLIGATORIOS) {
    valores[campo.nombre] = String(datos.get(campo.nombre) ?? "").trim();
  }

  return {
    valores,
    fechaRevision: String(datos.get("fecha_revision") ?? ""),
    responsableId: String(datos.get("responsable_id") ?? "") || null,
  };
}

function validar(campos: CamposDelCambio): string | null {
  for (const campo of CAMPOS_OBLIGATORIOS) {
    if (campos.valores[campo.nombre].length < campo.minimo) {
      return `Complete ${campo.etiqueta}: al menos ${campo.minimo} caracteres.`;
    }
  }

  // La fecha de revision es lo que convierte esto en un seguimiento y no
  // en un aviso: sin ella nadie vuelve a mirar el cambio.
  if (!campos.fechaRevision) {
    return "Indique la fecha en la que se van a revisar los resultados del cambio.";
  }

  return null;
}

/**
 * La fila tal como se guarda.
 *
 * NO TOCA LAS COLUMNAS QUE SALIERON DEL FORMULARIO —`tipo`,
 * `proceso_id`, `consecuencias_potenciales`, `responsabilidades`,
 * `comunicacion_a_quien`, `comunicacion_destinatarios`,
 * `comunicacion_cuando`, `comunicacion_canal`,
 * `afecta_material_controlado`, `impacto_trazabilidad`,
 * `eficacia_metodo` y `fecha_evaluacion_eficacia`—. Hoy están vacías en
 * toda la tabla, pero la regla del proyecto es que editar un registro no
 * borre lo que el formulario dejó de preguntar.
 */
function aFilaDeBase(campos: CamposDelCambio) {
  return {
    ...campos.valores,
    responsable_id: campos.responsableId,
    fecha_revision: campos.fechaRevision,
  };
}

export async function crearCambio(datos: FormData): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const campos = leerCampos(datos);
  const problema = validar(campos);
  if (problema) return { exito: false, error: problema };

  const supabase = crearClienteServidor();

  // El correlativo lo resuelve la base, para que dos altas simultaneas no
  // se lleven el mismo numero.
  const { data: codigo, error: errorCodigo } = await supabase.rpc("siguiente_codigo_cambio", {
    p_empresa_id: usuario.empresa_id,
  });

  if (errorCodigo || !codigo) {
    return { exito: false, error: "No se pudo asignar el código del cambio. Intente de nuevo." };
  }

  const { data: creado, error } = await supabase
    .from("cambios")
    .insert({
      empresa_id: usuario.empresa_id,
      codigo,
      estado: "borrador",
      creado_por: usuario.id,
      // EL SOLICITANTE Y LA FECHA NO SE PIDEN: se saben. El formulario
      // nunca los pedia y las dos columnas del listado salian siempre
      // vacias. Quien registra el cambio es quien lo solicita, y la
      // fecha es la de hoy.
      solicitante_id: usuario.id,
      fecha_solicitud: hoyEnAsuncion(),
      ...aFilaDeBase(campos),
    })
    .select("id, codigo")
    .single();

  if (error || !creado) {
    return { exito: false, error: `No se pudo registrar el cambio: ${error?.message ?? ""}` };
  }

  revalidatePath("/cambios");
  const fila = creado as { id: string; codigo: string };
  return { exito: true, id: fila.id, mensaje: `${fila.codigo} registrado como borrador.` };
}

export async function actualizarCambio(id: string, datos: FormData): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (esSoloLectura(usuario)) {
    return { exito: false, error: "El perfil de Dirección es de solo lectura." };
  }

  const campos = leerCampos(datos);
  const problema = validar(campos);
  if (problema) return { exito: false, error: problema };

  const supabase = crearClienteServidor();

  // Un cambio aprobado o cerrado ya no se edita: lo que se aprobo tiene
  // que seguir diciendo lo que decia cuando se aprobo.
  const { data: actual } = await supabase.from("cambios").select("estado").eq("id", id).maybeSingle();
  const estado = (actual as { estado: EstadoCambio } | null)?.estado;
  if (!estado) return { exito: false, error: "No se encontró el cambio." };
  if (estado !== "borrador" && estado !== "rechazado") {
    return {
      exito: false,
      error: "Solo se puede editar un cambio en borrador o rechazado: ya fue enviado a aprobación.",
    };
  }

  const { error } = await supabase.from("cambios").update(aFilaDeBase(campos)).eq("id", id);
  if (error) return { exito: false, error: `No se pudo guardar: ${error.message}` };

  revalidatePath("/cambios");
  revalidatePath(`/cambios/${id}`);
  return { exito: true, mensaje: "Cambio actualizado." };
}

function puedeAprobar(rol: RolUsuario): boolean {
  return (ROLES_QUE_APRUEBAN_CAMBIOS as readonly string[]).includes(rol);
}

function puedeSeguir(rol: RolUsuario): boolean {
  return (ROLES_QUE_SIGUEN_CAMBIOS as readonly string[]).includes(rol);
}

/**
 * Mueve el cambio de estado.
 *
 * UNA SOLA PUERTA para todas las transiciones, y la tabla de
 * `TRANSICIONES_CAMBIO` decide: asi la pantalla y el servidor no pueden
 * discrepar sobre lo que es posible.
 */
export async function cambiarEstadoCambio(
  id: string,
  nuevoEstado: EstadoCambio,
  datos: FormData,
): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const { data: actual } = await supabase
    .from("cambios")
    .select("id, codigo, estado, titulo, fecha_revision")
    .eq("id", id)
    .maybeSingle();

  const cambio = actual as
    | { id: string; codigo: string; estado: EstadoCambio; titulo: string; fecha_revision: string }
    | null;
  if (!cambio) return { exito: false, error: "No se encontró el cambio." };

  if (!puedePasarA(cambio.estado, nuevoEstado)) {
    return { exito: false, error: "Esa transición no está permitida desde el estado actual." };
  }

  const hoy = new Date().toISOString().slice(0, 10);
  const parche: Record<string, unknown> = { estado: nuevoEstado };

  if (nuevoEstado === "aprobado" || nuevoEstado === "rechazado") {
    if (!puedeAprobar(usuario.rol)) {
      return {
        exito: false,
        error: "Aprobar o rechazar un cambio es atribución de Dirección o del Administrador SGC.",
      };
    }
    parche.aprobado_por = usuario.id;
    parche.fecha_aprobacion = hoy;

    if (nuevoEstado === "rechazado") {
      const motivo = String(datos.get("motivo_rechazo") ?? "").trim();
      if (motivo.length < 10) {
        return { exito: false, error: "Diga por qué se rechaza: al menos 10 caracteres." };
      }
      parche.motivo_rechazo = motivo;
    } else {
      parche.motivo_rechazo = null;
    }
  }

  if (nuevoEstado === "implementado") {
    if (esSoloLectura(usuario)) {
      return { exito: false, error: "El perfil de Dirección es de solo lectura." };
    }
    const detalle = String(datos.get("capacitacion_detalle") ?? "").trim();
    // El Dueño del Proceso capacita al personal afectado (MP-SOP-01).
    // Implementar sin decir a quien se capacito deja el registro a medias.
    if (detalle.length < 10) {
      return {
        exito: false,
        error: "Indique a quién se capacitó y cómo: al menos 10 caracteres.",
      };
    }
    parche.fecha_implementacion = String(datos.get("fecha_implementacion") ?? "") || hoy;
    parche.capacitacion_realizada = true;
    parche.capacitacion_detalle = detalle;
  }

  if (nuevoEstado === "cerrado") {
    if (!puedeSeguir(usuario.rol)) {
      return {
        exito: false,
        error:
          "El seguimiento de la eficacia es atribución del Administrador SGC, que coordina Calidad.",
      };
    }

    const resultado = String(datos.get("resultado") ?? "");
    if (resultado !== "eficaz" && resultado !== "no_eficaz") {
      return { exito: false, error: "Indique si el cambio fue eficaz o no." };
    }

    const observacion = String(datos.get("seguimiento_observacion") ?? "").trim();
    if (observacion.length < 10) {
      return { exito: false, error: "Deje la observación del seguimiento: al menos 10 caracteres." };
    }

    parche.resultado = resultado;
    parche.seguimiento_observacion = observacion;
    parche.fecha_seguimiento = hoy;
    parche.seguido_por = usuario.id;

    if (resultado === "no_eficaz") {
      const decision = String(datos.get("decision") ?? "") as DecisionCambio;
      if (!["ajuste", "reversion", "accion_correctiva"].includes(decision)) {
        return {
          exito: false,
          error: "Si el cambio no fue eficaz, decida entre ajuste, reversión o acción correctiva.",
        };
      }
      parche.decision = decision;
    } else {
      parche.decision = null;
    }
  }

  const { error } = await supabase.from("cambios").update(parche).eq("id", id);
  if (error) return { exito: false, error: `No se pudo actualizar: ${error.message}` };

  // Si la decision fue accion correctiva, la no conformidad se abre de
  // verdad: con su numero, su plazo de cinco dias y su responsable. Una
  // accion correctiva que existe solo como palabra en un campo no aparece
  // en el listado donde Calidad mira lo que esta abierto.
  //
  // El vinculo lo arma la base, en una sola operacion, para que no pueda
  // quedar la NC creada y el cambio sin apuntarla. Es idempotente: cerrar
  // dos veces por un doble clic no abre dos NC.
  if (nuevoEstado === "cerrado" && parche.decision === "accion_correctiva") {
    const { error: errorNc } = await supabase.rpc("generar_no_conformidad_desde_cambio", {
      p_cambio_id: id,
      p_responsable_id: null,
    });

    if (errorNc) {
      // El cambio YA quedo cerrado y eso esta bien: lo que fallo es la
      // derivacion. Se dice, en vez de dar todo por exitoso y que nadie
      // se entere de que la NC no existe.
      revalidatePath("/cambios");
      revalidatePath(`/cambios/${id}`);
      return {
        exito: false,
        error:
          `El cambio quedó cerrado, pero no se pudo abrir la no conformidad: ${errorNc.message}. ` +
          "Avise a TI: el cambio está bien guardado, falta solo la derivación.",
      };
    }

    revalidatePath("/no-conformidades");
  }

  revalidatePath("/cambios");
  revalidatePath(`/cambios/${id}`);
  return { exito: true, mensaje: `${cambio.codigo}: ${nuevoEstado.replace("_", " ")}.` };
}

export async function eliminarCambio(id: string): Promise<ResultadoAccion> {
  const usuario = await requerirUsuario();
  if (usuario.rol !== "administrador_sgc") {
    return { exito: false, error: "Solo el Administrador SGC puede eliminar un cambio." };
  }

  const supabase = crearClienteServidor();
  const { error } = await supabase.from("cambios").delete().eq("id", id);
  if (error) return { exito: false, error: `No se pudo eliminar: ${error.message}` };

  revalidatePath("/cambios");
  return { exito: true, mensaje: "Cambio eliminado." };
}
