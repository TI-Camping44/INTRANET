import type { Metadata } from "next";
import Link from "next/link";
import { ListChecks, Paperclip, Plus } from "lucide-react";
import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { FiltrosListado } from "@/components/comunes/filtros-listado";
import { Boton } from "@/components/ui/boton";
import { Insignia } from "@/components/ui/insignia";
import { EstadoVacio } from "@/components/ui/estado-vacio";
import { Tarjeta, TarjetaCabecera, TarjetaTitulo } from "@/components/ui/tarjeta";
import {
  Tabla,
  TablaCabecera,
  TablaCelda,
  TablaCuerpo,
  TablaEncabezado,
  TablaFila,
} from "@/components/ui/tabla";
import { esSoloLectura, puedeResponderLaDesviacion, requerirModulo } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import {
  ESTADOS_NC_ABIERTOS,
  ETIQUETAS_EFICACIA,
  ETIQUETAS_ESTADO_ACCION,
  ETIQUETAS_TIPO_ACCION,
} from "@/lib/constantes";
import { describirVencimiento, formatearFecha, hoyEnAsuncion } from "@/lib/formato";
import { Torta } from "@/components/comunes/graficos";
import {
  CLASES_PASO_ACCION,
  ETIQUETAS_PASO_ACCION,
  pasoDeAccion,
  PASOS_ACCION,
} from "@/lib/acciones";
import { recortar } from "@/lib/utilidades";
import type { EstadoAccion, ResultadoEficacia, TipoAccion } from "@/lib/tipos";

export const metadata: Metadata = { title: "Acciones pendientes" };
export const dynamic = "force-dynamic";

interface FilaAccion {
  id: string;
  no_conformidad_id: string;
  tipo: TipoAccion;
  descripcion: string;
  estado: EstadoAccion;
  ejecucion_en_plazo: boolean | null;
  fecha_limite: string;
  fecha_ejecucion: string | null;
  nivel_escalamiento: number;
  responsable: { nombre_completo: string } | null;
  no_conformidad: { codigo: string; titulo: string; eficacia: ResultadoEficacia } | null;
}

/**
 * El plan de acción de todas las no conformidades, en una sola tabla.
 *
 * Hasta ahora las acciones vivían dentro de la ficha de su no
 * conformidad. Eso sirve para tratar una desviación, pero no para la
 * pregunta que hace Calidad todas las semanas: qué está pendiente y
 * quién lo debe. Con quince no conformidades abiertas, contestarla
 * costaba abrir quince fichas.
 *
 * No hay alta acá. Una acción correctiva nace de una no conformidad, no
 * suelta: se carga desde la ficha de la desviación que la origina.
 */
