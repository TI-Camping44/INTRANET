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

export const metadata: Metadata = { title: "Cargar la acción correctiva" };
export const dynamic = "force-dynamic";

/**
 * Carga de la acción correctiva de UNA desviación.
 *
 * REEMPLAZA A `/acciones/nueva?nc=<id>`, que vivía en el módulo aparte y
 * empezaba por un desplegable con todas las desviaciones sin responder.
 * Desde el 15 de diciembre la acción correctiva es parte de la no
 * conformidad, así que se entra desde su ficha y la desviación viene
 * dada por la dirección.
 *
 * ESO SE LLEVÓ PUESTO EL SELECTOR Y TODO LO QUE LO RODEABA: el filtro de
 * las abiertas, el corte de «las que ya tienen acción cargada» y el
 * caso de Dirección, que solo veía las suyas. Lo que hacía falta de todo
 * eso queda acá en dos reglas, y las dos miran ESTA desviación: si ya
 * tiene acción cargada se va a la ficha, y quien no puede responderla no
 * entra.
 *
 * LA SEGUNDA RESPUESTA EN PARALELO SIGUE SIENDO EL RIESGO A EVITAR.
 * `responderNoConformidad()` inserta sin mirar si ya hay, así que entrar
 * acá sobre una desviación ya respondida cargaría un segundo descargo y
 * otras acciones sobre la misma desviación. El corte es el mismo de
 * siempre —«¿tiene alguna acción cargada?»— y lleva a la ficha, que es
 * donde se corrige la respuesta.
 */
export default async function PaginaCargarAccionCorrectiva({
  params,
}: {
  params: { id: string };
}) {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const [{ data: consulta }, { data: yaCargadas }, { data: personas }] = await Promise.all([
    supabase
      .from("no_conformidades")
      .select("id, codigo, titulo, responsable_id")
      .eq("id", params.id)
      .maybeSingle(),
    supabase.from("nc_acciones").select("id").eq("no_conformidad_id", params.id).limit(1),
    supabase
      .from("usuarios")
      .select("id, nombre_completo")
      .eq("activo", true)
      .order("nombre_completo"),
  ]);

  const nc = consulta as (OpcionNoConformidad & { responsable_id: string | null }) | null;
  if (!nc) notFound();

  // EL CONTROL VA DESPUES DE LEER LA DESVIACION: para saber si Dirección
  // puede responder ESTA, hay que saber si es su responsable.
  if (!puedeResponderLaDesviacion(usuario, nc.responsable_id)) {
    redirect("/sin-acceso?motivo=permisos");
  }

  if (((yaCargadas as { id: string }[] | null) ?? []).length > 0) {
    redirect(`/no-conformidades/${params.id}`);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Boton variante="fantasma" tamano="pequeno" comoHijo className="mb-3 -ml-2">
        <Link href={`/no-conformidades/${params.id}`}>
          <ArrowLeft /> Volver a la no conformidad
        </Link>
      </Boton>

      <EncabezadoPagina
        titulo={`Acción correctiva de ${nc.codigo}`}
        descripcion="El descargo, la causa raíz y las acciones con su responsable y su plazo. Se carga una vez; después se corrige desde la ficha."
      />

      <FormularioAccion
        noConformidades={[{ id: nc.id, codigo: nc.codigo, titulo: nc.titulo }]}
        personas={(personas as { id: string; nombre_completo: string }[] | null) ?? []}
        usuarioActual={usuario.id}
        noConformidadInicial={nc.id}
      />
    </div>
  );
}
