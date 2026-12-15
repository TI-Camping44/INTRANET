"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PenLine } from "lucide-react";

import { Boton } from "@/components/ui/boton";
import { AreaTexto, GrupoCampo } from "@/components/ui/campo";
import { ErrorDeFormulario } from "@/components/ui/error-de-formulario";
import { firmarRegistro } from "@/app/(sgc)/mis-firmas/acciones";
import { LARGO_MAXIMO_COMENTARIO_FIRMA } from "@/lib/firmas";

/**
 * La firma. Queda registrado quién firmó —la cuenta de la sesión— y
 * cuándo; el comentario es opcional y sirve para dejar una salvedad.
 */
export function FormularioFirma({
  registroId,
  rolFirma,
  nombre,
}: {
  registroId: string;
  rolFirma: string;
  nombre: string;
}) {
  const router = useRouter();
  const [procesando, definirProcesando] = React.useState(false);
  const [error, definirError] = React.useState<string | null>(null);

  async function firmar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    definirProcesando(true);
    definirError(null);
    const respuesta = await firmarRegistro(registroId, new FormData(evento.currentTarget));
    definirProcesando(false);
    if (respuesta.exito) {
      toast.success(respuesta.mensaje ?? "Firma registrada.");
      router.refresh();
    } else {
      definirError(respuesta.error);
      toast.error(respuesta.error);
    }
  }

  return (
    <form onSubmit={firmar} className="space-y-3 rounded-md border border-primario/40 bg-primario/5 p-3">
      <p className="text-xs">
        Firma como <span className="font-semibold">{rolFirma}</span> · {nombre}. Al firmar declara que revisó el
        registro y está de acuerdo con su contenido.
      </p>
      <GrupoCampo etiqueta="Comentario (opcional)" htmlFor="comentario">
        <AreaTexto
          id="comentario"
          name="comentario"
          rows={2}
          maxLength={LARGO_MAXIMO_COMENTARIO_FIRMA}
          placeholder="Una salvedad o aclaración, si hace falta…"
        />
      </GrupoCampo>
      {error ? <ErrorDeFormulario error={error} /> : null}
      <div className="flex justify-end">
        <Boton type="submit" cargando={procesando}>
          <PenLine aria-hidden /> Firmar
        </Boton>
      </div>
    </form>
  );
}
