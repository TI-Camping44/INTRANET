import { redirect } from "next/navigation";

/**
 * «Acciones correctivas» dejó de ser un módulo el 15 de diciembre.
 *
 * LA RUTA SE DEJA Y REDIRIGE, no se borra. Está en el historial de los
 * navegadores, en la bitácora, en los enlaces guardados y en los correos
 * de aviso ya enviados —`botonesDelAviso()` apuntaba acá—, y un 404 no
 * explica nada. Es lo mismo que se hizo con `/administracion/padron`
 * cuando el padrón y los usuarios pasaron a una sola pantalla.
 *
 * Los parámetros de filtro no se arrastran: el listado nuevo vive en
 * `/no-conformidades/acciones` con los mismos filtros, pero reenviar una
 * consulta a medias es peor que abrirlo limpio.
 */
export default function PaginaAccionesRedirige() {
  redirect("/no-conformidades/acciones");
}
