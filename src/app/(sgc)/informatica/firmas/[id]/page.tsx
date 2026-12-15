import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown } from "lucide-react";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Tarjeta, TarjetaCabecera, TarjetaContenido, TarjetaTitulo } from "@/components/ui/tarjeta";
import { CabeceraRegistro, ItemsDeSoloLectura, ListaDeFirmantes } from "@/app/(sgc)/mis-firmas/vista-registro";
import { FormularioFirma } from "@/app/(sgc)/mis-firmas/formulario-firma";
import { AccionesDelRegistro } from "./acciones-registro";
import { EditorFirmantes } from "./editor-firmantes";
import { EditorRegistro } from "./editor-registro";
import { HistorialRegistro } from "./historial-registro";
import { leerAccionesDeNc, leerRegistroConFirmantes } from "@/lib/firmas-servidor";
import { obtenerPermisos, requerirModulo } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Registro para firmar" };
export const dynamic = "force-dynamic";

export default async function PaginaRegistroFirma({ params }: { params: { id: string } }) {
  const usuario = await requerirModulo("informatica");
  const permisos = await obtenerPermisos();
  const puedeEditar = permisos.informatica.editar;
  const supabase = await crearClienteServidor();

  const registro = await leerRegistroConFirmantes(supabase, params.id);
  if (!registro) notFound();
  const acciones = await leerAccionesDeNc(supabase, registro.nc_accion_ids);

  const editable = puedeEditar && registro.estado === "borrador";
  const nadieFirmo = registro.firmantes.every((firmante) => !firmante.firmado_en);
  const miFirma = registro.firmantes.find(
    (firmante) => firmante.correo === usuario.correo.toLowerCase() && !firmante.firmado_en,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <EncabezadoPagina
        titulo={registro.titulo}
        acciones={
          <div className="flex flex-wrap gap-2">
            <Boton comoHijo tamano="pequeno" variante="fantasma">
              <Link href="/informatica/firmas">
                <ArrowLeft aria-hidden /> Registros
              </Link>
            </Boton>
            <Boton comoHijo tamano="pequeno" variante="contorno">
              <a href={`/mis-firmas/${registro.id}/pdf`} target="_blank" rel="noreferrer">
                <FileDown aria-hidden /> PDF
              </a>
            </Boton>
            {puedeEditar ? (
              <AccionesDelRegistro
                registroId={registro.id}
                puedeRetirar={registro.estado === "en_firma" && nadieFirmo}
                puedeAnular={registro.estado !== "anulado"}
              />
            ) : null}
          </div>
        }
      />

      <CabeceraRegistro registro={registro} />

      {acciones.size > 0 ? (
        <p className="text-xs text-atenuado-contraste">
          Evidencia de:{" "}
          {Array.from(acciones.values()).map((accion, indice) => (
            <span key={`${accion.codigo}-${indice}`}>
              {indice > 0 ? ", " : ""}
              <Link href={`/no-conformidades/${accion.noConformidadId}`} className="text-texto underline-offset-2 hover:underline">
                {accion.codigo}
              </Link>
            </span>
          ))}
        </p>
      ) : null}

      {registro.estado === "anulado" ? (
        <Aviso variante="peligro">Registro anulado. Queda en el historial y no se adjunta como evidencia.</Aviso>
      ) : null}

      {miFirma && registro.estado === "en_firma" ? (
        <FormularioFirma registroId={registro.id} rolFirma={miFirma.rol_firma} nombre={miFirma.nombre} />
      ) : null}

      <Tarjeta>
        <TarjetaCabecera>
          <TarjetaTitulo className="text-sm">{editable ? "Completar el control" : "Lo controlado"}</TarjetaTitulo>
        </TarjetaCabecera>
        <TarjetaContenido>
          {editable ? (
            <EditorRegistro
              registroId={registro.id}
              items={registro.items}
              conclusionInicial={registro.conclusion}
              observacionesIniciales={registro.observaciones}
            />
          ) : (
            <ItemsDeSoloLectura registro={registro} />
          )}
        </TarjetaContenido>
      </Tarjeta>

      {editable ? (
        <Tarjeta>
          <TarjetaCabecera>
            <TarjetaTitulo className="text-sm">Quién firma</TarjetaTitulo>
          </TarjetaCabecera>
          <TarjetaContenido>
            <EditorFirmantes registroId={registro.id} firmantes={registro.firmantes} />
          </TarjetaContenido>
        </Tarjeta>
      ) : (
        <ListaDeFirmantes firmantes={registro.firmantes} />
      )}

      {/* La bitácora la leen los mismos roles que la pantalla de Bitácora. */}
      {["administrador_sgc", "auditor", "direccion"].includes(usuario.rol) ? (
        <HistorialRegistro supabase={supabase} registroId={registro.id} />
      ) : null}
    </div>
  );
}
