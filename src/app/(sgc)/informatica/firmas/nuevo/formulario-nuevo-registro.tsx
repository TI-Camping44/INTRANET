"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";

import { Boton } from "@/components/ui/boton";
import { AreaTexto, Entrada, GrupoCampo, Seleccion } from "@/components/ui/campo";
import { ErrorDeFormulario } from "@/components/ui/error-de-formulario";
import { crearRegistro } from "@/app/(sgc)/informatica/firmas/acciones";
import {
  ETIQUETAS_TIPO_REGISTRO,
  MAXIMO_ITEMS_REGISTRO,
  RESPUESTAS_PREDEFINIDAS,
  TIPOS_REGISTRO_FIRMA,
  armarItemsDesdeTexto,
} from "@/lib/firmas";

export interface AccionDeNcElegible {
  id: string;
  codigo: string;
  descripcion: string;
}

/**
 * Alta de un registro para firmar. Pide lo mínimo para armarlo —qué es,
 * qué se controla y de qué acción de NC es evidencia— y lleva a la ficha,
 * donde se completa el control y se agrega quién firma.
 *
 * Los ítems se escriben uno por renglón, como se escribe una lista en un
 * papel: un formulario con un botón por ítem no sirve para pegar los
 * cuarenta equipos de un sector.
 */
export function FormularioNuevoRegistro({ acciones }: { acciones: AccionDeNcElegible[] }) {
  const router = useRouter();
  const [items, definirItems] = React.useState("");
  const [procesando, definirProcesando] = React.useState(false);
  const [error, definirError] = React.useState<string | null>(null);

  const cantidad = armarItemsDesdeTexto(items, []).length;

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    definirProcesando(true);
    definirError(null);
    const respuesta = await crearRegistro(new FormData(evento.currentTarget));
    if (respuesta.exito && respuesta.id) {
      toast.success(respuesta.mensaje ?? "Registro creado.");
      router.push(`/informatica/firmas/${respuesta.id}`);
      return;
    }
    definirProcesando(false);
    if (!respuesta.exito) definirError(respuesta.error);
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <GrupoCampo etiqueta="Tipo" htmlFor="tipo" requerido>
          <Seleccion id="tipo" name="tipo" required defaultValue="">
            <option value="" disabled>
              Elegir…
            </option>
            {TIPOS_REGISTRO_FIRMA.map((tipo) => (
              <option key={tipo} value={tipo}>
                {ETIQUETAS_TIPO_REGISTRO[tipo]}
              </option>
            ))}
          </Seleccion>
        </GrupoCampo>
        <GrupoCampo etiqueta="Título" htmlFor="titulo" requerido className="sm:col-span-2">
          <Entrada id="titulo" name="titulo" required minLength={5} maxLength={200} placeholder="Control mensual de licencias — enero 2027" />
        </GrupoCampo>
      </div>

      <GrupoCampo etiqueta="Descripción" htmlFor="descripcion" ayuda="Qué se controla y con qué criterio. La lee quien firma.">
        <AreaTexto id="descripcion" name="descripcion" rows={2} maxLength={2000} placeholder="Qué se controla, contra qué y cómo…" />
      </GrupoCampo>

      <GrupoCampo
        etiqueta="Datos de cabecera"
        htmlFor="encabezado"
        ayuda="Uno por renglón, con dos puntos: «Equipo: C44-NB-037». Opcional."
      >
        <AreaTexto id="encabezado" name="encabezado" rows={3} placeholder={"Período: enero 2027\nSector: Depósito"} />
      </GrupoCampo>

      <div className="grid gap-3 sm:grid-cols-3">
        <GrupoCampo
          etiqueta="Ítems a controlar"
          htmlFor="items"
          requerido
          className="sm:col-span-2"
          ayuda={`Uno por renglón. Un renglón que empieza con «#» abre una sección. ${cantidad} ítem(s), máximo ${MAXIMO_ITEMS_REGISTRO}.`}
        >
          <AreaTexto
            id="items"
            name="items"
            required
            rows={10}
            value={items}
            onChange={(evento) => definirItems(evento.target.value)}
            placeholder={"# A. Cuentas\nCuentas de desvinculados sin licencia\nCuentas compartidas revisadas"}
          />
        </GrupoCampo>
        <GrupoCampo etiqueta="Respuesta de cada ítem" htmlFor="respuestas" requerido>
          <Seleccion id="respuestas" name="respuestas" required defaultValue="conforme">
            {RESPUESTAS_PREDEFINIDAS.map((respuesta) => (
              <option key={respuesta.clave} value={respuesta.clave}>
                {respuesta.etiqueta}
              </option>
            ))}
          </Seleccion>
        </GrupoCampo>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium">Evidencia de (acciones de no conformidades abiertas)</legend>
        {acciones.length === 0 ? (
          <p className="text-xs text-atenuado-contraste">No hay acciones de no conformidades abiertas.</p>
        ) : (
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-borde p-2">
            {acciones.map((accion) => (
              <label key={accion.id} className="flex items-start gap-2 rounded px-1 py-1 text-xs hover:bg-acento">
                <input type="checkbox" name="nc_accion_ids" value={accion.id} className="mt-0.5" />
                <span>
                  <span className="font-semibold">{accion.codigo}</span> · {accion.descripcion}
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <ErrorDeFormulario error={error} />

      <div className="flex justify-end">
        <Boton type="submit" cargando={procesando}>
          <Plus aria-hidden /> Crear registro
        </Boton>
      </div>
    </form>
  );
}
