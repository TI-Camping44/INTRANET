"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Save, Trash2 } from "lucide-react";

import { Boton } from "@/components/ui/boton";
import { Entrada } from "@/components/ui/campo";
import { ErrorDeFormulario } from "@/components/ui/error-de-formulario";
import { guardarFirmantes } from "@/app/(sgc)/informatica/firmas/acciones";
import type { FirmanteRegistro } from "@/lib/firmas";

interface FilaFirmante {
  clave: number;
  rol_firma: string;
  nombre: string;
  correo: string;
}

/**
 * Quién firma el registro. Se corrige mientras es borrador: el firmante
 * se reconoce por su correo de la empresa, que es con el que entra.
 */
export function EditorFirmantes({
  registroId,
  firmantes,
}: {
  registroId: string;
  firmantes: FirmanteRegistro[];
}) {
  const router = useRouter();
  const siguienteClave = React.useRef(firmantes.length + 1);
  const [filas, definirFilas] = React.useState<FilaFirmante[]>(() =>
    firmantes.map((firmante, indice) => ({
      clave: indice + 1,
      rol_firma: firmante.rol_firma,
      nombre: firmante.nombre,
      correo: firmante.correo,
    })),
  );
  const [procesando, definirProcesando] = React.useState(false);
  const [error, definirError] = React.useState<string | null>(null);

  function cambiar(
    clave: number,
    campo: keyof Omit<FilaFirmante, "clave">,
    valor: string,
  ) {
    definirFilas((previas) =>
      previas.map((fila) =>
        fila.clave === clave ? { ...fila, [campo]: valor } : fila,
      ),
    );
  }

  function agregar() {
    const clave = siguienteClave.current;
    siguienteClave.current += 1;
    definirFilas((previas) => [
      ...previas,
      { clave, rol_firma: "", nombre: "", correo: "" },
    ]);
  }

  async function guardar() {
    definirProcesando(true);
    definirError(null);
    const datos = new FormData();
    datos.set(
      "firmantes",
      JSON.stringify(filas.map(({ clave: _clave, ...resto }) => resto)),
    );
    const respuesta = await guardarFirmantes(registroId, datos);
    definirProcesando(false);
    if (respuesta.exito) {
      toast.success(respuesta.mensaje ?? "Firmantes guardados.");
      router.refresh();
    } else {
      definirError(respuesta.error);
      toast.error(respuesta.error);
    }
  }

  return (
    <div className="space-y-2">
      {filas.map((fila) => (
        <div
          key={fila.clave}
          className="flex items-start gap-1.5 rounded-md border border-borde p-2"
        >
          <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-3">
            <Entrada
              value={fila.rol_firma}
              onChange={(evento) =>
                cambiar(fila.clave, "rol_firma", evento.target.value)
              }
              placeholder="Rol: Controló, Validó, Recibió…"
              aria-label="Rol del firmante"
            />
            <Entrada
              value={fila.nombre}
              onChange={(evento) =>
                cambiar(fila.clave, "nombre", evento.target.value)
              }
              placeholder="Nombre y apellido…"
              aria-label="Nombre del firmante"
            />
            <Entrada
              type="email"
              value={fila.correo}
              onChange={(evento) =>
                cambiar(fila.clave, "correo", evento.target.value)
              }
              placeholder="nombre@camping44.com.py"
              aria-label="Correo del firmante"
            />
          </div>
          <Boton
            type="button"
            variante="fantasma"
            tamano="iconoPequeno"
            aria-label={`Quitar a ${fila.nombre || "este firmante"}`}
            onClick={() =>
              definirFilas((previas) =>
                previas.filter((otra) => otra.clave !== fila.clave),
              )
            }
          >
            <Trash2 aria-hidden />
          </Boton>
        </div>
      ))}
      {error ? <ErrorDeFormulario error={error} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Boton
          type="button"
          tamano="pequeno"
          variante="contorno"
          onClick={agregar}
        >
          <Plus aria-hidden /> Agregar firmante
        </Boton>
        <Boton
          type="button"
          tamano="pequeno"
          cargando={procesando}
          onClick={guardar}
        >
          <Save aria-hidden /> Guardar firmantes
        </Boton>
      </div>
    </div>
  );
}
