import { History } from "lucide-react";

import { Tarjeta, TarjetaCabecera, TarjetaContenido, TarjetaTitulo } from "@/components/ui/tarjeta";
import { ETIQUETAS_ESTADO_REGISTRO, esEstadoRegistro } from "@/lib/firmas";
import { formatearFechaHora } from "@/lib/formato";
import type { RegistroBitacora } from "@/lib/tipos";
import type { SupabaseClient } from "@supabase/supabase-js";

interface Evento {
  cuando: string;
  quien: string;
  que: string;
}

/** Campos que se tocan solos y no dicen nada a quien audita. */
const CAMPOS_SIN_INTERES = new Set(["actualizado_en", "enviado_en", "firmado_en"]);

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor : "";
}

function estado(valor: unknown): string {
  const crudo = texto(valor);
  return esEstadoRegistro(crudo) ? ETIQUETAS_ESTADO_REGISTRO[crudo] : crudo || "—";
}

/**
 * Traduce un renglón de la bitácora a una frase que se lee sin saber
 * qué es una tabla. Devuelve null para lo que no aporta (un cambio que
 * solo tocó la fecha de actualización).
 */
function describir(fila: RegistroBitacora): string | null {
  const antes = fila.valores_anteriores ?? {};
  const despues = fila.valores_nuevos ?? {};
  const campos = (fila.campos_modificados ?? []).filter((campo) => !CAMPOS_SIN_INTERES.has(campo));

  if (fila.tabla === "registros_firma") {
    if (fila.accion === "creacion") return "Creó el registro.";
    if (fila.accion === "eliminacion") return "Eliminó el registro.";
    if (campos.includes("estado")) return `Cambió el estado: ${estado(antes.estado)} → ${estado(despues.estado)}.`;
    if (campos.length === 0) return null;
    const partes: string[] = [];
    if (campos.includes("items")) partes.push("las respuestas de los ítems");
    if (campos.includes("conclusion")) partes.push("el resultado del control");
    if (campos.includes("observaciones")) partes.push("las observaciones");
    if (campos.includes("titulo") || campos.includes("descripcion") || campos.includes("encabezado")) {
      partes.push("los datos del registro");
    }
    if (campos.includes("nc_accion_ids")) partes.push("las NC de las que es evidencia");
    return partes.length > 0 ? `Completó o corrigió ${partes.join(", ")}.` : null;
  }

  // registro_firmantes
  const nombre = texto(despues.nombre) || texto(antes.nombre) || "un firmante";
  const rol = texto(despues.rol_firma) || texto(antes.rol_firma);
  if (fila.accion === "creacion") return `Puso a ${nombre}${rol ? ` (${rol})` : ""} como firmante.`;
  if (fila.accion === "eliminacion") return `Quitó a ${nombre} de los firmantes.`;
  if (despues.firmado_en && !antes.firmado_en) {
    const comentario = texto(despues.comentario);
    return `${nombre} firmó electrónicamente${comentario ? ` con el comentario «${comentario}»` : ""}.`;
  }
  if (despues.avisado_en && despues.avisado_en !== antes.avisado_en) return `Se le avisó por correo a ${nombre}.`;
  return null;
}

/**
 * Historial del registro, para quien audita: qué se hizo, quién y
 * cuándo. Sale de la bitácora —la escriben disparadores de la base, así
 * que ningún camino de la aplicación la puede evitar— y por eso solo lo
 * ven los roles que pueden leerla.
 */
export async function HistorialRegistro({ supabase, registroId }: { supabase: SupabaseClient; registroId: string }) {
  const [delRegistro, deFirmantes] = await Promise.all([
    supabase
      .from("bitacora")
      .select("*")
      .eq("tabla", "registros_firma")
      .eq("registro_id", registroId)
      .order("creado_en", { ascending: true }),
    supabase
      .from("bitacora")
      .select("*")
      .eq("tabla", "registro_firmantes")
      .or(`valores_nuevos->>registro_id.eq.${registroId},valores_anteriores->>registro_id.eq.${registroId}`)
      .order("creado_en", { ascending: true }),
  ]);

  const filas = [
    ...((delRegistro.data ?? []) as RegistroBitacora[]),
    ...((deFirmantes.data ?? []) as RegistroBitacora[]),
  ].sort((a, b) => a.creado_en.localeCompare(b.creado_en) || a.id - b.id);

  const eventos: Evento[] = filas.flatMap((fila) => {
    const que = describir(fila);
    return que ? [{ cuando: fila.creado_en, quien: fila.usuario_correo ?? "Carga del sistema", que }] : [];
  });

  return (
    <Tarjeta>
      <TarjetaCabecera>
        <TarjetaTitulo className="flex items-center gap-1.5 text-sm">
          <History className="size-4" aria-hidden /> Historial
        </TarjetaTitulo>
      </TarjetaCabecera>
      <TarjetaContenido>
        {eventos.length === 0 ? (
          <p className="text-xs text-atenuado-contraste">Todavía no hay movimientos registrados.</p>
        ) : (
          <ol className="space-y-2 border-l border-borde pl-3">
            {eventos.map((evento, indice) => (
              <li key={`${evento.cuando}-${indice}`} className="text-xs">
                <p className="break-words">{evento.que}</p>
                <p className="text-[11px] text-atenuado-contraste">
                  {formatearFechaHora(evento.cuando)} · <span className="break-all">{evento.quien}</span>
                </p>
              </li>
            ))}
          </ol>
        )}
      </TarjetaContenido>
    </Tarjeta>
  );
}
