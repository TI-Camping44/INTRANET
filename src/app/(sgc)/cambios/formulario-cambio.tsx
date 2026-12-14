"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Boton } from "@/components/ui/boton";
import { AreaTexto, Entrada, GrupoCampo, Seleccion } from "@/components/ui/campo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { ErrorDeFormulario } from "@/components/ui/error-de-formulario";
import { AvisoDeCambiosSinGuardar } from "@/components/ui/aviso-cambios-sin-guardar";
import { actualizarCambio, crearCambio } from "@/app/(sgc)/cambios/acciones";

interface Opcion {
  id: string;
  nombre?: string;
  codigo?: string;
  nombre_completo?: string;
}

export interface CambioInicial {
  id: string;
  titulo: string;
  responsable_id: string | null;
  proposito: string;
  impacto_integridad_sgc: string;
  recursos_necesarios: string;
  comunicacion_destinatarios: string[] | null;
  comunicacion_cuando: string;
  comunicacion_canal: string;
  indicador_exito: string;
  criterio_exito: string;
  fecha_revision: string;
  seguimiento_metodo: string;
  eficacia_metodo: string;
  fecha_evaluacion_eficacia: string;
}

/** Una fila del plan de comunicación, con su identidad propia. */
interface Destinatario {
  clave: number;
  valor: string;
}

/**
 * Alta y edición de un cambio significativo.
 *
 * EL ORDEN ES EL DEL PROCEDIMIENTO, no el de la tabla: qué se cambia,
 * para qué, qué hace falta, a quién se avisa, y cómo se va a saber si
 * funcionó. Quien lo completa de arriba abajo termina habiendo pensado
 * el cambio, que es el punto.
 *
 * ES EL MISMO FORMULARIO PARA ALTA Y EDICIÓN. Dos formularios con los
 * mismos campos son dos lugares donde agregar el campo siguiente, y uno
 * de los dos se olvida.
 *
 * QUÉ SALIÓ EL 14 DE DICIEMBRE, por pedido de Calidad: el tipo de
 * cambio, el proceso afectado, las responsabilidades a asignar y la
 * casilla de material controlado con su impacto en la trazabilidad. El
 * propósito y las consecuencias potenciales, que eran dos campos,
 * quedaron en uno solo. Las columnas siguen en la base; lo que se sacó
 * es la pregunta.
 */
