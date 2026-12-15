import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, TriangleAlert } from "lucide-react";
import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import {
  InsigniaDemostracion,
  InsigniaSeveridad,
} from "@/components/comunes/insignias-estado";
import { EliminarNoConformidad } from "@/app/(sgc)/no-conformidades/[id]/eliminar-no-conformidad";
import { LineaEstados } from "@/app/(sgc)/no-conformidades/[id]/linea-estados";
import {
  PanelAdjuntos,
  type AdjuntoDeNoConformidad,
} from "@/app/(sgc)/no-conformidades/[id]/panel-adjuntos";
import { EliminarRespuesta } from "@/app/(sgc)/no-conformidades/[id]/eliminar-respuesta";
import {
  CierreEficacia,
  PanelAcciones,
  type EvidenciaDeTarea,
  type TareaPlan,
} from "@/app/(sgc)/no-conformidades/[id]/panel-acciones";
import { EstadoVacio } from "@/components/ui/estado-vacio";
import { Boton } from "@/components/ui/boton";
import { Insignia } from "@/components/ui/insignia";
import {
  Tarjeta,
  TarjetaCabecera,
  TarjetaContenido,
  TarjetaTitulo,
} from "@/components/ui/tarjeta";
import { NombreDeEmpresa } from "@/components/comunes/marca-empresa";
import {
  esResponsableDelProceso,
  esSoloLectura,
  puedeGestionar,
  puedeResponderLaDesviacion,
  puedeSubirEvidenciaDeAccion,
  requerirUsuario,
} from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { DEPARTAMENTOS, ETIQUETAS_ORIGEN_NC } from "@/lib/constantes";
import { formatearFecha } from "@/lib/formato";
import {
  CLASES_TEXTO_PASO_NC,
  estaCerrada,
  estaVencida,
  pasoDeNoConformidad,
  textoDePlazo,
} from "@/lib/no-conformidades";
import { estaEjecutada } from "@/lib/acciones";
import { cn } from "@/lib/utilidades";
import type {
  Departamento,
  EstadoNoConformidad,
  NcPorque,
  OrigenNoConformidad,
  ResultadoEficacia,
  SeveridadNoConformidad,
} from "@/lib/tipos";

export const dynamic = "force-dynamic";

interface ResumenNoConformidad {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  consecuencias: string | null;
  origen: OrigenNoConformidad;
  severidad: SeveridadNoConformidad;
  estado: EstadoNoConformidad;
  cierre_en_plazo: boolean | null;
  eficacia: ResultadoEficacia;
  observacion_eficacia: string | null;
  conclusion_causa_raiz: string | null;
  area: Departamento | null;
  hay_nc_similares: boolean | null;
  analisis_horizontal: string | null;
  correccion_inmediata: string | null;
  propuestas_mejora: string[] | null;
  fecha_deteccion: string;
  fecha_limite_cierre: string | null;
  fecha_cierre: string | null;
  es_demostracion: boolean;
  detectado_por: string | null;
  responsable_id: string | null;
  proceso_id: string | null;
  procesos: { nombre: string } | null;
  empresa_afectada: { razon_social: string } | null;
  responsable: { nombre_completo: string } | null;
  detector: { nombre_completo: string } | null;
}

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const supabase = crearClienteServidor();
  const { data } = await supabase
    .from("no_conformidades")
    .select("codigo, titulo")
    .eq("id", params.id)
    .maybeSingle();

  return { title: data ? `${data.codigo} · ${data.titulo}` : "No conformidad" };
}

/**
 * El resumen de la no conformidad.
 *
 * Reemplaza a la ficha anterior, que mostraba en una sola pantalla el
 * análisis de causa raíz, el plan de acción, el control de eficacia y la
 * trazabilidad. Calidad pidió dejar solo lo que se cargó al registrarla:
 * la pantalla se abre para saber qué pasó y en qué anda, no para
 * trabajar la desviación.
 *
 * EL 15 DE DICIEMBRE LA ACCION CORRECTIVA VOLVIO ADENTRO. El módulo
 * aparte dejó de existir: lo pidió Calidad, y lo que valía de la
 * revisión del 23 —que la ficha no sea un formulario— se mantiene. Lo
 * que vuelve abajo es el REGISTRO de la acción correctiva —cierre y
 * eficacia, descargo, causa raíz y las acciones con su evidencia—, no
 * el formulario: cargarla y corregirla siguen siendo dos pantallas
 * propias, `accion/nueva` y `accion/editar`.
 *
 * NO HIZO FALTA MOVER UN SOLO REGISTRO: la acción correctiva ya colgaba
 * de la no conformidad. `/acciones/<id>` usaba el id de la NC, no uno
 * propio, y el descargo, la causa raíz, las tareas y la evidencia viven
 * en `no_conformidades`, `nc_acciones`, `nc_porques` y `adjuntos`. Lo
 * que se movió son las pantallas.
 */
