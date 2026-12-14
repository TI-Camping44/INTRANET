"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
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
  indicador_exito: string;
  criterio_exito: string;
  fecha_revision: string;
  seguimiento_metodo: string;
}

/**
 * Alta y edición de un cambio significativo.
 *
 * EL ORDEN ES EL DEL PROCEDIMIENTO, no el de la tabla: qué se cambia,
 * para qué, qué hace falta, y cómo se va a saber si funcionó. Quien lo
 * completa de arriba abajo termina habiendo pensado el cambio, que es el
 * punto.
 *
 * ES EL MISMO FORMULARIO PARA ALTA Y EDICIÓN. Dos formularios con los
 * mismos campos son dos lugares donde agregar el campo siguiente, y uno
 * de los dos se olvida.
 *
 * QUÉ SALIÓ EL 14 DE DICIEMBRE, por pedido de Calidad, en dos vueltas
 * del mismo día. En la primera: el tipo de cambio, el proceso afectado,
 * las responsabilidades a asignar y la casilla de material controlado
 * con su impacto en la trazabilidad; el propósito y las consecuencias
 * potenciales, que eran dos campos, quedaron en uno solo. En la segunda:
 * el plan de comunicación entero —a quiénes, cuándo y por qué canal— y
 * los dos campos de evaluación de la eficacia, que habían entrado esa
 * misma mañana. Las columnas siguen en la base; lo que se sacó es la
 * pregunta.
 *
 * LO QUE QUEDA DEL SEGUIMIENTO ES UN SOLO MOMENTO. Antes eran dos
 * fechas —revisar los resultados y evaluar la eficacia—; hoy queda la
 * revisión, que es lo que convierte esto en un seguimiento y no en un
 * aviso. Si el cambio sirvió se declara al cerrarlo, en la ficha.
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

        {/* Antes de implementar. Sin esto el cambio no se puede aprobar, y
            es lo que separa este módulo de una lista de avisos. */}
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
