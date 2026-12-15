/**
 * Lecturas de los registros firmables, para las páginas y las acciones.
 *
 * NO TIENE "use server": no son acciones, son consultas que reciben el
 * cliente de Supabase con la sesión de la persona, así RLS decide qué ve.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerEncabezado, leerItems, type FirmanteRegistro, type RegistroFirma } from "@/lib/firmas";

export const CAMPOS_REGISTRO_FIRMA =
  "id, numero, tipo, titulo, descripcion, encabezado, items, conclusion, observaciones, " +
  "nc_accion_ids, estado, enviado_en, firmado_en, creado_en";

const CAMPOS_FIRMANTE = "id, orden, rol_firma, nombre, correo, firmado_en, comentario, avisado_en";

export interface RegistroConFirmantes extends RegistroFirma {
  firmantes: FirmanteRegistro[];
}

export function aRegistroFirma(fila: Record<string, unknown>): RegistroFirma {
  return {
    ...(fila as unknown as RegistroFirma),
    encabezado: leerEncabezado(fila.encabezado),
    items: leerItems(fila.items),
    nc_accion_ids: (fila.nc_accion_ids as string[] | null) ?? [],
  };
}

export async function leerRegistrosConFirmantes(
  supabase: SupabaseClient,
  filtro: { ids?: string[] } = {},
): Promise<RegistroConFirmantes[]> {
  let consulta = supabase
    .from("registros_firma")
    .select(`${CAMPOS_REGISTRO_FIRMA}, firmantes:registro_firmantes(${CAMPOS_FIRMANTE})`)
    .order("numero");
  if (filtro.ids) consulta = consulta.in("id", filtro.ids);
  const { data } = await consulta;
  return ((data ?? []) as Record<string, unknown>[]).map((fila) => ({
    ...aRegistroFirma(fila),
    firmantes: ((fila.firmantes as FirmanteRegistro[]) ?? []).sort((a, b) => a.orden - b.orden),
  }));
}

export async function leerRegistroConFirmantes(
  supabase: SupabaseClient,
  id: string,
): Promise<RegistroConFirmantes | null> {
  const [registro] = await leerRegistrosConFirmantes(supabase, { ids: [id] });
  return registro ?? null;
}

/** Las acciones de NC con su código, para mostrar de qué es evidencia cada registro. */
export async function leerAccionesDeNc(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, { codigo: string; descripcion: string; noConformidadId: string }>> {
  const mapa = new Map<string, { codigo: string; descripcion: string; noConformidadId: string }>();
  if (ids.length === 0) return mapa;
  const { data } = await supabase
    .from("nc_acciones")
    .select("id, descripcion, no_conformidad_id, no_conformidad:no_conformidades(codigo)")
    .in("id", ids);
  for (const fila of (data ?? []) as unknown as {
    id: string;
    descripcion: string;
    no_conformidad_id: string;
    no_conformidad: { codigo: string } | null;
  }[]) {
    mapa.set(fila.id, {
      codigo: fila.no_conformidad?.codigo ?? "NC",
      descripcion: fila.descripcion,
      noConformidadId: fila.no_conformidad_id,
    });
  }
  return mapa;
}
