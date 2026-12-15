import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ChevronRight, PenLine } from "lucide-react";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { EstadoVacio } from "@/components/ui/estado-vacio";
import { Tarjeta, TarjetaCabecera, TarjetaContenido, TarjetaTitulo } from "@/components/ui/tarjeta";
import { ETIQUETAS_TIPO_REGISTRO, codigoRegistro } from "@/lib/firmas";
import { leerRegistrosConFirmantes, type RegistroConFirmantes } from "@/lib/firmas-servidor";
import { formatearFechaHora } from "@/lib/formato";
import { requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Mis firmas" };
export const dynamic = "force-dynamic";

/**
 * Lo que una persona tiene para firmar, y lo que ya firmó.
 *
 * NO ESTÁ EN LA MATRIZ DE PERMISOS A PROPÓSITO: lo abre cualquiera que
 * haya ingresado, porque quien firma un control de su equipo no tiene
 * por qué ver el módulo de Informática. Lo que ve lo acota RLS: solo
 * los registros donde su correo figura como firmante.
 */
export default async function PaginaMisFirmas() {
  const usuario = await requerirUsuario();
  const supabase = await crearClienteServidor();
  const correo = usuario.correo.toLowerCase();

  const registros = (await leerRegistrosConFirmantes(supabase)).filter(
    (registro) =>
      registro.estado !== "borrador" &&
      registro.estado !== "anulado" &&
      registro.firmantes.some((firmante) => firmante.correo === correo),
  );
  const miFirma = (registro: RegistroConFirmantes) => registro.firmantes.find((firmante) => firmante.correo === correo);

  const pendientes = registros.filter((registro) => registro.estado === "en_firma" && !miFirma(registro)?.firmado_en);
  const firmados = registros
    .filter((registro) => miFirma(registro)?.firmado_en)
    .sort((a, b) => (miFirma(b)?.firmado_en ?? "").localeCompare(miFirma(a)?.firmado_en ?? ""));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <EncabezadoPagina
        titulo="Mis firmas"
        descripcion="Controles y registros que le piden firmar. Revise cada uno y toque «Firmar»: queda registrado con su cuenta de la empresa, sin imprimir nada."
      />

      <Tarjeta>
        <TarjetaCabecera>
          <TarjetaTitulo className="text-sm">Para firmar ({pendientes.length})</TarjetaTitulo>
        </TarjetaCabecera>
        <TarjetaContenido className="p-0">
          {pendientes.length === 0 ? (
            <div className="p-4">
              <EstadoVacio titulo="No tiene firmas pendientes" descripcion="Cuando le pidan firmar un registro, le llega un correo y aparece acá." />
            </div>
          ) : (
            <ul className="divide-y divide-borde">
              {pendientes.map((registro) => (
                <li key={registro.id}>
                  <Link href={`/mis-firmas/${registro.id}`} className="flex items-center gap-3 px-4 py-3 text-xs hover:bg-acento">
                    <PenLine className="size-4 shrink-0 text-primario" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{registro.titulo}</p>
                      <p className="text-[11px] text-atenuado-contraste">
                        <span className="tabular">{codigoRegistro(registro.numero)}</span> ·{" "}
                        {ETIQUETAS_TIPO_REGISTRO[registro.tipo]} · firma como {miFirma(registro)?.rol_firma}
                      </p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-atenuado-contraste" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TarjetaContenido>
      </Tarjeta>

      {firmados.length > 0 ? (
        <Tarjeta>
          <TarjetaCabecera>
            <TarjetaTitulo className="text-sm">Ya firmados ({firmados.length})</TarjetaTitulo>
          </TarjetaCabecera>
          <TarjetaContenido className="p-0">
            <ul className="divide-y divide-borde">
              {firmados.map((registro) => (
                <li key={registro.id}>
                  <Link href={`/mis-firmas/${registro.id}`} className="flex items-center gap-3 px-4 py-3 text-xs hover:bg-acento">
                    <CheckCircle2 className="size-4 shrink-0 text-semaforo-bajo" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{registro.titulo}</p>
                      <p className="text-[11px] text-atenuado-contraste">
                        <span className="tabular">{codigoRegistro(registro.numero)}</span> · firmado el{" "}
                        {formatearFechaHora(miFirma(registro)?.firmado_en ?? null)}
                        {registro.estado === "en_firma" ? " · faltan otras firmas" : ""}
                      </p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-atenuado-contraste" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </TarjetaContenido>
        </Tarjeta>
      ) : null}
    </div>
  );
}
