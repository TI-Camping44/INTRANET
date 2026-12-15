import { redirect } from "next/navigation";

/**
 * La acción correctiva ahora vive dentro de su no conformidad.
 *
 * `/acciones/<id>` LLEVABA EL ID DE LA NO CONFORMIDAD, no uno propio
 * —«la acción correctiva» es una sola cosa aunque viva repartida en tres
 * tablas—, así que la redirección es directa y no pierde a nadie.
 */
export default function PaginaAccionRedirige({ params }: { params: { id: string } }) {
  redirect(`/no-conformidades/${params.id}`);
}
