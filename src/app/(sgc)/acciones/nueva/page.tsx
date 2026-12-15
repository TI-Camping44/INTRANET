import { redirect } from "next/navigation";

/**
 * El alta de la acción correctiva se mudó bajo su no conformidad.
 *
 * ESTA ES LA REDIRECCION QUE MAS IMPORTA: los correos de «desviación sin
 * responder» ya enviados traen un botón a `/acciones/nueva?nc=<id>`, y
 * el reenvío de las 11:00 lee el `enlace` guardado en `notificaciones`.
 * Sin esto, quien abre un correo de ayer se encuentra con un 404.
 *
 * Sin `?nc=` no hay desviación que cargar —el selector de todas dejó de
 * existir— así que se cae al listado, que es desde donde se elige.
 */
export default function PaginaNuevaAccionRedirige({
  searchParams,
}: {
  searchParams: { nc?: string };
}) {
  redirect(
    searchParams.nc ? `/no-conformidades/${searchParams.nc}/accion/nueva` : "/no-conformidades",
  );
}
