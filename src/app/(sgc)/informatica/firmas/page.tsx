import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileSignature, Plus } from "lucide-react";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { Boton } from "@/components/ui/boton";
import { EstadoVacio } from "@/components/ui/estado-vacio";
import { Insignia } from "@/components/ui/insignia";
import { Tarjeta, TarjetaContenido, TarjetaDescripcion, TarjetaTitulo } from "@/components/ui/tarjeta";
import { VARIANTE_ESTADO_REGISTRO } from "@/app/(sgc)/mis-firmas/vista-registro";
import { BotonAdjuntarEvidencia, BotonEnviarGrupo, BotonReenviarAvisos } from "@/app/(sgc)/informatica/firmas/botones-lote";
import {
  ETIQUETAS_ESTADO_REGISTRO,
  ETIQUETAS_TIPO_REGISTRO,
  avanceDeItems,
  codigoRegistro,
} from "@/lib/firmas";
import { leerAccionesDeNc, leerRegistrosConFirmantes, type RegistroConFirmantes } from "@/lib/firmas-servidor";
import { obtenerPermisos, requerirModulo } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Registros para firmar" };
export const dynamic = "force-dynamic";

const SIN_ACCION = "sin-accion";

/**
 * Los controles e informes de TI que antes se imprimían para firmar.
 *
 * Se agrupan POR ACCIÓN DE NO CONFORMIDAD porque esa es la pregunta que
 * hay que contestar: ¿qué le falta a cada acción para cerrarse? Cada
 * grupo dice cuántos están firmados, manda a firmar los borradores
 * completos de una vez y arma el PDF de evidencia con lo firmado.
 */
