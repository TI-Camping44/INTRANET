"use server";

import { revalidatePath } from "next/cache";

import { LARGO_MAXIMO_COMENTARIO_FIRMA } from "@/lib/firmas";
import { requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import type { ResultadoAccion } from "@/lib/tipos";

/**
 * Firma un registro con la cuenta de la sesión.
 *
 * No hay permiso de escritura sobre la tabla: la firma pasa por
 * `firmar_registro()`, que comprueba en la base que el correo de la
 * sesión tenga una firma pendiente en ese registro y que el registro
 * esté esperando firmas. Cuando firma el último, el registro queda
 * firmado solo.
 */
export async function firmarRegistro(registroId: string, datos: FormData): Promise<ResultadoAccion> {
  await requerirUsuario();
  const comentario = String(datos.get("comentario") ?? "").trim().slice(0, LARGO_MAXIMO_COMENTARIO_FIRMA);

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("firmar_registro", {
    p_registro_id: registroId,
    p_comentario: comentario || null,
  });

  if (error) {
    // Los mensajes de la función ya están escritos para la persona.
    return { exito: false, error: error.message || "No se pudo registrar la firma. Intente de nuevo." };
  }

  const resultado = data as { completo?: boolean; faltan?: number } | null;
  revalidatePath("/mis-firmas");
  revalidatePath(`/mis-firmas/${registroId}`);
  revalidatePath("/informatica/firmas");
  revalidatePath(`/informatica/firmas/${registroId}`);
  return {
    exito: true,
    mensaje: resultado?.completo
      ? "Firma registrada. El registro quedó firmado por todos."
      : `Firma registrada. Faltan ${resultado?.faltan ?? "otras"} firma(s).`,
  };
}
