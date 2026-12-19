"use client";

import * as React from "react";
import ImagenNext from "next/image";
import { History, Loader2, Paperclip, Plus, Search, SendHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Boton } from "@/components/ui/boton";
import { crearClienteNavegador } from "@/lib/supabase/navegador";
import { CaraOscarin } from "@/components/comunes/cara-oscarin";
import {
  CONSULTAS_IA_POR_DIA,
  EJEMPLOS_IA,
  FUNCION_CONSULTA_IA,
  MAXIMO_ADJUNTOS_IA,
  PESO_MAXIMO_ADJUNTO_IA,
  describirPasoIA,
  grupoDeFechaIA,
  tituloDeConversacion,
  type AdjuntoIA,
  type ConversacionCompleta,
  type ConversacionResumida,
  type MensajeIA,
} from "@/lib/consulta-ia";
import { formatearFecha } from "@/lib/formato";
import { cn } from "@/lib/utilidades";
import { borrarConversacion, leerConversacion } from "./acciones";
import { RespuestaIA } from "./respuesta-ia";

/**
 * Pantalla de la Consulta con IA.
 *
 * LA PREGUNTA SALE DEL NAVEGADOR DIRECTO A LA FUNCIÓN DE SUPABASE, y es
 * la excepción a «los componentes de cliente no consultan Supabase»: una
 * respuesta puede tardar más de un minuto mientras la IA busca, y una
 * acción de servidor en Vercel se corta antes. Del cliente de Supabase se
 * usa solo la sesión (el token), que es lo que la regla permite; lo que
 * se lee, lo lee la función con ese token y RLS se aplica igual.
 *
 * EL HISTORIAL SE SIENTE INSTANTÁNEO porque no espera a la red: la lista
 * llega con la página, cada conversación abierta queda en memoria, y al
 * pasar el mouse sobre una del historial se la pide antes del clic. Una
 * respuesta que llega mientras la persona miraba otra conversación se
 * guarda en la suya y no pisa la que está en pantalla.
 */
