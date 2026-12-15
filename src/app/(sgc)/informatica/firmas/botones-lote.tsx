"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mail, Paperclip, Send } from "lucide-react";

import { Boton } from "@/components/ui/boton";
import { adjuntarEvidencia, enviarAFirmar, reenviarAvisos } from "@/app/(sgc)/informatica/firmas/acciones";
import type { ResultadoAccion } from "@/lib/tipos";

function useAccion() {
  const router = useRouter();
  const [procesando, definirProcesando] = React.useState(false);
  async function correr(accion: () => Promise<ResultadoAccion>) {
    definirProcesando(true);
    const respuesta = await accion();
    definirProcesando(false);
    if (respuesta.exito) {
      toast.success(respuesta.mensaje ?? "Listo.");
      router.refresh();
    } else {
      toast.error(respuesta.error);
    }
  }
  return { procesando, correr };
}

/** Manda a firmar todos los borradores completos de un grupo. */
export function BotonEnviarGrupo({ ids, cantidad }: { ids: string[]; cantidad: number }) {
  const { procesando, correr } = useAccion();
  if (ids.length === 0) return null;
  return (
    <Boton type="button" tamano="pequeno" cargando={procesando} onClick={() => correr(() => enviarAFirmar(ids))}>
      <Send aria-hidden /> Mandar a firmar ({cantidad})
    </Boton>
  );
}

/** Arma el PDF con lo firmado y lo adjunta a la acción de la NC. */
export function BotonAdjuntarEvidencia({ accionId, firmados }: { accionId: string; firmados: number }) {
  const { procesando, correr } = useAccion();
  if (firmados === 0) return null;
  return (
    <Boton
      type="button"
      tamano="pequeno"
      variante="contorno"
      cargando={procesando}
      onClick={() => correr(() => adjuntarEvidencia(accionId))}
    >
      <Paperclip aria-hidden /> Adjuntar a la NC ({firmados} firmado{firmados === 1 ? "" : "s"})
    </Boton>
  );
}

/** Reintenta los avisos por correo que no salieron. */
export function BotonReenviarAvisos() {
  const { procesando, correr } = useAccion();
  return (
    <Boton type="button" tamano="pequeno" variante="contorno" cargando={procesando} onClick={() => correr(reenviarAvisos)}>
      <Mail aria-hidden /> Reenviar avisos pendientes
    </Boton>
  );
}
