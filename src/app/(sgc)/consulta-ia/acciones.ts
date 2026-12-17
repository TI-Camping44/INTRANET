"use server";

import { requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import type { ConversacionCompleta, ConversacionResumida, ResultadoLecturaConversacion } from "@/lib/consulta-ia";
import type { ResultadoAccion } from "@/lib/tipos";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Una conversación del historial, con todos sus mensajes.
 *
 * La política de `ia_conversaciones` es `usuario_id = auth.uid()`: si el
 * id es de otra persona, la consulta vuelve vacía y acá se lee como «no
 * encontrada». No hace falta un control aparte.
 */
export async function leerConversacion(id: string): Promise<ResultadoLecturaConversacion> {
  await requerirUsuario();
  if (!ES_UUID.test(id)) return { exito: false, error: "No encontramos esa consulta en su historial." };
  const supabase = crearClienteServidor();
  const { data, error } = await supabase
    .from("ia_conversaciones")
    .select("id, titulo, preguntas, actualizado_en, mensajes")
    .eq("id", id)
    .maybeSingle();
  if (error) return { exito: false, error: "No se pudo abrir la consulta. Intente de nuevo." };
  if (!data) return { exito: false, error: "No encontramos esa consulta en su historial." };
  return { exito: true, conversacion: data as ConversacionCompleta };
}

/** La lista del historial, para refrescarla sin recargar la página. */
export async function listarConversaciones(): Promise<ConversacionResumida[]> {
  await requerirUsuario();
  const supabase = crearClienteServidor();
  const { data } = await supabase
    .from("ia_conversaciones")
    .select("id, titulo, preguntas, actualizado_en")
    .order("actualizado_en", { ascending: false })
    .limit(300);
  return (data as ConversacionResumida[] | null) ?? [];
}

/**
 * Borra una conversación propia.
 *
 * Se pide la fila borrada de vuelta: con RLS en contra PostgREST devuelve
 * cero filas y no un error, y sin esto una conversación ajena «se
 * borraría» en pantalla y seguiría en la base.
 */
export async function borrarConversacion(id: string): Promise<ResultadoAccion> {
  await requerirUsuario();
  if (!ES_UUID.test(id)) return { exito: false, error: "No encontramos esa consulta en su historial." };
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.from("ia_conversaciones").delete().eq("id", id).select("id");
  if (error) return { exito: false, error: "No se pudo borrar la consulta. Intente de nuevo." };
  if (!data?.length) return { exito: false, error: "No encontramos esa consulta en su historial." };
  return { exito: true, mensaje: "Consulta borrada de su historial." };
}