export function FormularioCambio({
  personas,
  inicial,
}: {
  personas: Opcion[];
  inicial?: CambioInicial;
}) {
  const router = useRouter();
  const [enviando, definirEnviando] = React.useState(false);
  const [error, definirError] = React.useState<string | null>(null);

  // EL PLAN DE COMUNICACIÓN ARRANCA CON UNO. Es lo que pidió Calidad:
  // uno por omisión y el botón para sumar los que hagan falta. Las filas
  // son controladas y llevan su propia clave, no el índice: con el
  // índice, borrar la primera le corre el valor a todas las de abajo.
  const [destinatarios, definirDestinatarios] = React.useState<Destinatario[]>(() => {
    const cargados = (inicial?.comunicacion_destinatarios ?? []).filter((uno) => uno.trim());
    const base = cargados.length > 0 ? cargados : [""];
    return base.map((valor, posicion) => ({ clave: posicion, valor }));
  });

  // LA CLAVE SALE DE LAS FILAS Y NO DE UN CONTADOR APARTE. Con un `ref`
  // que se incrementaba adentro del actualizador de estado, React en
  // modo estricto lo ejecutaba dos veces y las claves saltaban de 0 a 2:
  // un actualizador tiene que ser puro. Acá se calcula de lo que ya hay,
  // así la misma entrada da siempre el mismo resultado.
  function agregarDestinatario() {
    definirDestinatarios((filas) => [
      ...filas,
      { clave: filas.reduce((mayor, fila) => Math.max(mayor, fila.clave), -1) + 1, valor: "" },
    ]);
  }

  function quitarDestinatario(clave: number) {
    definirDestinatarios((filas) =>
      filas.length <= 1 ? filas : filas.filter((fila) => fila.clave !== clave),
    );
  }

  function escribirDestinatario(clave: number, valor: string) {
    definirDestinatarios((filas) =>
      filas.map((fila) => (fila.clave === clave ? { ...fila, valor } : fila)),
    );
  }

  async function guardar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    definirEnviando(true);
    definirError(null);

    const datos = new FormData(evento.currentTarget);
    const resultado = inicial
      ? await actualizarCambio(inicial.id, datos)
      : await crearCambio(datos);

    definirEnviando(false);

    if (!resultado.exito) {
      definirError(resultado.error);
      return;
    }

    toast.success(resultado.mensaje ?? "Guardado.");
    router.push(inicial ? `/cambios/${inicial.id}` : `/cambios/${resultado.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={guardar}>
      <Tarjeta className="p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <GrupoCampo
            etiqueta="Título del cambio"
            htmlFor="titulo"
            requerido
            className="sm:col-span-2"
          >
            <Entrada
              id="titulo"
              name="titulo"
              defaultValue={inicial?.titulo}
              placeholder="Mudanza del depósito de material controlado a la nueva sede"
              required
              minLength={5}
            />
          </GrupoCampo>

          {/* El propósito y las consecuencias eran dos campos y Calidad
              los unificó: se piensan juntos y se escribían en dos
              recuadros que terminaban repitiéndose. */}
          <GrupoCampo
            etiqueta="Propósito del cambio y consecuencias potenciales"
            htmlFor="proposito"
            requerido
            className="sm:col-span-2"
            ayuda="Para qué se hace, qué se espera conseguir, y qué puede salir mal y a quién afectaría."
          >
            <AreaTexto
              id="proposito"
              name="proposito"
              defaultValue={inicial?.proposito}
              rows={4}
              required
              minLength={15}
            />
          </GrupoCampo>

          <GrupoCampo
            etiqueta="Impacto en la integridad del SGC"
            htmlFor="impacto_integridad_sgc"
            requerido
            className="sm:col-span-2"
            ayuda="Qué procesos, documentos, indicadores o habilitaciones quedan alcanzados."
          >
            <AreaTexto
              id="impacto_integridad_sgc"
              name="impacto_integridad_sgc"
              defaultValue={inicial?.impacto_integridad_sgc}
              rows={3}
              required
              minLength={15}
            />
          </GrupoCampo>

          <GrupoCampo
            etiqueta="Recursos e información necesarios"
            htmlFor="recursos_necesarios"
            requerido
          >
            <AreaTexto
              id="recursos_necesarios"
              name="recursos_necesarios"
              defaultValue={inicial?.recursos_necesarios}
              rows={3}
              required
              minLength={10}
            />
          </GrupoCampo>

          <GrupoCampo
            etiqueta="Responsable del cambio"
            htmlFor="responsable_id"
            ayuda="Quien lo lleva adelante y responde por su implementación."
          >
            <Seleccion
              id="responsable_id"
              name="responsable_id"
              defaultValue={inicial?.responsable_id ?? ""}
            >
              <option value="">Sin asignar</option>
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.nombre_completo}
                </option>
              ))}
            </Seleccion>
          </GrupoCampo>
        </div>

        {/* Plan de comunicación: separado en partes porque en un solo
            párrafo siempre falta una de las tres. Los destinatarios
            admiten varios; el cuándo y el canal siguen siendo uno. */}
        <div className="mt-5 border-t border-borde pt-4">
          <p className="text-xs font-medium">
            Plan de comunicación <span aria-hidden className="text-primario">*</span>
            <span className="sr-only"> (obligatorio)</span>
          </p>
          <p className="mb-3 mt-0.5 text-[11px] text-atenuado-contraste">
            A quiénes, cuándo y por qué canal.
          </p>

          <div className="space-y-2">
            {destinatarios.map((fila, posicion) => (
              <div key={fila.clave} className="flex items-end gap-2">
                {/* SOLO EL PRIMERO LLEVA ETIQUETA VISIBLE; los demás la
                    llevan igual, para el lector de pantalla, porque una
                    etiqueta vacía deja al campo sin nombre accesible y
                    quien no ve la pantalla escucharía tres «editar
                    texto» seguidos sin saber qué son. */}
                {posicion === 0 ? (
                  <GrupoCampo
                    etiqueta="A quiénes"
                    htmlFor={`comunicacion_destinatario_${fila.clave}`}
                    requerido
                    className="flex-1"
                  >
                    <Entrada
                      id={`comunicacion_destinatario_${fila.clave}`}
                      name="comunicacion_destinatario"
                      value={fila.valor}
                      onChange={(evento) => escribirDestinatario(fila.clave, evento.target.value)}
                      placeholder="Depósito"
                      required
                      minLength={3}
                    />
                  </GrupoCampo>
                ) : (
                  <Entrada
                    id={`comunicacion_destinatario_${fila.clave}`}
                    name="comunicacion_destinatario"
                    aria-label={`Destinatario ${posicion + 1}`}
                    value={fila.valor}
                    onChange={(evento) => escribirDestinatario(fila.clave, evento.target.value)}
                    placeholder="Ventas"
                    required
                    minLength={3}
                    className="flex-1"
                  />
                )}

                {/* La papelera aparece recién con el segundo: con uno
                    solo, borrarlo dejaría el plan sin destinatario. */}
                {destinatarios.length > 1 ? (
                  <Boton
                    type="button"
                    variante="fantasma"
                    tamano="icono"
                    onClick={() => quitarDestinatario(fila.clave)}
                    aria-label={`Quitar el destinatario ${posicion + 1}`}
                  >
                    <Trash2 />
                  </Boton>
                ) : null}
              </div>
            ))}
          </div>

          <Boton
            type="button"
            variante="contorno"
            tamano="pequeno"
            className="mt-2"
            onClick={agregarDestinatario}
          >
            <Plus /> Agregar destinatario
          </Boton>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <GrupoCampo etiqueta="Cuándo" htmlFor="comunicacion_cuando" requerido>
              <Entrada
                id="comunicacion_cuando"
                name="comunicacion_cuando"
                defaultValue={inicial?.comunicacion_cuando}
                placeholder="Una semana antes de la mudanza"
                required
                minLength={3}
              />
            </GrupoCampo>
            <GrupoCampo etiqueta="Por qué canal" htmlFor="comunicacion_canal" requerido>
              <Entrada
                id="comunicacion_canal"
                name="comunicacion_canal"
                defaultValue={inicial?.comunicacion_canal}
                placeholder="Publicación en la Intranet y reunión de área"
                required
                minLength={3}
              />
            </GrupoCampo>
          </div>
        </div>

        {/* Antes de implementar. Sin esto el cambio no se puede aprobar, y
            es lo que separa este módulo de una lista de avisos.

            REVISAR LOS RESULTADOS Y EVALUAR LA EFICACIA SON DOS MOMENTOS,
            y por eso son dos fechas: en la primera se mira si el
            indicador dio lo esperado, en la segunda si el cambio sirvió.
            Un cambio puede dar bien el indicador y no haber servido. */}
        <div className="mt-5 border-t border-borde pt-4">
          <p className="text-xs font-medium">
            Cómo se va a saber si funcionó <span aria-hidden className="text-primario">*</span>
            <span className="sr-only"> (obligatorio)</span>
          </p>
          <p className="mb-3 mt-0.5 text-[11px] text-atenuado-contraste">
            Se define antes de implementar, no después.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <GrupoCampo etiqueta="Indicador" htmlFor="indicador_exito" requerido>
              <Entrada
                id="indicador_exito"
                name="indicador_exito"
                defaultValue={inicial?.indicador_exito}
                placeholder="Diferencias en el conteo cíclico"
                required
                minLength={5}
              />
            </GrupoCampo>
            <GrupoCampo etiqueta="Criterio de éxito" htmlFor="criterio_exito" requerido>
              <Entrada
                id="criterio_exito"
                name="criterio_exito"
                defaultValue={inicial?.criterio_exito}
                placeholder="Cero diferencias en dos conteos seguidos"
                required
                minLength={5}
              />
            </GrupoCampo>

            <GrupoCampo
              etiqueta="Cómo se hará el seguimiento y se revisarán los resultados"
              htmlFor="seguimiento_metodo"
              requerido
              className="sm:col-span-2"
              ayuda="Quién lo mira, con qué periodicidad y de dónde sale el dato."
            >
              <AreaTexto
                id="seguimiento_metodo"
                name="seguimiento_metodo"
                defaultValue={inicial?.seguimiento_metodo}
                rows={3}
                required
                minLength={10}
              />
            </GrupoCampo>

            <GrupoCampo
              etiqueta="Fecha de revisión de los resultados"
              htmlFor="fecha_revision"
              requerido
              ayuda="Cuándo se miran los resultados del cambio."
            >
              <Entrada
                id="fecha_revision"
                name="fecha_revision"
                type="date"
                defaultValue={inicial?.fecha_revision}
                required
              />
            </GrupoCampo>

            <GrupoCampo
              etiqueta="Fecha de evaluación de la eficacia"
              htmlFor="fecha_evaluacion_eficacia"
              requerido
              ayuda="Cuándo se decide si el cambio sirvió."
            >
              <Entrada
                id="fecha_evaluacion_eficacia"
                name="fecha_evaluacion_eficacia"
                type="date"
                defaultValue={inicial?.fecha_evaluacion_eficacia}
                required
              />
            </GrupoCampo>

            <GrupoCampo
              etiqueta="Cómo se evaluará la eficacia"
              htmlFor="eficacia_metodo"
              requerido
              className="sm:col-span-2"
              ayuda="Con qué se va a decidir si el cambio sirvió, más allá de que el indicador haya dado bien."
            >
              <AreaTexto
                id="eficacia_metodo"
                name="eficacia_metodo"
                defaultValue={inicial?.eficacia_metodo}
                rows={3}
                required
                minLength={10}
              />
            </GrupoCampo>
          </div>
        </div>

        <AvisoDeCambiosSinGuardar />
        {error ? <ErrorDeFormulario error={error} className="mt-4" /> : null}

        <div className="mt-6 flex justify-end gap-2">
          <Boton type="button" variante="contorno" onClick={() => router.back()}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={enviando}>
            {inicial ? "Guardar cambios" : "Registrar el cambio"}
          </Boton>
        </div>
      </Tarjeta>
    </form>
  );
}