export default async function PaginaFirmas() {
  await requerirModulo("informatica");
  const permisos = await obtenerPermisos();
  const puedeEditar = permisos.informatica.editar;
  const supabase = await crearClienteServidor();

  const registros = await leerRegistrosConFirmantes(supabase);
  const vigentes = registros.filter((registro) => registro.estado !== "anulado");
  const acciones = await leerAccionesDeNc(supabase, Array.from(new Set(vigentes.flatMap((registro) => registro.nc_accion_ids))));

  const grupos = new Map<string, RegistroConFirmantes[]>();
  for (const registro of vigentes) {
    const claves = registro.nc_accion_ids.length > 0 ? registro.nc_accion_ids : [SIN_ACCION];
    for (const clave of claves) {
      grupos.set(clave, [...(grupos.get(clave) ?? []), registro]);
    }
  }
  const ordenados = Array.from(grupos.entries()).sort(([a], [b]) => {
    const codigoA = acciones.get(a)?.codigo ?? "ZZZ";
    const codigoB = acciones.get(b)?.codigo ?? "ZZZ";
    return codigoA.localeCompare(codigoB) || a.localeCompare(b);
  });

  const cuenta = (estado: string) => vigentes.filter((registro) => registro.estado === estado).length;
  const firmasPendientes = vigentes
    .filter((registro) => registro.estado === "en_firma")
    .reduce((total, registro) => total + registro.firmantes.filter((firmante) => !firmante.firmado_en).length, 0);

  return (
    <div className="space-y-4">
      <EncabezadoPagina
        titulo="Registros para firmar"
        descripcion="Controles, relevamientos y actas de TI que se completan y se firman en la Intranet, sin imprimir. Lo firmado se adjunta como evidencia a la acción de la no conformidad."
        acciones={
          puedeEditar ? (
            <div className="flex flex-wrap gap-2">
              <BotonReenviarAvisos />
              <Boton comoHijo tamano="pequeno">
                <Link href="/informatica/firmas/nuevo">
                  <Plus aria-hidden /> Nuevo registro
                </Link>
              </Boton>
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { etiqueta: "Borradores", valor: cuenta("borrador") },
          { etiqueta: "En firma", valor: cuenta("en_firma") },
          { etiqueta: "Firmados", valor: cuenta("firmado") },
          { etiqueta: "Firmas pendientes", valor: firmasPendientes },
        ].map((dato) => (
          <Tarjeta key={dato.etiqueta}>
            <TarjetaContenido className="p-3">
              <p className="text-[11px] text-atenuado-contraste">{dato.etiqueta}</p>
              <p className="tabular text-xl font-semibold">{dato.valor}</p>
            </TarjetaContenido>
          </Tarjeta>
        ))}
      </div>

      {ordenados.length === 0 ? (
        <EstadoVacio titulo="Todavía no hay registros" descripcion="Los registros de control se cargan desde TI." />
      ) : (
        ordenados.map(([clave, lista]) => {
          const accion = acciones.get(clave);
          const firmados = lista.filter((registro) => registro.estado === "firmado").length;
          const listos = lista.filter(
            (registro) =>
              registro.estado === "borrador" &&
              registro.conclusion &&
              avanceDeItems(registro.items).respondidos === avanceDeItems(registro.items).total,
          );
          return (
            <Tarjeta key={clave}>
              <div className="flex flex-col gap-2 border-b border-borde p-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <TarjetaTitulo className="text-sm">
                    {accion ? (
                      <Link href={`/no-conformidades/${accion.noConformidadId}`} className="hover:underline">
                        {accion.codigo}
                      </Link>
                    ) : (
                      "Sin acción de NC"
                    )}{" "}
                    <span className="font-normal text-atenuado-contraste">
                      · {firmados} de {lista.length} firmados
                    </span>
                  </TarjetaTitulo>
                  {accion ? (
                    <TarjetaDescripcion className="mt-0.5 line-clamp-2 text-xs">{accion.descripcion}</TarjetaDescripcion>
                  ) : null}
                </div>
                {puedeEditar ? (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <BotonEnviarGrupo ids={listos.map((registro) => registro.id)} cantidad={listos.length} />
                    {accion ? <BotonAdjuntarEvidencia accionId={clave} firmados={firmados} /> : null}
                  </div>
                ) : null}
              </div>
              <ul className="divide-y divide-borde">
                {lista.map((registro) => {
                  const avance = avanceDeItems(registro.items);
                  const firmasHechas = registro.firmantes.filter((firmante) => firmante.firmado_en).length;
                  return (
                    <li key={`${clave}-${registro.id}`}>
                      <Link
                        href={`/informatica/firmas/${registro.id}`}
                        className="flex items-center gap-2.5 px-3 py-2.5 text-xs hover:bg-acento sm:gap-3"
                      >
                        <FileSignature className="size-4 shrink-0 text-atenuado-contraste" aria-hidden />
                        {/* En el celular el título salta de línea en vez de cortarse: lo que
                            distingue un registro de otro —el sector, la persona— está al final. */}
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-medium sm:truncate">{registro.titulo}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-atenuado-contraste">
                            <span className="tabular">{codigoRegistro(registro.numero)}</span>
                            <span className="hidden sm:inline">· {ETIQUETAS_TIPO_REGISTRO[registro.tipo]}</span>
                            <span>· ítems {avance.respondidos}/{avance.total}</span>
                            <span>· firmas {firmasHechas}/{registro.firmantes.length}</span>
                            <Insignia variante={VARIANTE_ESTADO_REGISTRO[registro.estado]} className="sm:hidden">
                              {ETIQUETAS_ESTADO_REGISTRO[registro.estado]}
                            </Insignia>
                          </p>
                        </div>
                        <Insignia variante={VARIANTE_ESTADO_REGISTRO[registro.estado]} className="hidden sm:inline-flex">
                          {ETIQUETAS_ESTADO_REGISTRO[registro.estado]}
                        </Insignia>
                        <ChevronRight className="size-4 shrink-0 text-atenuado-contraste" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Tarjeta>
          );
        })
      )}
    </div>
  );
}
