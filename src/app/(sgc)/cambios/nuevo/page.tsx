import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { FormularioCambio } from "@/app/(sgc)/cambios/formulario-cambio";
import { puedeGestionar, requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Nuevo cambio" };
export const dynamic = "force-dynamic";

export default async function PaginaNuevoCambio() {
  const usuario = await requerirUsuario();
  if (!puedeGestionar(usuario)) redirect("/sin-acceso?motivo=permisos");

  // La consulta de procesos salio con el campo «Proceso afectado», el
  // 14 de diciembre: era lo unico que la usaba.
  const supabase = crearClienteServidor();
  const { data: personas } = await supabase
    .from("usuarios")
    .select("id, nombre_completo")
    .eq("activo", true)
    .order("nombre_completo");

  return (
    <div className="mx-auto max-w-4xl">
      <EncabezadoPagina
        titulo="Nuevo cambio significativo"
        descripcion="Queda en borrador. Para que avance hay que enviarlo a aprobación, y aprobarlo es atribución de Dirección o del Administrador SGC."
      />
      <FormularioCambio
        personas={(personas as { id: string; nombre_completo: string }[] | null) ?? []}
      />
    </div>
  );
}
