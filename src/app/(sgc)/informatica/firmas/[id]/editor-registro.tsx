"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MessageSquarePlus, Save, Send } from "lucide-react";

import { Boton } from "@/components/ui/boton";
import { AreaTexto, GrupoCampo, Seleccion } from "@/components/ui/campo";
import { ErrorDeFormulario } from "@/components/ui/error-de-formulario";
import { enviarAFirmar, guardarRegistro } from "@/app/(sgc)/informatica/firmas/acciones";
import {
  CONCLUSIONES_REGISTRO,
  ETIQUETAS_CONCLUSION,
  LARGO_MAXIMO_OBSERVACIONES,
  LARGO_MAXIMO_OBSERVACION_ITEM,
  agruparPorSeccion,
  avanceDeItems,
  type ConclusionRegistro,
  type ItemRegistro,
} from "@/lib/firmas";
import { cn } from "@/lib/utilidades";

type Respuestas = Record<string, { valor: string | null; observacion: string }>;

/**
 * Completar el registro desde el celular.
 *
 * Cada ítem muestra sus respuestas como botones grandes, que se tocan con
 * el pulgar, y la observación se abre solo si hace falta. Arriba de cada
 * sección hay un atajo para marcar todo lo que falta con la primera
 * opción: en un relevamiento de veinte equipos lo normal es que casi
 * todos estén bien, y lo que hay que tocar es la excepción.
 */