export function ConsultaIA({
  historialInicial,
  conversacionInicial,
  nombre,
}: {
  historialInicial: ConversacionResumida[];
  conversacionInicial: ConversacionCompleta | null;
  nombre: string;
}) {
  const [lista, setLista] = React.useState<ConversacionResumida[]>(historialInicial);
  const [convId, setConvId] = React.useState<string | null>(conversacionInicial?.id ?? null);
  const [mensajes, setMensajes] = React.useState<MensajeIA[]>(conversacionInicial?.mensajes ?? []);
  const [abriendo, setAbriendo] = React.useState(false);
  const [filtro, setFiltro] = React.useState("");
  const [panelAbierto, setPanelAbierto] = React.useState(false);
  const [texto, setTexto] = React.useState("");
  const [adjuntos, setAdjuntos] = React.useState<AdjuntoIA[]>([]);
  const [soltando, setSoltando] = React.useState(false);
  const [, forzarDibujo] = React.useReducer((x: number) => x + 1, 0);

  // La conversación en pantalla se identifica por una clave propia: así una
  // respuesta que llega tarde sabe si su conversación sigue a la vista.
  const claveVista = React.useRef(0);
  const pendientes = React.useRef(new Set<number>());
  const cache = React.useRef(new Map<string, Promise<ConversacionCompleta | null>>());
  const cajaTexto = React.useRef<HTMLTextAreaElement>(null);
  const finChat = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (conversacionInicial) cache.current.set(conversacionInicial.id, Promise.resolve(conversacionInicial));
  }, [conversacionInicial]);

  React.useEffect(() => {
    if (!matchMedia("(max-width: 1023px)").matches) cajaTexto.current?.focus();
  }, []);

  const desplazarAlFinal = () => requestAnimationFrame(() => finChat.current?.scrollIntoView({ behavior: "smooth", block: "end" }));

  const cambiarDireccion = (id: string | null) => {
    const destino = id ? `/consulta-ia?c=${id}` : "/consulta-ia";
    if (location.pathname + location.search !== destino) history.replaceState(history.state, "", destino);
  };

  const precargar = (id: string) => {
    if (!cache.current.has(id)) {
      cache.current.set(
        id,
        leerConversacion(id).then((r) => {
          if (r.exito) return r.conversacion;
          cache.current.delete(id);
          return null;
        }),
      );
    }
    return cache.current.get(id)!;
  };

  const abrir = async (id: string) => {
    setPanelAbierto(false);
    if (id === convId && mensajes.length) return;
    const clave = ++claveVista.current;
    setConvId(id);
    setMensajes([]);
    setAbriendo(true);
    cambiarDireccion(id);
    const conversacion = await precargar(id);
    if (claveVista.current !== clave) return;
    setAbriendo(false);
    if (!conversacion) {
      setConvId(null);
      cambiarDireccion(null);
      toast.error("No encontramos esa consulta en su historial.");
      return;
    }
    setMensajes(conversacion.mensajes ?? []);
    desplazarAlFinal();
  };

  const nueva = () => {
    claveVista.current++;
    setConvId(null);
    setMensajes([]);
    setAbriendo(false);
    setPanelAbierto(false);
    cambiarDireccion(null);
    cajaTexto.current?.focus();
  };

  const borrar = async (item: ConversacionResumida) => {
    if (!confirm(`¿Borrar «${item.titulo}» de su historial? No se puede deshacer.`)) return;
    const r = await borrarConversacion(item.id);
    if (!r.exito) {
      toast.error(r.error);
      return;
    }
    cache.current.delete(item.id);
    setLista((l) => l.filter((x) => x.id !== item.id));
    if (item.id === convId) nueva();
    toast.success("Consulta borrada de su historial.");
  };

  const enviar = async (pregunta: string, adj: AdjuntoIA[]) => {
    const clave = claveVista.current;
    if (pendientes.current.has(clave)) return;
    const idPrevio = convId;
    const base: MensajeIA[] = [...mensajes, { rol: "user", texto: pregunta, adjuntos: adj.length ? adj : undefined }];
    setMensajes([...base, { rol: "assistant", texto: "", cargando: true }]);
    pendientes.current.add(clave);
    forzarDibujo();
    desplazarAlFinal();

    let respuesta: MensajeIA;
    let idNuevo: string | null = idPrevio;
    try {
      const supabase = crearClienteNavegador();
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Su sesión venció. Vuelva a ingresar a la Intranet.");
      const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${FUNCION_CONSULTA_IA}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({
          conversacion: idPrevio,
          mensajes: base.map((m) => ({ rol: m.rol, texto: m.texto, error: m.error || undefined, pasos: m.rol === "assistant" ? m.pasos : undefined, adjuntos: m.adjuntos })),
        }),
      });
      const j = await r.json().catch(() => ({}));
      respuesta = j.ok
        ? { rol: "assistant", texto: j.respuesta, pasos: j.pasos }
        : { rol: "assistant", error: true, texto: j.error || "No se pudo consultar ahora. Intente de nuevo.", pasos: j.pasos };
      if (j.conversacion) idNuevo = j.conversacion;
    } catch (e) {
      respuesta = { rol: "assistant", error: true, texto: e instanceof Error ? e.message : "No se pudo conectar. Revise su conexión e intente de nuevo." };
    }
    pendientes.current.delete(clave);

    // Los archivos no viajan al historial: quedan solo por nombre
    const final: MensajeIA[] = [...base.map((m) => (m.adjuntos ? { ...m, adjuntos: m.adjuntos.map((a) => ({ nombre: a.nombre, tipo: a.tipo })) } : m)), respuesta];
    if (idNuevo) {
      const resumen: ConversacionResumida = {
        id: idNuevo,
        titulo: lista.find((x) => x.id === idNuevo)?.titulo ?? tituloDeConversacion(final),
        preguntas: final.filter((m) => m.rol === "user").length,
        actualizado_en: new Date().toISOString(),
      };
      cache.current.set(idNuevo, Promise.resolve({ ...resumen, mensajes: final }));
      setLista((l) => [resumen, ...l.filter((x) => x.id !== idNuevo)]);
    }
    if (claveVista.current === clave) {
      // En pantalla se conservan los archivos de esta sesión, por si hay una repregunta
      setMensajes([...base, respuesta]);
      if (idNuevo) {
        setConvId(idNuevo);
        cambiarDireccion(idNuevo);
      }
      desplazarAlFinal();
    } else {
      toast.success("Llegó la respuesta de una consulta anterior. Está en «Sus consultas».");
    }
    forzarDibujo();
  };

  const alEnviar = (ev?: React.FormEvent) => {
    ev?.preventDefault();
    let t = texto.trim();
    if (!t && !adjuntos.length) return;
    if (pendientes.current.has(claveVista.current)) return;
    if (!t) t = "Revise el archivo adjunto y crúcelo con lo que hay en la Intranet: qué coincide, qué falta y qué diferencias hay.";
    const adj = adjuntos;
    setTexto("");
    setAdjuntos([]);
    if (cajaTexto.current) cajaTexto.current.style.height = "auto";
    void enviar(t, adj);
  };

  const sumarArchivos = async (archivos: File[]) => {
    const nuevos: AdjuntoIA[] = [];
    for (const f of archivos) {
      if (adjuntos.length + nuevos.length >= MAXIMO_ADJUNTOS_IA) {
        toast.error(`Puede adjuntar hasta ${MAXIMO_ADJUNTOS_IA} archivos por pregunta.`);
        break;
      }
      try {
        nuevos.push(await prepararAdjunto(f));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `No se pudo leer «${f.name}».`);
      }
    }
    if (nuevos.length) setAdjuntos((a) => [...a, ...nuevos]);
    cajaTexto.current?.focus();
  };

  const esperando = pendientes.current.has(claveVista.current);
  const filtrada = filtro.trim()
    ? lista.filter((x) => quitarTildes(x.titulo).includes(quitarTildes(filtro.trim())))
    : lista;

  return (
    <div className="grid gap-4 lg:grid-cols-[264px_minmax(0,1fr)]">
      {/* ── Sus consultas ── */}
      <aside
        className={cn(
          "flex-col gap-2 rounded-lg border border-borde bg-tarjeta p-2.5 lg:sticky lg:top-[7.5rem] lg:flex lg:max-h-[calc(100dvh-9rem)]",
          panelAbierto ? "flex max-h-[60dvh]" : "hidden",
        )}
        aria-label="Sus consultas"
      >
        <Boton onClick={nueva} className="w-full justify-start" tamano="normal">
          <Plus /> Nueva consulta
        </Boton>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-atenuado-contraste" aria-hidden />
          <input
            type="search"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            placeholder="Buscar en sus consultas…"
            aria-label="Buscar en sus consultas"
            autoComplete="off"
            className="h-8 w-full rounded-md border border-borde bg-fondo pl-8 pr-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-anillo"
          />
        </div>
        <nav className="-mx-1 min-h-16 flex-1 overflow-y-auto px-1" aria-label="Consultas anteriores">
          {filtrada.length === 0 ? (
            <p className="px-2 py-3 text-xs text-atenuado-contraste">
              {filtro ? "Ninguna consulta suya tiene ese texto." : "Todavía no hizo consultas. Las que haga van a quedar guardadas acá."}
            </p>
          ) : (
            agrupar(filtrada).map(([grupo, items]) => (
              <div key={grupo} className="mb-1">
                <p className="px-2 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-atenuado-contraste">{grupo}</p>
                {items.map((item) => (
                  <div key={item.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => void abrir(item.id)}
                      onMouseEnter={() => void precargar(item.id)}
                      onFocus={() => void precargar(item.id)}
                      aria-current={item.id === convId ? "true" : undefined}
                      title={item.titulo}
                      className={cn(
                        "w-full rounded-md border-l-2 border-transparent py-1.5 pl-2 pr-8 text-left transition-colors hover:bg-acento",
                        item.id === convId && "border-primario bg-primario/10 hover:bg-primario/10",
                      )}
                    >
                      <span className="line-clamp-2 text-xs font-medium leading-snug">{item.titulo}</span>
                      <span className="mt-0.5 block text-[11px] text-atenuado-contraste">
                        {cuando(item.actualizado_en)}
                        {item.preguntas > 1 ? ` · ${item.preguntas} preguntas` : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void borrar(item)}
                      aria-label={`Borrar «${item.titulo}» de su historial`}
                      title="Borrar de su historial"
                      className="absolute right-1 top-1.5 rounded p-1 text-atenuado-contraste opacity-0 transition-opacity hover:bg-atenuado hover:text-destructivo focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ))
          )}
        </nav>
        <p className="border-t border-borde px-2 pt-2 text-[11px] text-atenuado-contraste">Solo usted ve sus consultas.</p>
      </aside>

      {/* ── Conversación ── */}
      <section className="min-w-0">
        <div className="mb-3 flex items-center gap-2 lg:hidden">
          <Boton variante="contorno" tamano="pequeno" onClick={() => setPanelAbierto((x) => !x)} aria-expanded={panelAbierto}>
            <History /> Sus consultas
          </Boton>
          <Boton variante="fantasma" tamano="pequeno" onClick={nueva}>
            <Plus /> Nueva
          </Boton>
        </div>

        <div className="space-y-3 pb-3" aria-live="polite">
          {abriendo ? (
            <div className="flex items-center gap-2 rounded-lg border border-borde bg-tarjeta p-4 text-xs text-atenuado-contraste">
              <Loader2 className="size-4 animate-spin" /> Abriendo la consulta…
            </div>
          ) : mensajes.length === 0 ? (
            <Bienvenida nombre={nombre} alElegir={(t) => void enviar(t, [])} />
          ) : (
            mensajes.map((m, k) =>
              m.rol === "user" ? (
                <div key={k} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-texto px-3.5 py-2 text-[13px] text-fondo">
                    {m.adjuntos?.length ? (
                      <div className="mb-1 flex flex-wrap gap-1">
                        {m.adjuntos.map((a, i) => (
                          <span key={i} className="inline-flex items-center gap-1 rounded bg-fondo/15 px-1.5 py-0.5 text-[11px]">
                            <Paperclip className="size-3" /> {a.nombre}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <p className="whitespace-pre-wrap">{m.texto}</p>
                  </div>
                </div>
              ) : m.cargando ? (
                <Buscando key={k} />
              ) : (
                <div
                  key={k}
                  className={cn(
                    "rounded-lg border p-4",
                    m.error ? "border-destructivo/30 bg-destructivo/5 text-xs text-destructivo" : "border-borde bg-tarjeta",
                  )}
                >
                  {k === mensajes.length - 1 ? (
                    <ImagenNext src={`/oscarin-${poseDeRespuesta(m)}.svg`} alt="" aria-hidden width={72} height={88} unoptimized
                      className="float-right -mr-1 -mt-2 mb-1 ml-3" />
                  ) : null}
                  {m.error ? (
                    <p>{m.texto}</p>
                  ) : (
                    <>
                      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-atenuado-contraste">
                        <CaraOscarin tamano={18} /> Oscarin
                      </div>
                      <RespuestaIA texto={m.texto} />
                    </>
                  )}
                  {m.pasos?.length ? (
                    <details className="mt-3 border-t border-borde pt-2 text-[11px] text-atenuado-contraste">
                      <summary className="cursor-pointer select-none">
                        Cómo lo buscó ({m.pasos.length} paso{m.pasos.length > 1 ? "s" : ""})
                      </summary>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {m.pasos.map((p, i) => (
                          <li key={i}>
                            {describirPasoIA(p)}
                            {p.error ? <i> — {p.error}</i> : null}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              ),
            )
          )}
          <div ref={finChat} />
        </div>

        {/* ── Caja de pregunta ── */}
        <form
          onSubmit={alEnviar}
          onDragEnter={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setSoltando(true); } }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
          onDragLeave={() => setSoltando(false)}
          onDrop={(e) => {
            setSoltando(false);
            const fs = Array.from(e.dataTransfer.files);
            if (fs.length) { e.preventDefault(); void sumarArchivos(fs); }
          }}
          className={cn(
            "sticky bottom-3 z-10 rounded-xl border border-borde bg-tarjeta p-2 shadow-lg",
            soltando && "outline-dashed outline-2 outline-offset-2 outline-primario",
          )}
        >
          {adjuntos.length ? (
            <div className="mb-1.5 flex flex-wrap gap-1 px-1">
              {adjuntos.map((a, i) => (
                <span key={i} className="inline-flex items-center gap-1 rounded-md bg-atenuado px-2 py-0.5 text-[11px]">
                  <Paperclip className="size-3" /> {a.nombre}
                  <button type="button" onClick={() => setAdjuntos((x) => x.filter((_, j) => j !== i))} aria-label={`Quitar ${a.nombre}`} className="rounded hover:text-destructivo">
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="flex items-end gap-1.5">
            <label className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-atenuado-contraste hover:bg-acento" title="Adjuntar un PDF, una foto, un Excel o un CSV">
              <Paperclip className="size-4" />
              <span className="sr-only">Adjuntar archivo</span>
              <input
                type="file"
                multiple
                hidden
                accept=".pdf,image/*,.xlsx,.xls,.xlsm,.ods,.csv,.txt,.tsv"
                onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void sumarArchivos(fs); }}
              />
            </label>
            <textarea
              ref={cajaTexto}
              rows={1}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
              }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); alEnviar(); } }}
              onPaste={(e) => {
                const fs = Array.from(e.clipboardData.items).filter((it) => it.kind === "file").map((it) => it.getAsFile()).filter((f): f is File => Boolean(f));
                if (fs.length) { e.preventDefault(); void sumarArchivos(fs); }
              }}
              placeholder="Pregunte lo que necesite: una no conformidad, un ticket, un activo, un pago, un documento…"
              aria-label="Su pregunta"
              autoComplete="off"
              className="max-h-[180px] min-h-9 flex-1 resize-none bg-transparent px-1 py-2 text-[13px] outline-none placeholder:text-atenuado-contraste"
            />
            <Boton type="submit" tamano="icono" cargando={esperando} aria-label="Preguntar" disabled={!texto.trim() && !adjuntos.length}>
              {!esperando ? <SendHorizontal /> : null}
            </Boton>
          </div>
          <p className="mt-1 px-1 text-[10px] text-atenuado-contraste">
            Enter envía · Shift+Enter cambia de línea · Revise los registros enlazados antes de usar un dato importante · Hasta {CONSULTAS_IA_POR_DIA} consultas por día.
          </p>
        </form>
      </section>
    </div>
  );
}

function Bienvenida({ nombre, alElegir }: { nombre: string; alElegir: (texto: string) => void }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-borde bg-tarjeta px-5 py-8 text-center sm:px-10">
      <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 size-72 -translate-x-1/2 rounded-full bg-primario/15 blur-3xl" />
      <div className="relative">
        <ImagenNext src="/oscarin-saluda.svg" alt="" aria-hidden width={96} height={118} unoptimized className="mx-auto mb-2" />
        <h2 className="text-lg font-semibold tracking-tight">
          {nombre ? `${nombre.split(" ")[0]}, ¿qué necesita saber?` : "¿Qué necesita saber?"}
        </h2>
        <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-atenuado-contraste">
          Soy Oscarin. Pregúnteme con sus palabras: busco en toda la Intranet —calidad, tickets, activos, personas, proveedores, Tesorería, Comex, Flota y el Histórico Hansa—
          y le respondo con enlaces a cada registro. Solo veo lo que usted puede ver.
        </p>
        <div className="mx-auto mt-5 grid max-w-2xl gap-2 sm:grid-cols-2">
          {EJEMPLOS_IA.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => alElegir(e)}
              className="rounded-lg border border-borde bg-fondo px-3 py-2 text-left text-xs transition-colors hover:border-primario/50 hover:bg-acento"
            >
              {e}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Pose de Oscarin según lo que respondió: pulgar arriba, no encontró, dato cerrado o festejo. */
function poseDeRespuesta(m: MensajeIA) {
  const t = m.texto || "";
  if (m.error || /no encontr|no hay (datos|registros|resultados|ning)|no aparece|no pude|sin resultados/i.test(t)) return "no-encontro";
  if (/no se consulta|no tiene acceso|no corresponde/i.test(t)) return "cerrado";
  if (/super(ó|aron|amos|a) (el|la|los) (objetivo|meta)|por encima (del|de la) (objetivo|meta)|r[eé]cord/i.test(t)) return "festeja";
  return "listo";
}

/** La espera se cuenta en segundos: una barra que gira sin decir cuánto va se lee como colgada. */
function Buscando() {
  const [segundos, setSegundos] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const etapa = segundos < 6 ? "Entendiendo la pregunta…" : segundos < 20 ? "Buscando en la Intranet…" : segundos < 45 ? "Revisando los registros encontrados…" : "Armando la respuesta…";
  return (
    <div role="status" className="flex items-end gap-3">
      {/* Oscarin pensando en su butaca alta: el mismo dibujo de la app de Oscarin y de los informes */}
      <ImagenNext src={`/oscarin-${segundos >= 30 ? "reloj" : segundos >= 3 ? "busca-intranet" : "pensando"}.svg`} alt="" aria-hidden width={84} height={103} unoptimized className="shrink-0" />
      <div className="mb-5 rounded-lg border border-borde bg-tarjeta p-3 text-xs">
        <p className="font-medium">{etapa}</p>
        <p className="text-atenuado-contraste">{segundos} s · puede tardar hasta un minuto en consultas grandes.</p>
      </div>
    </div>
  );
}

function agrupar(items: ConversacionResumida[]): [string, ConversacionResumida[]][] {
  const grupos = new Map<string, ConversacionResumida[]>();
  for (const x of items) {
    const g = grupoDeFechaIA(x.actualizado_en);
    grupos.set(g, [...(grupos.get(g) ?? []), x]);
  }
  return Array.from(grupos.entries());
}

function cuando(valor: string) {
  const g = grupoDeFechaIA(valor);
  if (g === "Hoy" || g === "Ayer") {
    return new Date(valor).toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit", timeZone: "America/Asuncion" });
  }
  return formatearFecha(valor);
}

const quitarTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// ── Archivos adjuntos ──
const leerComo = (f: File, modo: "url" | "texto" | "buffer") =>
  new Promise<string | ArrayBuffer>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string | ArrayBuffer);
    r.onerror = () => mal(r.error);
    if (modo === "texto") r.readAsText(f);
    else if (modo === "buffer") r.readAsArrayBuffer(f);
    else r.readAsDataURL(f);
  });

async function achicarImagen(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(img.width * k);
    lienzo.height = Math.round(img.height * k);
    lienzo.getContext("2d")!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

// La librería de Excel se carga recién cuando alguien adjunta una planilla: no tiene por qué viajar con la página.
type LectorExcel = { read: (d: ArrayBuffer, o: object) => { SheetNames: string[]; Sheets: Record<string, unknown> }; utils: { sheet_to_csv: (h: unknown, o: object) => string } };
async function cargarLectorExcel(): Promise<LectorExcel> {
  const w = window as unknown as { XLSX?: LectorExcel };
  if (w.XLSX) return w.XLSX;
  await new Promise<void>((ok, mal) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
    s.onload = () => ok();
    s.onerror = () => mal(new Error("No se pudo cargar el lector de Excel."));
    document.head.appendChild(s);
  });
  return w.XLSX!;
}

async function prepararAdjunto(f: File): Promise<AdjuntoIA> {
  const nombre = f.name && f.name !== "image.png" ? f.name : `captura-${new Date().toTimeString().slice(0, 8).replace(/:/g, "")}.png`;
  const ext = (nombre.split(".").pop() || "").toLowerCase();
  if (f.size > PESO_MAXIMO_ADJUNTO_IA) throw new Error(`«${nombre}» pesa más de 10 MB.`);
  if (f.type === "application/pdf" || ext === "pdf") {
    return { nombre, tipo: "application/pdf", datos: String(await leerComo(f, "url")).split(",")[1] };
  }
  if (/^image\//.test(f.type) || /^(jpe?g|png|webp|gif|heic)$/.test(ext)) {
    const grande = f.size > 3.5 * 1024 * 1024 || !/^image\/(jpeg|png|webp|gif)$/.test(f.type);
    return grande
      ? { nombre, tipo: "image/jpeg", datos: await achicarImagen(f) }
      : { nombre, tipo: f.type, datos: String(await leerComo(f, "url")).split(",")[1] };
  }
  if (/^(xlsx|xls|xlsm|ods)$/.test(ext)) {
    const XLSX = await cargarLectorExcel();
    const libro = XLSX.read(await leerComo(f, "buffer") as ArrayBuffer, { type: "array", cellDates: true });
    const texto = libro.SheetNames.map((h) => `--- Hoja «${h}» ---\n` + XLSX.utils.sheet_to_csv(libro.Sheets[h], { FS: ";", blankrows: false })).join("\n");
    return { nombre, tipo: "text/csv", texto };
  }
  if (/^(csv|txt|tsv|json|xml)$/.test(ext) || /^text\//.test(f.type)) {
    return { nombre, tipo: "text/plain", texto: String(await leerComo(f, "texto")) };
  }
  throw new Error(`«${nombre}»: solo PDF, fotos, Excel, CSV o texto.`);
}
