"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, Trash2, Upload } from "lucide-react";
import { Boton } from "@/components/ui/boton";
import { AreaTexto, Entrada } from "@/components/ui/campo";
import { Insignia } from "@/components/ui/insignia";
import {
  adjuntarEvidenciaAccion,
  ejecutarAccion,
  eliminarEvidenciaAccion,
  reabrirAccion,
  reabrirEficacia,
  verificarEficacia,
} from "@/app/(sgc)/no-conformidades/acciones-correctivas";
import { ACEPTA_EVIDENCIA, describirTamano, TAMANO_MAXIMO_ADJUNTO } from "@/lib/adjuntos";
import {
  CLASES_PASO_ACCION,
  ejecucionSugerida,
  ETIQUETAS_PASO_ACCION,
  pasoDeAccion,
  textoDePlazoAccion,
  estaEjecutada,
} from "@/lib/acciones";
import { describirVencimiento, formatearFecha } from "@/lib/formato";
import { cn } from "@/lib/utilidades";
import type { EstadoAccion, ResultadoEficacia } from "@/lib/tipos";

export interface EvidenciaDeTarea {
  id: string;
  nombre_archivo: string;
  tamano_bytes: number;
  descripcion: string | null;
  /** Quién lo subió: decide si la persona puede quitarlo. */
  subido_por?: string | null;
}

export interface TareaPlan {
  id: string;
  descripcion: string;
  estado: EstadoAccion;
  ejecucion_en_plazo: boolean | null;
  fecha_limite: string;
  fecha_ejecucion: string | null;
  creado_en: string;
  responsable: { nombre_completo: string } | null;
  /**
   * A quién más se le avisó. Llegan los nombres ya resueltos: la columna
   * es un arreglo de ids y PostgREST no puede unirla con `usuarios`, así
   * que los nombres se buscan en la pantalla y se pasan hechos.
   */
  informados?: string[];
  /** La evidencia de ESTA tarea. */
  adjuntos?: EvidenciaDeTarea[];
}

/**
 * El plan de la acción correctiva: cada tarea con su cierre.
 *
 * Cada una se cierra a mano, como «ejecutada en plazo» o «ejecutada
 * fuera de plazo». No hay paso automático: que venza la fecha límite no
 * significa que la tarea se haya hecho, solo que venció, y eso ya lo
 * dice la columna de la fecha. Mientras nadie la cierre, la tarea queda
 * abierta y la pantalla cuenta desde cuándo.
 *
 * El sistema sugiere cuál de los dos cierres corresponde comparando el
 * día de hoy contra la fecha límite, pero no decide: quien cierra puede
 * saber que la tarea se ejecutó antes y se registra ahora.
 */