export default async function PaginaAcciones({
  searchParams,
}: {
  searchParams: {
    q?: string;
    estado?: string;
    responsable?: string;
    filtro?: string;
    nc?: string;
  };
}) {
  const usuario = await requerirModulo("acciones");
  const supabase = crearClienteServidor();
  const hoy = hoyEnAsuncion();
  const soloLectura = esSoloLectura(usuario);

  let consulta = supabase
    .from("nc_acciones")
    .select(
      "id, no_conformidad_id, tipo, descripcion, estado, ejecucion_en_plazo, " +
        "fecha_limite, fecha_ejecucion, " +
        "nivel_escalamiento, responsable:responsable_id (nombre_completo), " +
        "no_conformidad:no_conformidad_id (codigo, titulo, eficacia)",
    )
    // Por fecha límite ascendente: lo que vence antes va arriba. Es un
    // listado de trabajo, no un archivo.
    .order("fecha_limite", { ascending: true });

  // Los tres estados que ve Calidad no son tres valores de `estado`: las
  // dos ejecuciones comparten 'ejecutada' y se separan por
  // `ejecucion_en_plazo`. Es el mismo criterio que en no conformidades.
  if (searchParams.estado === "abierta") {
    consulta = consulta.in("estado", ["pendiente", "en_curso"]);
  } else if (searchParams.estado === "ejecutada") {
    // «Cerradas» del menu: las dos ejecuciones juntas, en plazo y fuera
    // de plazo. Adentro del listado se siguen pudiendo separar.
    consulta = consulta.in("estado", ["ejecutada", "verificada"]);
  } else if (searchParams.estado === "ejecutada_en_plazo") {
    consulta = consulta.in("estado", ["ejecutada", "verificada"]).eq("ejecucion_en_plazo", true);
  } else if (searchParams.estado === "ejecutada_fuera_de_plazo") {
    consulta = consulta
      .in("estado", ["ejecutada", "verificada"])
      .not("ejecucion_en_plazo", "is", true);
  }
  if (searchParams.nc) consulta = consulta.eq("no_conformidad_id", searchParams.nc);
  if (searchParams.responsable) consulta = consulta.eq("responsable_id", searchParams.responsable);
  if (searchParams.filtro === "mias") consulta = consulta.eq("responsable_id", usuario.id);
  if (searchParams.filtro === "vencidas") consulta = consulta.lt("fecha_limite", hoy);
  // Se busca en la descripcion de la accion, pero tambien por el codigo
  // de la desviacion: «NC-2026-003» es como se la nombra, y buscarlo
  // devolvia vacio porque el codigo no esta en esta tabla.
  if (searchParams.q) {
    const texto = searchParams.q.trim();
    const { data: porCodigo } = await supabase
      .from("no_conformidades")
      .select("id")
      .ilike("codigo", `%${texto}%`);

    const ids = ((porCodigo as { id: string }[] | null) ?? []).map((fila) => fila.id);

    consulta =
      ids.length > 0
        ? consulta.or(
            `descripcion.ilike.%${texto}%,no_conformidad_id.in.(${ids.join(",")})`,
          )
        : consulta.ilike("descripcion", `%${texto}%`);
  }

  // La segunda consulta es la que contesta lo que Calidad pidió: quien
  // recibe una no conformidad tiene que analizarla y proponer la acción
  // correctiva, así que al entrar acá lo primero que necesita ver es qué
  // desviaciones suyas todavía no tienen plan. Sin esto, una no
  // conformidad asignada y sin acciones no aparece en ningún listado:
  // hay que acordarse de ella.
  const [{ data, error }, { data: mias }, { data: gente }] = await Promise.all([
    consulta,
    supabase
      .from("no_conformidades")
      .select("id, codigo, titulo, responsable_id, fecha_limite_cierre, nc_acciones (id)")
      .in("estado", ESTADOS_NC_ABIERTOS)
      .order("fecha_limite_cierre", { ascending: true }),
    supabase
      .from("usuarios")
      .select("id, nombre_completo")
      .eq("activo", true)
      .order("nombre_completo"),
  ]);

  const personas = (gente as { id: string; nombre_completo: string }[] | null) ?? [];

  // Las abiertas que todavía no tienen ninguna acción cargada. Van todas,
  // no solo las propias: Calidad pidió que quien ve cómo resolver una
  // desviación pueda proponerlo aunque no le haya tocado a él. Las que
  // están a nombre de quien mira van primero, porque de esas responde.
  const sinPlan = (
    (mias as
      | {
          id: string;
          codigo: string;
          titulo: string;
          responsable_id: string | null;
          fecha_limite_cierre: string | null;
          nc_acciones: { id: string }[] | null;
        }[]
      | null) ?? []
  )
    .filter((nc) => (nc.nc_acciones ?? []).length === 0)
    .sort((a, b) => {
      const miaA = a.responsable_id === usuario.id ? 0 : 1;
      const miaB = b.responsable_id === usuario.id ? 0 : 1;
      if (miaA !== miaB) return miaA - miaB;
      return (a.fecha_limite_cierre ?? "").localeCompare(b.fecha_limite_cierre ?? "");
    });

  const miasSinPlan = sinPlan.filter((nc) => nc.responsable_id === usuario.id).length;

  const acciones = (data as FilaAccion[] | null) ?? [];

  // CUANTA EVIDENCIA TIENE CADA TAREA. Es la pregunta de una auditoria:
  // una tarea marcada «ejecutada» y sin un archivo que lo respalde es
  // una afirmacion sin prueba. Se trae en una sola consulta, acotada a
  // las tareas que quedaron en el listado, y se cuenta acá.
  const { data: archivos } = acciones.length
    ? await supabase
        .from("adjuntos")
        .select("entidad_id")
        .eq("entidad", "nc_acciones")
        .in(
          "entidad_id",
          acciones.map((accion) => accion.id),
        )
    : { data: null };

  const evidencias = new Map<string, number>();
  for (const adjunto of (archivos as { entidad_id: string }[] | null) ?? []) {
    evidencias.set(adjunto.entidad_id, (evidencias.get(adjunto.entidad_id) ?? 0) + 1);
  }

  // Los graficos se arman sobre lo que quedo en el listado, no sobre el
  // total: si se filtra por responsable, los porcentajes son de esa
  // persona, que es lo que se esta mirando. Mismo criterio que en no
  // conformidades.
  const COLOR_PASO: Record<string, string> = {
    abierta: "hsl(var(--semaforo-medio))",
    ejecutada_en_plazo: "hsl(var(--semaforo-bajo))",
    ejecutada_fuera_de_plazo: "hsl(var(--atenuado-contraste))",
  };

  const porPaso = PASOS_ACCION.map((paso) => ({
    etiqueta: ETIQUETAS_PASO_ACCION[paso],
    valor: acciones.filter(
      (accion) => pasoDeAccion(accion.estado, accion.ejecucion_en_plazo) === paso,
    ).length,
    color: COLOR_PASO[paso],
  }));

  // La eficacia no es de la tarea, es de la accion correctiva: se
  // verifica una vez, sobre la desviacion entera, cuando todas sus
  // tareas estan ejecutadas. Por eso esta torta cuenta DESVIACIONES y no
  // filas: una no conformidad con tres tareas eficaces es una accion
  // correctiva eficaz, no tres. Contar filas inflaria a las que tienen
  // muchas tareas y el porcentaje no diria nada.
  const eficaciaPorNc = new Map<string, ResultadoEficacia>();
  for (const accion of acciones) {
    if (accion.no_conformidad) {
      eficaciaPorNc.set(accion.no_conformidad_id, accion.no_conformidad.eficacia);
    }
  }

  const COLOR_EFICACIA: Record<string, string> = {
    eficaz: "hsl(var(--semaforo-bajo))",
    parcialmente_eficaz: "hsl(var(--semaforo-medio))",
    no_eficaz: "hsl(var(--semaforo-critico))",
    pendiente: "hsl(var(--atenuado-contraste))",
  };

  const resultados = Array.from(eficaciaPorNc.values());

  // «Parcialmente eficaz» solo aparece si hay alguna: el formulario de
  // Calidad cierra con eficaz o no eficaz, asi que una porcion siempre en
  // cero seria una opcion que no existe ocupando lugar.
  const ORDEN_EFICACIA: ResultadoEficacia[] = [
    "eficaz",
    "no_eficaz",
    "parcialmente_eficaz",
    "pendiente",
  ];

  const porEficacia = ORDEN_EFICACIA.filter(
    (resultado) =>
      resultado !== "parcialmente_eficaz" ||
      resultados.some((valor) => valor === "parcialmente_eficaz"),
  ).map((resultado) => ({
    etiqueta: ETIQUETAS_EFICACIA[resultado],
    valor: resultados.filter((valor) => valor === resultado).length,
    color: COLOR_EFICACIA[resultado],
  }));

  const vencidas = acciones.filter(
    (accion) =>
      ["pendiente", "en_curso"].includes(accion.estado) && accion.fecha_limite < hoy,
  ).length;

  return (
    <>
      {/* NO HAY BOTON DE ALTA ACA, Y NO ES UN OLVIDO. Hasta el 15 de
          diciembre «Nueva Acción Correctiva» abría un selector con todas
          las desviaciones sin responder. Ese selector dejó de existir
          cuando la acción correctiva pasó a vivir dentro de su no
          conformidad: se carga desde la ficha de la desviación que la
          origina. La tarjeta de abajo, «sin plan de acción», es la que
          lleva a cada una con un clic. */}
      <EncabezadoPagina
        titulo="Acciones pendientes"
        descripcion="El plan de acción de todas las desviaciones, en una sola tabla: qué está pendiente, quién lo debe y qué venció."
      />

      <FiltrosListado
        marcadorBusqueda="Buscar en la descripción de la acción…"
        campos={[
          {
            nombre: "estado",
            etiqueta: "Estado",
            // Los tres de Calidad, los mismos que muestra la ficha.
            opciones: PASOS_ACCION.map((paso) => ({
              valor: paso,
              etiqueta: ETIQUETAS_PASO_ACCION[paso],
            })),
          },
          {
            nombre: "responsable",
            etiqueta: "Responsable",
            opciones: personas.map((persona) => ({
              valor: persona.id,
              etiqueta: persona.nombre_completo,
            })),
          },
          {
            nombre: "filtro",
            etiqueta: "Ver",
            opciones: [
              { valor: "mias", etiqueta: "A mi cargo" },
              { valor: "vencidas", etiqueta: "Vencidas" },
            ],
          },
        ]}
      />

      {sinPlan.length > 0 ? (
        <Tarjeta className={`mb-4 ${miasSinPlan > 0 ? "border-semaforo-alto/40" : ""}`}>
          <TarjetaCabecera className="pb-2">
            <TarjetaTitulo className={miasSinPlan > 0 ? "text-semaforo-alto" : undefined}>
              No conformidades sin plan de acción
            </TarjetaTitulo>
            <p className="text-xs text-atenuado-contraste">
              {miasSinPlan > 0
                ? `${miasSinPlan} ${
                    miasSinPlan === 1 ? "está a su nombre y espera" : "están a su nombre y esperan"
                  } su análisis. Las demás puede tomarlas igual: si ve cómo resolver una, cárguele la acción.`
                : "Ninguna está a su nombre, pero puede cargarle la acción a cualquiera de estas."}
            </p>
          </TarjetaCabecera>
          <div className="px-4 pb-4">
            <ul className="divide-y divide-borde">
              {sinPlan.map((nc) => (
                <li key={nc.id} className="flex items-center gap-3 py-2">
                  <Link
                    href={`/no-conformidades/${nc.id}`}
                    className="min-w-0 flex-1 text-xs hover:text-primario"
                  >
                    <span className="tabular text-atenuado-contraste">{nc.codigo}</span>{" "}
                    <span className="font-medium">{recortar(nc.titulo, 70)}</span>
                    {nc.responsable_id === usuario.id ? (
                      <span className="ml-2 text-[10px] font-medium text-semaforo-alto">
                        A su nombre
                      </span>
                    ) : null}
                  </Link>
                  {nc.fecha_limite_cierre ? (
                    <span
                      className={`shrink-0 text-[11px] ${
                        nc.fecha_limite_cierre < hoy
                          ? "text-semaforo-critico"
                          : "text-atenuado-contraste"
                      }`}
                    >
                      {describirVencimiento(nc.fecha_limite_cierre)}
                    </span>
                  ) : null}
                  {/* Por desviación y no por rol: Dirección ve el botón
                      en las que tiene a su cargo y en ninguna otra. */}
                  {puedeResponderLaDesviacion(usuario, nc.responsable_id) ? (
                    <Boton variante="contorno" tamano="pequeno" comoHijo className="shrink-0">
                      <Link href={`/no-conformidades/${nc.id}/accion/nueva`}>
                        <Plus /> Acción correctiva
                      </Link>
                    </Boton>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </Tarjeta>
      ) : null}

      {acciones.length > 0 ? (
        <div className="mb-4 grid gap-3 lg:grid-cols-2">
          <Torta titulo="Por estado" porciones={porPaso} />
          <Torta titulo="Por eficacia" porciones={porEficacia} />
        </div>
      ) : null}

      {vencidas > 0 ? (
        <p className="mb-3 text-xs text-semaforo-critico">
          {vencidas} {vencidas === 1 ? "acción pasó" : "acciones pasaron"} su fecha límite sin
          ejecutarse.
        </p>
      ) : null}

      {error ? (
        <EstadoVacio
          titulo="No se pudo cargar el listado"
          descripcion={error.message}
          icono={<ListChecks className="size-6" />}
        />
      ) : acciones.length === 0 ? (
        <EstadoVacio
          icono={<ListChecks className="size-6" />}
          titulo={
"No hay acciones que coincidan"
          }
          descripcion={
"Ajuste los filtros, o entre a una desviación abierta para cargarle su acción correctiva."
          }
          accion={
            soloLectura ? null : (
              <Boton comoHijo tamano="pequeno" variante="contorno">
                <Link href="/no-conformidades">Ver las no conformidades</Link>
              </Boton>
            )
          }
        />
      ) : (
        <Tarjeta>
          <Tabla>
            <TablaCabecera>
              <TablaFila>
                <TablaEncabezado className="w-[9rem]">No conformidad</TablaEncabezado>
                <TablaEncabezado>Acción</TablaEncabezado>
                <TablaEncabezado className="hidden md:table-cell">Tipo</TablaEncabezado>
                <TablaEncabezado className="hidden lg:table-cell">Responsable</TablaEncabezado>
                <TablaEncabezado className="w-[9rem]">Fecha límite</TablaEncabezado>
                <TablaEncabezado className="w-[7rem]">Estado</TablaEncabezado>
              </TablaFila>
            </TablaCabecera>
            <TablaCuerpo>
              {acciones.map((accion) => {
                const pendiente = ["pendiente", "en_curso"].includes(accion.estado);
                const vencida = pendiente && accion.fecha_limite < hoy;
                const evidencia = evidencias.get(accion.id) ?? 0;

                return (
                  <TablaFila key={accion.id}>
                    <TablaCelda className="font-medium tabular">
                      <Link
                        href={`/no-conformidades/${accion.no_conformidad_id}`}
                        className="hover:text-primario"
                      >
                        {accion.no_conformidad?.codigo ?? "—"}
                      </Link>
                    </TablaCelda>
                    <TablaCelda>
                      {/* Lleva a la ficha de la desviacion, que desde el
                          15 de diciembre muestra la accion correctiva
                          entera al pie. Entre la revision del 23 y esa
                          fecha la ficha no mostraba ni el analisis ni el
                          plan, y por eso este enlace iba a `/acciones`. */}
                      <Link
                        href={`/no-conformidades/${accion.no_conformidad_id}`}
                        className="hover:text-primario"
                      >
                        {recortar(accion.descripcion, 90)}
                      </Link>
                      {accion.nivel_escalamiento > 0 ? (
                        <span className="ml-2 text-[10px] text-semaforo-alto">
                          Escalada (nivel {accion.nivel_escalamiento})
                        </span>
                      ) : null}
                      {evidencia > 0 ? (
                        <span
                          className="ml-2 inline-flex items-center gap-0.5 align-middle text-[10px]
                                     text-atenuado-contraste"
                          title={
                            evidencia === 1
                              ? "1 archivo de evidencia"
                              : `${evidencia} archivos de evidencia`
                          }
                        >
                          <Paperclip className="size-3" />
                          {evidencia}
                        </span>
                      ) : null}
                      {/* Cerrada y sin un archivo que lo respalde: es lo
                          que pregunta una auditoria. En las abiertas no
                          se marca nada, que todavia no corresponde. */}
                      {evidencia === 0 && !pendiente ? (
                        <span className="ml-2 text-[10px] text-semaforo-medio">
                          sin evidencia
                        </span>
                      ) : null}
                    </TablaCelda>
                    <TablaCelda className="hidden text-xs text-atenuado-contraste md:table-cell">
                      {ETIQUETAS_TIPO_ACCION[accion.tipo]}
                    </TablaCelda>
                    <TablaCelda className="hidden text-xs lg:table-cell">
                      {accion.responsable?.nombre_completo ?? (
                        <span className="text-atenuado-contraste">Sin asignar</span>
                      )}
                    </TablaCelda>
                    <TablaCelda className="text-xs">
                      <span className={vencida ? "text-semaforo-critico" : undefined}>
                        {formatearFecha(accion.fecha_limite)}
                      </span>
                      {pendiente ? (
                        <span
                          className={`block text-[10px] ${
                            vencida ? "text-semaforo-critico" : "text-atenuado-contraste"
                          }`}
                        >
                          {describirVencimiento(accion.fecha_limite)}
                        </span>
                      ) : null}
                    </TablaCelda>
                    <TablaCelda>
                      {/* Los tres nombres de Calidad, no los del
                          enumerado: «Ejecutada» son en realidad dos
                          —en plazo y fuera de plazo— y la diferencia
                          esta en `ejecucion_en_plazo`. */}
                      <Insignia
                        className={
                          CLASES_PASO_ACCION[
                            pasoDeAccion(accion.estado, accion.ejecucion_en_plazo)
                          ]
                        }
                      >
                        {
                          ETIQUETAS_PASO_ACCION[
                            pasoDeAccion(accion.estado, accion.ejecucion_en_plazo)
                          ]
                        }
                      </Insignia>
                    </TablaCelda>
                  </TablaFila>
                );
              })}
            </TablaCuerpo>
          </Tabla>
        </Tarjeta>
      )}

      <p className="mt-3 text-[11px] text-atenuado-contraste">
        {acciones.length} {acciones.length === 1 ? "acción" : "acciones"} en el listado.
      </p>
    </>
  );
}