export function EditorRegistro({
  registroId,
  items,
  conclusionInicial,
  observacionesIniciales,
}: {
  registroId: string;
  items: ItemRegistro[];
  conclusionInicial: ConclusionRegistro | null;
  observacionesIniciales: string | null;
}) {
  const router = useRouter();
  const [respuestas, definirRespuestas] = React.useState<Respuestas>(() =>
    Object.fromEntries(items.map((item) => [item.id, { valor: item.valor, observacion: item.observacion ?? "" }])),
  );
  const [abiertas, definirAbiertas] = React.useState<Set<string>>(
    () => new Set(items.filter((item) => item.observacion).map((item) => item.id)),
  );
  const [conclusion, definirConclusion] = React.useState<string>(conclusionInicial ?? "");
  const [observaciones, definirObservaciones] = React.useState(observacionesIniciales ?? "");
  const [procesando, definirProcesando] = React.useState<"guardar" | "enviar" | null>(null);
  const [error, definirError] = React.useState<string | null>(null);

  const itemsActuales = items.map((item) => ({
    ...item,
    valor: respuestas[item.id]?.valor ?? null,
  }));
  const avance = avanceDeItems(itemsActuales);

  function responder(id: string, valor: string) {
    definirRespuestas((previas) => ({
      ...previas,
      [id]: { ...previas[id], valor: previas[id]?.valor === valor ? null : valor },
    }));
  }

  function anotar(id: string, observacion: string) {
    definirRespuestas((previas) => ({ ...previas, [id]: { ...previas[id], observacion } }));
  }

  function completarSeccion(lista: ItemRegistro[]) {
    definirRespuestas((previas) => {
      const siguientes = { ...previas };
      for (const item of lista) {
        if (item.opciones.length > 0 && !siguientes[item.id]?.valor) {
          siguientes[item.id] = { ...siguientes[item.id], valor: item.opciones[0] };
        }
      }
      return siguientes;
    });
  }

  async function guardar(): Promise<boolean> {
    const datos = new FormData();
    datos.set("respuestas", JSON.stringify(respuestas));
    datos.set("conclusion", conclusion);
    datos.set("observaciones", observaciones);
    const respuesta = await guardarRegistro(registroId, datos);
    if (!respuesta.exito) {
      definirError(respuesta.error);
      toast.error(respuesta.error);
      return false;
    }
    return true;
  }

  async function alGuardar() {
    definirProcesando("guardar");
    definirError(null);
    const ok = await guardar();
    definirProcesando(null);
    if (ok) {
      toast.success("Registro guardado.");
      router.refresh();
    }
  }

  async function alEnviar() {
    if (avance.respondidos < avance.total) {
      definirError(`Faltan ${avance.total - avance.respondidos} ítem(s) por responder.`);
      return;
    }
    if (!conclusion) {
      definirError("Elija el resultado del control antes de mandar a firmar.");
      return;
    }
    definirProcesando("enviar");
    definirError(null);
    const ok = await guardar();
    if (!ok) {
      definirProcesando(null);
      return;
    }
    const respuesta = await enviarAFirmar([registroId]);
    definirProcesando(null);
    if (respuesta.exito) {
      toast.success(respuesta.mensaje ?? "Registro en firma.");
      router.refresh();
    } else {
      definirError(respuesta.error);
      toast.error(respuesta.error);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-atenuado-contraste">
        Respondidos <span className="tabular font-semibold text-texto">{avance.respondidos}</span> de{" "}
        <span className="tabular">{avance.total}</span>. Toque una respuesta para elegirla y otra vez para quitarla.
      </p>

      {agruparPorSeccion(items).map((grupo, indice) => (
        <section key={`${grupo.seccion ?? "sin-seccion"}-${indice}`} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {grupo.seccion ? <h2 className="text-xs font-semibold">{grupo.seccion}</h2> : <span />}
            {grupo.items.some((item) => item.opciones.length > 0) ? (
              <Boton
                type="button"
                tamano="pequeno"
                variante="contorno"
                className="h-auto min-h-8 whitespace-normal py-1.5 text-left"
                onClick={() => completarSeccion(grupo.items)}
              >
                Marcar lo que falta como «{grupo.items.find((item) => item.opciones.length > 0)?.opciones[0]}»
              </Boton>
            ) : null}
          </div>
          <ul className="space-y-2">
            {grupo.items.map((item) => {
              const respuesta = respuestas[item.id];
              const abierta = abiertas.has(item.id);
              return (
                <li key={item.id} className="rounded-md border border-borde p-2.5">
                  <p className="break-words text-xs leading-relaxed">{item.texto}</p>
                  {item.opciones.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={item.texto}>
                      {item.opciones.map((opcion) => {
                        const elegida = respuesta?.valor === opcion;
                        return (
                          <button
                            key={opcion}
                            type="button"
                            role="radio"
                            aria-checked={elegida}
                            onClick={() => responder(item.id, opcion)}
                            className={cn(
                              "min-h-9 rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-anillo",
                              elegida
                                ? "border-primario bg-primario text-primario-contraste"
                                : "border-borde bg-transparent hover:bg-acento",
                            )}
                          >
                            {opcion}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          definirAbiertas((previas) => {
                            const siguientes = new Set(previas);
                            if (siguientes.has(item.id)) siguientes.delete(item.id);
                            else siguientes.add(item.id);
                            return siguientes;
                          })
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-[11px] text-atenuado-contraste hover:text-texto"
                        aria-expanded={abierta}
                      >
                        <MessageSquarePlus className="size-3.5" aria-hidden />
                        Observación
                      </button>
                    </div>
                  ) : null}
                  {abierta || item.opciones.length === 0 ? (
                    <AreaTexto
                      className="mt-2"
                      rows={2}
                      maxLength={LARGO_MAXIMO_OBSERVACION_ITEM}
                      value={respuesta?.observacion ?? ""}
                      onChange={(evento) => anotar(item.id, evento.target.value)}
                      placeholder="Observación: lo que se verificó, lo que se corrigió, el ticket…"
                      aria-label={`Observación: ${item.texto}`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="grid gap-3 rounded-md border border-borde bg-atenuado/30 p-3 sm:grid-cols-3">
        <GrupoCampo etiqueta="Resultado del control" htmlFor="conclusion" requerido>
          <Seleccion
            id="conclusion"
            value={conclusion}
            onChange={(evento) => definirConclusion(evento.target.value)}
          >
            <option value="">Elegir…</option>
            {CONCLUSIONES_REGISTRO.map((valor) => (
              <option key={valor} value={valor}>
                {ETIQUETAS_CONCLUSION[valor]}
              </option>
            ))}
          </Seleccion>
        </GrupoCampo>
        <GrupoCampo etiqueta="Observaciones generales" htmlFor="observaciones" className="sm:col-span-2">
          <AreaTexto
            id="observaciones"
            rows={3}
            maxLength={LARGO_MAXIMO_OBSERVACIONES}
            value={observaciones}
            onChange={(evento) => definirObservaciones(evento.target.value)}
            placeholder="Hallazgos, acciones tomadas en el momento, tickets derivados…"
          />
        </GrupoCampo>
      </div>

      {error ? <ErrorDeFormulario error={error} /> : null}

      {/* Una sola fila también en el celular: dos filas de botones fijas abajo
          tapaban la mitad de los ítems que se están completando. */}
      <div className="sticky bottom-0 -mx-1 grid grid-cols-[auto_1fr] gap-2 border-t border-borde bg-fondo/95 px-1 py-2 backdrop-blur sm:flex sm:justify-end">
        <Boton type="button" variante="contorno" cargando={procesando === "guardar"} onClick={alGuardar}>
          <Save aria-hidden /> Guardar
        </Boton>
        <Boton type="button" cargando={procesando === "enviar"} onClick={alEnviar}>
          <Send aria-hidden />
          <span className="sm:hidden">Mandar a firmar</span>
          <span className="hidden sm:inline">Guardar y mandar a firmar</span>
        </Boton>
      </div>
    </div>
  );
}
