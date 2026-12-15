import { redirect } from "next/navigation";

/** La edición de la acción correctiva se mudó bajo su no conformidad. */
export default function PaginaEditarAccionRedirige({ params }: { params: { id: string } }) {
  redirect(`/no-conformidades/${params.id}/accion/editar`);
}