export function PanelAcciones({
  tareas,
  puedeGestionar,
  puedeSubirEvidencia,
  usuarioId,
  esAdministradorSgc,
}: {
  tareas: TareaPlan[];
  /** Cerrar y reabrir las tareas: quien gestiona la acción correctiva. */
  puedeGestionar: boolean;
  /**
   * Subir evidencia: cualquiera que no sea un perfil de lectura
   * (TI-0172). Es otra pregunta que la de arriba: subir no es cerrar.
   */
  puedeSubirEvidencia: boolean;
  usuarioId: string;
  esAdministradorSgc: boolean;
}) {
  const router = useRouter();
  const [procesando, definirProcesando] = React.useState<string | null>(null);
  // EL CIERRE NO ES UN CLIC SUELTO. Elegir «en plazo» o «fuera de plazo»
  // abre el comentario; el estado cambia recien al guardar. Lo pidio
  // Calidad: quien cierra deja escrito en que se basa, y un boton que
  // cambia el estado de una tarea sin pedir nada se aprieta sin querer.
  const [cerrando, definirCerrando] = React.useState<{ id: string; enPlazo: boolean } | null>(
    null,
  );
  const [comentario, definirComentario] = React.useState("");

  async function cerrar(tarea: TareaPlan, enPlazo: boolean) {
    const sugerido = ejecucionSugerida(tarea.fecha_limite);
    if (sugerido !== enPlazo) {
      const corresponde = sugerido ? "en plazo" : "fuera de plazo";
      if (
        !confirm(
          `Por la fecha límite (${formatearFecha(tarea.fecha_limite)}) correspondería ` +
            `«ejecutada ${corresponde}».\n\n¿Cerrarla igual como la eligió?`,
        )
      ) {
        return;
      }
    }

    definirProcesando(tarea.id);
    const resultado = await ejecutarAccion(tarea.id, enPlazo, comentario);
    if (resultado.exito) {
      toast.success(resultado.mensaje ?? "Acción cerrada.");
      definirCerrando(null);
      definirComentario("");
      router.refresh();
    } else {
      toast.error(resultado.error);
    }
    definirProcesando(null);
  }

  async function reabrir(tarea: TareaPlan) {
    definirProcesando(tarea.id);
    const resultado = await reabrirAccion(tarea.id);
    if (resultado.exito) {
      toast.success(resultado.mensaje ?? "Acción reabierta.");
      router.refresh();
    } else {
      toast.error(resultado.error);
    }
    definirProcesando(null);
  }

  return (
    <ul className="divide-y divide-borde">
      {tareas.map((tarea, indice) => {
        const paso = pasoDeAccion(tarea.estado, tarea.ejecucion_en_plazo);
        const cerrada = estaEjecutada(tarea.estado);
        const sugerido = ejecucionSugerida(tarea.fecha_limite);

        return (
          <li key={tarea.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 flex-1 text-xs leading-relaxed">
                <span className="mr-1.5 tabular text-atenuado-contraste">{indice + 1}.</span>
                {tarea.descripcion}
              </p>
              <Insignia className={cn("shrink-0", CLASES_PASO_ACCION[paso])}>
                {ETIQUETAS_PASO_ACCION[paso]}
              </Insignia>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-atenuado-contraste">
              <span>
                Responsable:{" "}
                <span className="font-medium text-texto">
                  {tarea.responsable?.nombre_completo ?? "Sin asignar"}
                </span>
              </span>
              {/* Solo cuando hay alguien. «Informar a» es opcional y un
                  renglón que diga «Informados: —» agrega ruido a una
                  tarjeta que ya tiene cuatro datos. */}
              {tarea.informados && tarea.informados.length > 0 ? (
                <span>
                  Se informa a:{" "}
                  <span className="font-medium text-texto">
                    {tarea.informados.join(" y ")}
                  </span>
                </span>
              ) : null}
              <span>
                Fecha límite:{" "}
                <span className="font-medium text-texto">
                  {formatearFecha(tarea.fecha_limite)}
                </span>
                {cerrada ? null : ` · ${describirVencimiento(tarea.fecha_limite)}`}
              </span>
              <span className={cerrada ? undefined : "font-medium text-semaforo-medio"}>
                {textoDePlazoAccion(tarea.creado_en, tarea.fecha_ejecucion, cerrada)}
              </span>
            </div>

            <EvidenciaDeLaTarea
              tareaId={tarea.id}
              adjuntos={tarea.adjuntos ?? []}
              puedeSubir={puedeSubirEvidencia}
              usuarioId={usuarioId}
              esAdministradorSgc={esAdministradorSgc}
            />

            {puedeGestionar ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {cerrada ? (
                  <Boton
                    variante="contorno"
                    tamano="pequeno"
                    cargando={procesando === tarea.id}
                    onClick={() => reabrir(tarea)}
                  >
                    Reabrir
                  </Boton>
                ) : (
                  <>
                    <Boton
                      variante="contorno"
                      tamano="pequeno"
                      disabled={procesando !== null}
                      cargando={procesando === tarea.id}
                      onClick={() => {
                        definirComentario("");
                        definirCerrando({ id: tarea.id, enPlazo: true });
                      }}
                      className={cn(
                        "border-semaforo-bajo/40 text-semaforo-bajo hover:bg-semaforo-bajo/10",
                        sugerido && "ring-1 ring-semaforo-bajo",
                      )}
                    >
                      Ejecutada en plazo
                    </Boton>
                    <Boton
                      variante="contorno"
                      tamano="pequeno"
                      disabled={procesando !== null}
                      onClick={() => {
                        definirComentario("");
                        definirCerrando({ id: tarea.id, enPlazo: false });
                      }}
                      className={cn(!sugerido && "ring-1 ring-atenuado-contraste")}
                    >
                      Ejecutada fuera de plazo
                    </Boton>
                  </>
                )}
              </div>
            ) : null}

            {cerrando?.id === tarea.id ? (
              <form
                onSubmit={(evento) => {
                  evento.preventDefault();
                  cerrar(tarea, cerrando.enPlazo);
                }}
                className="mt-2 rounded-md border border-borde bg-acento/30 p-2.5"
              >
                <label
                  htmlFor={`comentario-${tarea.id}`}
                  className="text-[11px] font-medium"
                >
                  Comentario del cierre{" "}
                  <span className="font-normal text-atenuado-contraste">
                    · se guarda como «{cerrando.enPlazo ? "ejecutada en plazo" : "ejecutada fuera de plazo"}»
                  </span>
                </label>
                <AreaTexto
                  id={`comentario-${tarea.id}`}
                  value={comentario}
                  onChange={(evento) => definirComentario(evento.target.value)}
                  rows={2}
                  required
                  minLength={5}
                  className="mt-1"
                  placeholder="Qué se hizo, cómo se comprobó, qué quedó pendiente…"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <Boton
                    type="button"
                    variante="fantasma"
                    tamano="pequeno"
                    onClick={() => definirCerrando(null)}
                  >
                    Cancelar
                  </Boton>
                  <Boton type="submit" tamano="pequeno" cargando={procesando === tarea.id}>
                    Guardar y cerrar la acción
                  </Boton>
                </div>
              </form>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * El cierre de la acción correctiva: eficaz o no eficaz.
 *
 * Solo cuando todas las tareas están ejecutadas. Es la regla de Calidad
 * y tiene sentido: la eficacia se mide sobre lo que se hizo, y con una
 * tarea abierta todavía no se hizo todo.
 *
 * No cierra la no conformidad. La desviación la cierra el auditor a mano
 * desde su ficha, con el criterio de plazo que ya estaba. Acá se dice si
 * la acción sirvió; allá, si se resolvió a tiempo.
 */
export function CierreEficacia({
  noConformidadId,
  eficacia,
  observacion,
  faltan,
  puedeGestionar,
}: {
  noConformidadId: string;
  eficacia: ResultadoEficacia;
  observacion: string | null;
  /** Cuántas tareas quedan sin ejecutar. */
  faltan: number;
  puedeGestionar: boolean;
}) {
  const router = useRouter();
  const [texto, definirTexto] = React.useState("");
  const [procesando, definirProcesando] = React.useState<"eficaz" | "no_eficaz" | "reabrir" | null>(
    null,
  );

  const verificada = eficacia === "eficaz" || eficacia === "no_eficaz";

  async function cerrar(eficaz: boolean) {
    definirProcesando(eficaz ? "eficaz" : "no_eficaz");
    const resultado = await verificarEficacia(noConformidadId, eficaz, texto);
    if (resultado.exito) {
      toast.success(resultado.mensaje ?? "Registrado.");
      definirTexto("");
      router.refresh();
    } else {
      toast.error(resultado.error);
    }
    definirProcesando(null);
  }

  async function reabrir() {
    definirProcesando("reabrir");
    const resultado = await reabrirEficacia(noConformidadId);
    if (resultado.exito) {
      toast.success(resultado.mensaje ?? "Reabierta.");
      router.refresh();
    } else {
      toast.error(resultado.error);
    }
    definirProcesando(null);
  }

  if (verificada) {
    return (
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Insignia
            className={
              eficacia === "eficaz"
                ? "bg-semaforo-bajo/15 text-semaforo-bajo border-semaforo-bajo/30"
                : "bg-semaforo-critico/15 text-semaforo-critico border-semaforo-critico/30"
            }
          >
            {eficacia === "eficaz" ? "Eficaz" : "No eficaz"}
          </Insignia>
          {observacion ? (
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed">{observacion}</p>
          ) : null}
        </div>
        {puedeGestionar ? (
          <Boton
            variante="contorno"
            tamano="pequeno"
            cargando={procesando === "reabrir"}
            onClick={reabrir}
          >
            Volver a evaluar
          </Boton>
        ) : null}
      </div>
    );
  }

  if (faltan > 0) {
    return (
      <p className="text-xs text-atenuado-contraste">
        Quedan <span className="font-medium text-texto tabular">{faltan}</span>{" "}
        {faltan === 1 ? "acción sin ejecutar" : "acciones sin ejecutar"}. La eficacia se
        verifica cuando el plan está completo.
      </p>
    );
  }

  if (!puedeGestionar) {
    return (
      <p className="text-xs text-atenuado-contraste">
        Todas las acciones están ejecutadas. Falta verificar la eficacia.
      </p>
    );
  }

  return (
    <div>
      <p className="mb-2 text-xs text-atenuado-contraste">
        Todas las acciones están ejecutadas. Diga si la acción correctiva sirvió: se compara el
        resultado obtenido contra la desviación que la originó.
      </p>
      <AreaTexto
        value={texto}
        onChange={(evento) => definirTexto(evento.target.value)}
        rows={2}
        placeholder="En qué se basa la verificación: qué se midió, qué se revisó, qué evidencia hay…"
        aria-label="Fundamento de la verificación de eficacia"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Boton
          variante="contorno"
          tamano="pequeno"
          cargando={procesando === "eficaz"}
          disabled={procesando !== null}
          onClick={() => cerrar(true)}
          className="border-semaforo-bajo/40 text-semaforo-bajo hover:bg-semaforo-bajo/10"
        >
          Eficaz
        </Boton>
        <Boton
          variante="contorno"
          tamano="pequeno"
          cargando={procesando === "no_eficaz"}
          disabled={procesando !== null}
          onClick={() => cerrar(false)}
          className="border-semaforo-critico/40 text-semaforo-critico hover:bg-semaforo-critico/10"
        >
          No eficaz
        </Boton>
      </div>
    </div>
  );
}

/**
 * La evidencia de UNA tarea del plan.
 *
 * «Ejecutada en plazo» lo marca una persona con un clic. Lo que demuestra
 * que la tarea se hizo es el archivo: la foto del instructivo nuevo en la
 * pared, la planilla de la capacitación firmada, el remito del proveedor
 * cambiado. Por eso va acá, pegada a la tarea, y no en el conjunto de la
 * acción correctiva: puesta arriba, la evidencia no dice a cuál de las
 * cinco tareas corresponde.
 *
 * El formulario aparece recién al pedirlo. Con cinco tareas, cinco
 * selectores de archivo abiertos convierten el plan en un formulario.
 *
 * SUBE CUALQUIERA, QUITA QUIEN SUBIÓ (TI-0172). La evidencia la tiene
 * quien ejecutó la tarea, así que el botón no depende de gestionar la
 * acción. La papelera, en cambio, solo aparece en lo que la persona
 * subió —o para el Administrador SGC—, que es exactamente lo que deja
 * `adjuntos_baja`: un botón que la base va a rechazar no se dibuja.
 */
function EvidenciaDeLaTarea({
  tareaId,
  adjuntos,
  puedeSubir,
  usuarioId,
  esAdministradorSgc,
}: {
  tareaId: string;
  adjuntos: EvidenciaDeTarea[];
  puedeSubir: boolean;
  usuarioId: string;
  esAdministradorSgc: boolean;
}) {
  const router = useRouter();
  const formulario = React.useRef<HTMLFormElement>(null);
  const [abierto, definirAbierto] = React.useState(false);
  const [subiendo, definirSubiendo] = React.useState(false);
  const [borrando, definirBorrando] = React.useState<string | null>(null);

  async function subir(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    definirSubiendo(true);

    const resultado = await adjuntarEvidenciaAccion(
      tareaId,
      new FormData(evento.currentTarget),
    );
    definirSubiendo(false);

    if (resultado.exito) {
      toast.success(resultado.mensaje ?? "Evidencia adjuntada.");
      formulario.current?.reset();
      definirAbierto(false);
      router.refresh();
    } else {
      toast.error(resultado.error);
    }
  }

  async function quitar(adjunto: EvidenciaDeTarea) {
    if (!confirm(`¿Quitar «${adjunto.nombre_archivo}»? No se puede deshacer.`)) return;

    definirBorrando(adjunto.id);
    const resultado = await eliminarEvidenciaAccion(adjunto.id, tareaId);
    definirBorrando(null);

    if (resultado.exito) {
      toast.success(resultado.mensaje ?? "Archivo eliminado.");
      router.refresh();
    } else {
      toast.error(resultado.error);
    }
  }

  if (!puedeSubir && adjuntos.length === 0) return null;

  return (
    <div className="mt-2">
      {adjuntos.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {adjuntos.map((adjunto) => (
            <li key={adjunto.id} className="flex items-center">
              {/* El enlace firmado se genera en el clic, en /adjuntos/[id]. */}
              <a
                href={`/adjuntos/${adjunto.id}`}
                target="_blank"
                rel="noopener noreferrer"
                title={adjunto.descripcion ?? adjunto.nombre_archivo}
                className="flex items-center gap-1.5 rounded border border-borde px-2 py-1
                           text-[11px] transition-colors hover:bg-acento/60"
              >
                <Paperclip className="size-3 shrink-0 text-atenuado-contraste" />
                <span className="max-w-[16rem] truncate">{adjunto.nombre_archivo}</span>
                <span className="text-atenuado-contraste">
                  {describirTamano(adjunto.tamano_bytes)}
                </span>
              </a>
              {esAdministradorSgc || (puedeSubir && adjunto.subido_por === usuarioId) ? (
                <button
                  type="button"
                  onClick={() => quitar(adjunto)}
                  disabled={borrando === adjunto.id}
                  aria-label={`Quitar ${adjunto.nombre_archivo}`}
                  className="ml-1 text-atenuado-contraste transition-colors
                             hover:text-semaforo-critico disabled:opacity-50"
                >
                  <Trash2 className="size-3" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {puedeSubir && !abierto ? (
        <button
          type="button"
          onClick={() => definirAbierto(true)}
          className="mt-1.5 flex items-center gap-1 text-[11px] text-primario hover:underline"
        >
          <Upload className="size-3" />
          {adjuntos.length === 0 ? "Adjuntar evidencia" : "Adjuntar otra evidencia"}
        </button>
      ) : null}

      {puedeSubir && abierto ? (
        <form
          ref={formulario}
          onSubmit={subir}
          className="mt-2 space-y-2 rounded-md border border-borde bg-acento/30 p-2.5"
        >
          <input
            name="archivos"
            type="file"
            multiple
            accept={ACEPTA_EVIDENCIA}
            aria-label="Archivos de evidencia"
            className="block w-full cursor-pointer rounded-md border border-borde bg-fondo
                       text-[11px] text-texto file:mr-3 file:cursor-pointer file:border-0
                       file:bg-acento file:px-2.5 file:py-1.5 file:text-[11px]
                       file:font-medium file:text-texto"
          />
          <Entrada
            name="descripcion"
            maxLength={200}
            placeholder="Qué es: planilla de la capacitación firmada"
            className="text-[11px]"
            aria-label="Qué es la evidencia"
          />
          <p className="text-[10px] leading-relaxed text-atenuado-contraste">
            PDF, imágenes y archivos de Office. Hasta {describirTamano(TAMANO_MAXIMO_ADJUNTO)} por
            archivo.
          </p>
          <div className="flex justify-end gap-2">
            <Boton
              type="button"
              variante="fantasma"
              tamano="pequeno"
              onClick={() => definirAbierto(false)}
            >
              Cancelar
            </Boton>
            <Boton type="submit" tamano="pequeno" cargando={subiendo}>
              Subir
            </Boton>
          </div>
        </form>
      ) : null}
    </div>
  );
}
