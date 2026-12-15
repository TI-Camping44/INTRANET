/**
 * Aviso por correo a quien tiene firmas pendientes.
 *
 * Lo usan dos caminos, y por eso vive acá y no en las acciones:
 *   - «Mandar a firmar» y «Reenviar avisos», con la sesión de la persona
 *     y el tope de espera de siempre: el correo nunca demora la pantalla.
 *   - El trabajo de las 11:00, con la clave de servicio y sin tope: ahí
 *     sale lo que no llegó a salir dentro de la petición. Sin este
 *     segundo camino, un aviso que no salió a tiempo quedaba sin salir
 *     hasta que alguien se acordara de tocar «Reenviar avisos», y casi
 *     ningún correo sale dentro de los seis segundos.
 *
 * UN CORREO POR PERSONA, no uno por registro: a un jefe le tocan varios
 * y diez correos iguales seguidos se leen como spam. El correo lleva a
 * «Mis firmas», donde está todo lo suyo. Se marca `avisado_en` solo en
 * lo que de verdad salió.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { enviarCorreo, urlAbsoluta } from "@/lib/correo";

export interface ResultadoAvisos {
  personas: number;
  avisadas: number;
}

export async function avisarFirmasPendientes(
  supabase: SupabaseClient,
  opciones: { excluirCorreo?: string; esperaMaximaMs?: number } = {},
): Promise<ResultadoAvisos> {
  const { data } = await supabase
    .from("registro_firmantes")
    .select("id, correo, nombre, registro:registros_firma!inner(estado)")
    .is("firmado_en", null)
    .is("avisado_en", null)
    .eq("registro.estado", "en_firma");

  const excluir = opciones.excluirCorreo?.toLowerCase();
  const porCorreo = new Map<string, { nombre: string; ids: string[] }>();
  for (const fila of (data ?? []) as unknown as { id: string; correo: string; nombre: string }[]) {
    // A quien manda a firmar no se le avisa: está mirando la pantalla.
    if (excluir && fila.correo === excluir) continue;
    const grupo = porCorreo.get(fila.correo) ?? { nombre: fila.nombre, ids: [] };
    grupo.ids.push(fila.id);
    porCorreo.set(fila.correo, grupo);
  }
  if (porCorreo.size === 0) return { personas: 0, avisadas: 0 };

  const enlace = urlAbsoluta("/mis-firmas");
  const enviados: string[] = [];
  let avisadas = 0;

  const envios = Array.from(porCorreo.entries()).map(async ([correo, grupo]) => {
    const cantidad = grupo.ids.length;
    const ok = await enviarCorreo({
      para: correo,
      asunto:
        cantidad === 1 ? "Tiene un registro para firmar en la Intranet" : `Tiene ${cantidad} registros para firmar en la Intranet`,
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
    if (ok) {
      enviados.push(...grupo.ids);
      avisadas += 1;
    }
  });

  const todos = Promise.allSettled(envios);
  if (opciones.esperaMaximaMs) {
    await Promise.race([todos, new Promise((resolver) => setTimeout(resolver, opciones.esperaMaximaMs))]);
  } else {
    await todos;
  }

  if (enviados.length > 0) {
    await supabase.from("registro_firmantes").update({ avisado_en: new Date().toISOString() }).in("id", enviados);
  }
  return { personas: porCorreo.size, avisadas };
}

export function describirAvisos({ personas, avisadas }: ResultadoAvisos): string {
  if (personas === 0) return "No había avisos por mandar.";
  if (avisadas === personas) return `Se avisó por correo a ${personas} persona(s).`;
  return (
    `Se avisó por correo a ${avisadas} de ${personas} persona(s). ` +
    "Al resto se le reintenta solo a las 8:00, o ahora con «Reenviar avisos pendientes»."
  );
}
