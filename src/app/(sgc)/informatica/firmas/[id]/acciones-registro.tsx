"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, Copy, Undo2 } from "lucide-react";

import { Boton } from "@/components/ui/boton";
import { anularRegistro, duplicarRegistro, retirarDeFirma } from "@/app/(sgc)/informatica/firmas/acciones";

/** Duplicar, retirar de la firma (si nadie firmó) y anular. */
export function AccionesDelRegistro({
  registroId,
  puedeRetirar,
  puedeAnular,
}: {
  registroId: string;
  puedeRetirar: boolean;
  puedeAnular: boolean;
}) {
  const router = useRouter();
  const [procesando, definirProcesando] = React.useState<"duplicar" | "retirar" | "anular" | null>(null);

  async function duplicar() {
    definirProcesando("duplicar");
    const respuesta = await duplicarRegistro(registroId);
    definirProcesando(null);
    if (respuesta.exito && respuesta.id) {
      toast.success(respuesta.mensaje ?? "Copia creada.");
      router.push(`/informatica/firmas/${respuesta.id}`);
    } else if (!respuesta.exito) {
      toast.error(respuesta.error);
    }
  }

  async function retirar() {
    if (!confirm("¿Retirar el registro de la firma? Vuelve a borrador para corregirlo.")) return;
    definirProcesando("retirar");
    const respuesta = await retirarDeFirma(registroId);
    definirProcesando(null);
    if (respuesta.exito) {
      toast.success(respuesta.mensaje ?? "Registro en borrador.");
      router.refresh();
    } else {
      toast.error(respuesta.error);
    }
  }

  async function anular() {
    if (!confirm("¿Anular el registro? Queda en el historial pero no se firma ni se adjunta como evidencia.")) return;
    definirProcesando("anular");
    const respuesta = await anularRegistro(registroId);
    definirProcesando(null);
    if (respuesta.exito) {
      toast.success(respuesta.mensaje ?? "Registro anulado.");
      router.refresh();
    } else {
      toast.error(respuesta.error);
    }
  }

  return (
    <>
      <Boton type="button" tamano="pequeno" variante="contorno" cargando={procesando === "duplicar"} onClick={duplicar}>
        <Copy aria-hidden /> Duplicar
      </Boton>
      {puedeRetirar ? (
        <Boton type="button" tamano="pequeno" variante="contorno" cargando={procesando === "retirar"} onClick={retirar}>
          <Undo2 aria-hidden /> Retirar de la firma
        </Boton>
      ) : null}
      {puedeAnular ? (
        <Boton
          type="button"
          tamano="pequeno"
          variante="fantasma"
          className="text-semaforo-critico"
          cargando={procesando === "anular"}
          onClick={anular}
        >
          <Ban aria-hidden /> Anular
        </Boton>
      ) : null}
    </>
  );
}