export default async function PaginaNoConformidad({ params }: { params: { id: string } }) {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();

  const { data: consulta } = await supabase
    .from("no_conformidades")
    .select(
      "id, codigo, titulo, descripcion, consecuencias, origen, severidad, estado, "
        + "cierre_en_plazo, eficacia, observacion_eficacia, conclusion_causa_raiz, " +
        "area, hay_nc_similares, analisis_horizontal, " +
        "correccion_inmediata, propuestas_mejora, fecha_deteccion, fecha_limite_cierre, " +
        "fecha_cierre, es_demostracion, detectado_por, responsable_id, proceso_id, " +
        "procesos:proceso_id (nombre), empresa_afectada:empresa_afectada_id (razon_social), " +
        "responsable:responsable_id (nombre_completo), detector:detectado_por (nombre_completo)",
    )
    .eq("id", params.id)
    .maybeSingle();

  const nc = consulta as unknown as ResumenNoConformidad | null;
  if (!nc) notFound();

  // LA ACCION CORRECTIVA ENTERA, no solo cuántas hay: desde el 15 de
  // diciembre se dibuja al pie de esta misma ficha.
  const [{ data: acciones }, { data: archivos }, { data: porques }] = await Promise.all([
    supabase
      .from("nc_acciones")
      .select(
        "id, descripcion, descargo, estado, ejecucion_en_plazo, fecha_limite, " +
          "fecha_ejecucion, creado_en, informados_ids, " +
          "responsable:responsable_id (nombre_completo)",
      )
      .eq("no_conformidad_id", params.id)
      .order("creado_en"),
    // Los archivos de la desviacion. Lo que se lee es la fila, no el
    // archivo: el enlace se firma en /adjuntos/[id], al hacer clic.
    supabase
      .from("adjuntos")
      .select(
        "id, nombre_archivo, tamano_bytes, descripcion, creado_en, " +
          "autor:subido_por (nombre_completo)",
      )
      .eq("entidad", "no_conformidades")
      .eq("entidad_id", params.id)
      .order("creado_en"),
    // LA CADENA DE LOS CINCO PORQUES SOLO SE DIBUJA DONDE EXISTE. Salió
    // del formulario el 4 de noviembre, pero seis no conformidades la
    // tienen cargada y es parte de su registro.
    supabase.from("nc_porques").select("*").eq("no_conformidad_id", params.id).order("orden"),
  ]);

  const adjuntos = (archivos as unknown as AdjuntoDeNoConformidad[] | null) ?? [];
  const cadena = (porques as NcPorque[] | null) ?? [];
  const vinculadas =
    (acciones as unknown as
      | (TareaPlan & { descargo: string | null; informados_ids: string[] | null })[]
      | null) ?? [];

  // La evidencia de cada tarea, en UNA consulta para todas, repartida
  // por `entidad_id`. Va después y no en el lote de arriba porque
  // necesita los ids que ese lote trae.
  const { data: evidencias } = vinculadas.length
    ? await supabase
        .from("adjuntos")
        .select("id, entidad_id, nombre_archivo, tamano_bytes, descripcion, subido_por")
        .eq("entidad", "nc_acciones")
        .in(
          "entidad_id",
          vinculadas.map((tarea) => tarea.id),
        )
        .order("creado_en")
    : { data: null };

  const porTarea = new Map<string, EvidenciaDeTarea[]>();
  for (const adjunto of (evidencias as (EvidenciaDeTarea & { entidad_id: string })[] | null) ?? []) {
    const lista = porTarea.get(adjunto.entidad_id) ?? [];
    lista.push(adjunto);
    porTarea.set(adjunto.entidad_id, lista);
  }

  // LOS NOMBRES DE LOS INFORMADOS SE BUSCAN APARTE: `informados_ids` es
  // un arreglo de uuid y PostgREST no sabe unirlo con `usuarios`. Se
  // junta todo lo del plan y se resuelve en una sola consulta.
  const idsInformados = Array.from(
    new Set(vinculadas.flatMap((tarea) => tarea.informados_ids ?? [])),
  );

  const { data: gente } = idsInformados.length
    ? await supabase.from("usuarios").select("id, nombre_completo").in("id", idsInformados)
    : { data: null };

  const nombrePorId = new Map(
    ((gente as { id: string; nombre_completo: string }[] | null) ?? []).map((persona) => [
      persona.id,
      persona.nombre_completo,
    ]),
  );

  const tareas = vinculadas.map((tarea) => ({
    ...tarea,
    adjuntos: porTarea.get(tarea.id) ?? [],
    // Un id que ya no resuelve se saltea: la persona pudo haberse dado
    // de baja, y un uuid crudo en pantalla no le dice nada a nadie.
    informados: (tarea.informados_ids ?? [])
      .map((id) => nombrePorId.get(id))
      .filter((nombre): nombre is string => Boolean(nombre)),
  }));

  // El descargo es el mismo en todas las filas: se escribe en todas
  // porque es de la persona y de la desviación, no de cada tarea.
  const descargo = tareas.find((tarea) => tarea.descargo)?.descargo ?? null;
  const faltan = tareas.filter((tarea) => !estaEjecutada(tarea.estado)).length;

  const paso = pasoDeNoConformidad(nc.estado, nc.cierre_en_plazo);
  const cerrada = estaCerrada(nc.estado);
  const plazo = textoDePlazo(nc.fecha_deteccion, nc.fecha_cierre, cerrada);
  const vencida = estaVencida(nc.fecha_deteccion, cerrada);

  const esCalidad = usuario.rol === "administrador_sgc";
  const gestiona =
    esCalidad ||
    nc.detectado_por === usuario.id ||
    nc.responsable_id === usuario.id ||
    (puedeGestionar(usuario) && (await esResponsableDelProceso(usuario, nc.proceso_id)));
  const puedeEditar = gestiona && !esSoloLectura(usuario);

  // CARGAR LA RESPUESTA ES OTRO PERMISO QUE EDITAR LA DESVIACION.
  // Dirección no puede tocar el título, el área ni la severidad —eso es
  // de Calidad—, pero sí carga la acción correctiva de la desviación que
  // tiene a su cargo.
  const puedeResponder = puedeResponderLaDesviacion(usuario, nc.responsable_id);

  return (
    <div className="mx-auto max-w-4xl">
      <Boton variante="fantasma" tamano="pequeno" comoHijo className="mb-3 -ml-2">
        <Link href="/no-conformidades">
          <ArrowLeft /> Volver al listado
        </Link>
      </Boton>

      <EncabezadoPagina
        titulo={nc.titulo}
        acciones={
          puedeEditar ? (
            <>
              <Boton variante="contorno" tamano="pequeno" comoHijo>
                <Link href={`/no-conformidades/${nc.id}/editar`}>
                  <Pencil /> Editar No Conformidad
                </Link>
              </Boton>
              {esCalidad ? (
                <EliminarNoConformidad noConformidadId={nc.id} codigo={nc.codigo} />
              ) : null}
            </>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Insignia variante="primaria" className="tabular text-xs">
          {nc.codigo}
        </Insignia>
        <InsigniaSeveridad severidad={nc.severidad} />
        <Insignia variante="contorno">{ETIQUETAS_ORIGEN_NC[nc.origen]}</Insignia>
        {nc.es_demostracion ? <InsigniaDemostracion /> : null}
      </div>

      <div className="space-y-4">
        <Tarjeta>
          <TarjetaCabecera className="flex-row items-center justify-between gap-3 space-y-0">
            <TarjetaTitulo>Estado</TarjetaTitulo>
            {/* El indicador de plazo va pegado al estado, como pidió
                Calidad: el estado dice en qué anda y el plazo dice si
                llega. Uno sin el otro no alcanza para decidir nada. */}
            <span
              className={cn(
                "text-xs font-medium",
                vencida ? "text-semaforo-critico" : CLASES_TEXTO_PASO_NC[paso],
              )}
            >
              {plazo}
            </span>
          </TarjetaCabecera>
          <TarjetaContenido>
            <LineaEstados
              noConformidadId={nc.id}
              paso={paso}
              puedeCerrar={puedeEditar}
              tieneAccion={vinculadas.length > 0}
              fechaCierre={nc.fecha_cierre}
            />
          </TarjetaContenido>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera>
            <TarjetaTitulo>Descripción de la No Conformidad</TarjetaTitulo>
          </TarjetaCabecera>
          <TarjetaContenido className="space-y-3">
            <p className="whitespace-pre-line text-xs leading-relaxed">{nc.descripcion}</p>

            {/* Las anteriores a este campo no lo tienen y no se les
                inventa: simplemente no aparece. */}
            {nc.consecuencias ? (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-atenuado-contraste">
                  Consecuencias/Impacto de los eventos que ocasiona
                </p>
                <p className="mt-0.5 whitespace-pre-line text-xs leading-relaxed">
                  {nc.consecuencias}
                </p>
              </div>
            ) : null}

            {nc.hay_nc_similares !== null ? (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-atenuado-contraste">
                  ¿Existen no conformidades similares o que puedan ocurrir?
                </p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  {nc.hay_nc_similares ? "Sí" : "No"}
                </p>
                {nc.analisis_horizontal ? (
                  <p className="mt-1 whitespace-pre-line text-xs leading-relaxed">
                    {nc.analisis_horizontal}
                  </p>
                ) : null}
              </div>
            ) : null}

            {nc.correccion_inmediata ? (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-atenuado-contraste">
                  Corrección inmediata aplicada
                </p>
                <p className="mt-0.5 whitespace-pre-line text-xs leading-relaxed">
                  {nc.correccion_inmediata}
                </p>
              </div>
            ) : null}

            {nc.propuestas_mejora?.length ? (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-atenuado-contraste">
                  {nc.propuestas_mejora.length === 1
                    ? "Propuesta de mejora"
                    : "Propuestas de mejora"}
                </p>
                <ul className="mt-1 space-y-1">
                  {nc.propuestas_mejora.map((propuesta, indice) => (
                    <li
                      key={indice}
                      className="flex gap-2 whitespace-pre-line text-xs leading-relaxed"
                    >
                      <span className="tabular text-atenuado-contraste">{indice + 1}.</span>
                      <span>{propuesta}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </TarjetaContenido>
        </Tarjeta>

        <PanelAdjuntos
          noConformidadId={nc.id}
          adjuntos={adjuntos}
          puedeQuitar={puedeEditar}
        />

        <Tarjeta>
          <TarjetaCabecera>
            <TarjetaTitulo>Datos del registro</TarjetaTitulo>
          </TarjetaCabecera>
          <TarjetaContenido>
            <dl className="grid gap-x-8 gap-y-2.5 text-xs sm:grid-cols-2">
              <Dato etiqueta="Departamento" valor={nc.area ? DEPARTAMENTOS[nc.area] : "—"} />
              <Dato
                etiqueta="Empresa"
                valor={<NombreDeEmpresa nombre={nc.empresa_afectada?.razon_social} />}
              />
              <Dato etiqueta="Proceso" valor={nc.procesos?.nombre ?? "—"} />
              <Dato etiqueta="Detectada por" valor={nc.detector?.nombre_completo ?? "—"} />
              <Dato
                etiqueta="Responsable de la AC"
                valor={nc.responsable?.nombre_completo ?? "Sin asignar"}
              />
              <Dato etiqueta="Apertura" valor={formatearFecha(nc.fecha_deteccion)} />
              <Dato
                etiqueta="Límite de cierre"
                valor={formatearFecha(nc.fecha_limite_cierre)}
              />
              <Dato etiqueta="Cierre" valor={formatearFecha(nc.fecha_cierre)} />
            </dl>
          </TarjetaContenido>
        </Tarjeta>

        {/* ===================================================== */}
        {/* LA ACCION CORRECTIVA, ADENTRO DE LA DESVIACION         */}
        {/* ===================================================== */}
        {/* Hasta el 15 de diciembre acá había una tarjeta con la cuenta
            de acciones vinculadas y un botón «Ver la acción correctiva»
            que llevaba a `/acciones/<id>`. Calidad pidió que el módulo
            aparte deje de existir y que esto viva dentro de cada no
            conformidad, así que lo que antes era el enlace es ahora el
            contenido.

            EL ORDEN ES EL DE LA PANTALLA QUE REEMPLAZA: cierre y
            eficacia, descargo, causa raíz y acciones planificadas. Se
            respetó a propósito —la gente de Calidad ya sabe dónde mirar
            cada cosa— y porque el cierre arriba es lo que se va a
            buscar cuando la desviación está por cerrarse. */}
        <div className="border-t border-borde pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Acción correctiva</h2>
            {/* Los dos botones salen de la pantalla vieja y mantienen su
                texto. No se dibujan sin acción cargada: ahí lo que
                corresponde es el estado vacío de abajo. */}
            {puedeResponder && tareas.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Boton variante="contorno" tamano="pequeno" comoHijo>
                  <Link href={`/no-conformidades/${nc.id}/accion/editar`}>
                    <Pencil /> Editar Acción Correctiva
                  </Link>
                </Boton>
                {esCalidad ? (
                  <EliminarRespuesta noConformidadId={nc.id} codigo={nc.codigo} />
                ) : null}
              </div>
            ) : null}
          </div>

          {tareas.length === 0 ? (
            <EstadoVacio
              icono={<TriangleAlert className="size-6" />}
              titulo="Esta desviación todavía no tiene acción correctiva"
              descripcion="Cargue el descargo, la causa raíz y las acciones con sus responsables y sus plazos."
              accion={
                /* EL BOTON NO SE DIBUJA SI LA PERSONA NO PUEDE CARGARLA.
                   Hasta el 4 de noviembre se dibujaba siempre: Dirección
                   lo veía, lo apretaba y recién ahí la pantalla la
                   rebotaba a «Sin acceso». Un botón que lleva a un cartel
                   de permisos es peor que no tenerlo. */
                puedeResponder ? (
                  <Boton comoHijo tamano="pequeno">
                    <Link href={`/no-conformidades/${nc.id}/accion/nueva`}>
                      Cargar la acción correctiva
                    </Link>
                  </Boton>
                ) : null
              }
            />
          ) : (
            <div className="space-y-4">
              <Tarjeta>
                <TarjetaCabecera>
                  <TarjetaTitulo>Cierre de la acción correctiva</TarjetaTitulo>
                </TarjetaCabecera>
                <TarjetaContenido>
                  <CierreEficacia
                    noConformidadId={nc.id}
                    eficacia={nc.eficacia}
                    observacion={nc.observacion_eficacia}
                    faltan={faltan}
                    puedeGestionar={puedeEditar}
                  />
                </TarjetaContenido>
              </Tarjeta>

              <Tarjeta>
                <TarjetaCabecera>
                  <TarjetaTitulo>Descargo</TarjetaTitulo>
                </TarjetaCabecera>
                <TarjetaContenido>
                  <p className="whitespace-pre-line text-xs leading-relaxed">
                    {descargo ?? (
                      <span className="text-atenuado-contraste">Sin descargo cargado.</span>
                    )}
                  </p>
                </TarjetaContenido>
              </Tarjeta>

              <Tarjeta>
                <TarjetaCabecera>
                  <TarjetaTitulo>Causa raíz</TarjetaTitulo>
                </TarjetaCabecera>
                <TarjetaContenido>
                  <p className="whitespace-pre-line text-xs leading-relaxed">
                    {nc.conclusion_causa_raiz ?? (
                      <span className="text-atenuado-contraste">Sin causa raíz declarada.</span>
                    )}
                  </p>

                  {cadena.length > 0 ? (
                    <div className="mt-4 border-t border-borde pt-3">
                      <p className="text-[11px] font-medium">Análisis de los cinco porqués</p>
                      <p className="mb-2 mt-0.5 text-[11px] text-atenuado-contraste">
                        Se cargó cuando el formulario lo pedía. Hoy no se solicita; queda como
                        registro de cómo se llegó a la causa.
                      </p>
                      <ol className="space-y-2">
                        {cadena.map((porque, indice) => (
                          <li key={porque.id} className="flex gap-2 text-xs">
                            <span className="w-4 shrink-0 text-right tabular text-atenuado-contraste">
                              {indice + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] text-atenuado-contraste">
                                {porque.pregunta}
                              </p>
                              <p className="leading-relaxed">{porque.respuesta}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ) : null}
                </TarjetaContenido>
              </Tarjeta>

              <Tarjeta>
                <TarjetaCabecera>
                  <TarjetaTitulo>
                    Acciones planificadas{" "}
                    <span className="font-normal text-atenuado-contraste">({tareas.length})</span>
                  </TarjetaTitulo>
                </TarjetaCabecera>
                <TarjetaContenido>
                  <PanelAcciones
                    tareas={tareas}
                    puedeGestionar={puedeEditar}
                    puedeSubirEvidencia={puedeSubirEvidenciaDeAccion(usuario)}
                    usuarioId={usuario.id}
                    esAdministradorSgc={esCalidad}
                  />
                </TarjetaContenido>
              </Tarjeta>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// `valor` acepta un nodo y no solo texto porque la empresa va con su
// color cuando es de Vitalica. Ver `marca-empresa.tsx`.
function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-borde/60 pb-1.5">
      <dt className="shrink-0 text-atenuado-contraste">{etiqueta}</dt>
      <dd className="text-right font-medium">{valor}</dd>
    </div>
  );
}
