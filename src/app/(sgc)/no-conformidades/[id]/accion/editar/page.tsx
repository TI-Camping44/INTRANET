import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { Boton } from "@/components/ui/boton";
import {
  FormularioAccion,
  type OpcionNoConformidad,
} from "@/app/(sgc)/no-conformidades/formulario-accion";
import { puedeResponderLaDesviacion, requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Editar acción correctiva" };
export const dynamic = "force-dynamic";

/**
 * Edicion de la accion correctiva, con el mismo formulario del alta.
 *
 * Vivia en `/acciones/<id>/editar`. Desde el 15 de diciembre la accion
 * correctiva es parte de la no conformidad y se entra desde su ficha.
 *
 * Las tareas que ya existen viajan con su id y se actualizan; las que se
 * agregan se insertan y las que se sacan se borran. Por eso una tarea ya
 * ejecutada conserva su estado al editar el texto de otra.
 */
export default async function PaginaEditarAccionCorrectiva({
  params,
}: {
  params: { id: string };
}) {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const [{ data: nc }, { data: filas }, { data: personas }] =
    await Promise.all([
      supabase
        .from("no_conformidades")
        .select(
          // Un literal solo: partirlo en dos con `+` deja a PostgREST sin
          // poder inferir el tipo de la fila y todo vuelve como error.
          "id, codigo, titulo, hay_nc_similares, analisis_horizontal, conclusion_causa_raiz, responsable_id",
        )
        .eq("id", params.id)
        .maybeSingle(),
      supabase
        .from("nc_acciones")
        .select("id, descripcion, descargo, responsable_id, fecha_limite, informados_ids")
        .eq("no_conformidad_id", params.id)
        .order("creado_en"),
      supabase
        .from("usuarios")
        .select("id, nombre_completo")
        .eq("activo", true)
        .order("nombre_completo"),
    ]);

  if (!nc) notFound();

  // EL CONTROL VA DESPUES DE LEER LA DESVIACION, no antes: para saber si
  // Dirección puede corregir esta respuesta hay que saber si es el
  // responsable de esta no conformidad, y eso exige haberla leído.
  if (
    !puedeResponderLaDesviacion(
      usuario,
      (nc as { responsable_id: string | null }).responsable_id,
    )
  ) {
    redirect("/sin-acceso?motivo=permisos");
  }

  const acciones =
    (filas as
      | {
          id: string;
          descripcion: string;
          descargo: string | null;
          responsable_id: string | null;
          fecha_limite: string;
          informados_ids: string[] | null;
        }[]
      | null) ?? [];

  if (acciones.length === 0) redirect(`/no-conformidades/${params.id}/accion/nueva`);

  const opcion: OpcionNoConformidad = { id: nc.id, codigo: nc.codigo, titulo: nc.titulo };

  return (
    <div className="mx-auto max-w-3xl">
      <Boton variante="fantasma" tamano="pequeno" comoHijo className="mb-3 -ml-2">
        <Link href={`/no-conformidades/${params.id}`}>
          <ArrowLeft /> Volver a la no conformidad
        </Link>
      </Boton>

      <EncabezadoPagina
        titulo={`Editar la acción correctiva de ${nc.codigo}`}
        descripcion="Se corrigen el descargo, la causa raíz y las acciones. El estado de ejecución de cada acción no se toca desde acá."
      />

      <FormularioAccion
        noConformidades={[opcion]}
        personas={(personas as { id: string; nombre_completo: string }[] | null) ?? []}
        usuarioActual={usuario.id}
        inicial={{
          noConformidadId: nc.id,
          descargo: acciones.find((accion) => accion.descargo)?.descargo ?? "",
          causaRaiz: nc.conclusion_causa_raiz ?? null,
          hayNcSimilares: (nc as { hay_nc_similares: boolean | null }).hay_nc_similares,
          analisisHorizontal: (nc as { analisis_horizontal: string | null }).analisis_horizontal,
          acciones: acciones.map((accion) => ({
            id: accion.id,
            descripcion: accion.descripcion,
            responsable_id: accion.responsable_id,
            fecha_limite: accion.fecha_limite,
            informados_ids: accion.informados_ids ?? [],
          })),
        }}
      />
    </div>
  );
}
