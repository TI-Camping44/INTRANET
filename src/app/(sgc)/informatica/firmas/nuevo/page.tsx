import type { Metadata } from "next";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import {
  FormularioNuevoRegistro,
  type AccionDeNcElegible,
} from "@/app/(sgc)/informatica/firmas/nuevo/formulario-nuevo-registro";
import { requerirModuloEditable } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Nuevo registro para firmar" };
export const dynamic = "force-dynamic";

/**
 * Alta de un registro para firmar. Ofrece como evidencia solo las
 * acciones de no conformidades que no están cerradas: adjuntar evidencia
 * a una NC cerrada no cambia nada.
 */
export default async function PaginaNuevoRegistroFirma() {
  await requerirModuloEditable("informatica");
  const supabase = await crearClienteServidor();

  const { data } = await supabase
    .from("nc_acciones")
    .select("id, descripcion, no_conformidad:no_conformidades(codigo, estado)");
  const acciones: AccionDeNcElegible[] = ((data ?? []) as unknown as {
    id: string;
    descripcion: string;
    no_conformidad: { codigo: string; estado: string } | null;
  }[])
    .filter((fila) => fila.no_conformidad && fila.no_conformidad.estado !== "cerrada")
    .map((fila) => ({
      id: fila.id,
      codigo: fila.no_conformidad?.codigo ?? "NC",
      descripcion: fila.descripcion.length > 140 ? `${fila.descripcion.slice(0, 140)}…` : fila.descripcion,
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <EncabezadoPagina
        titulo="Nuevo registro para firmar"
        descripcion="Arme el control con sus ítems. Al crearlo se abre la ficha, donde se completa y se agrega quién firma. Para un control que se repite, use «Duplicar» en un registro anterior."
      />
      <FormularioNuevoRegistro acciones={acciones} />
    </div>
  );
}
