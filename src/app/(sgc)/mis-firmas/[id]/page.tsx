import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown } from "lucide-react";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Tarjeta, TarjetaContenido } from "@/components/ui/tarjeta";
import { CabeceraRegistro, ItemsDeSoloLectura, ListaDeFirmantes } from "@/app/(sgc)/mis-firmas/vista-registro";
import { FormularioFirma } from "@/app/(sgc)/mis-firmas/formulario-firma";
import { leerRegistroConFirmantes } from "@/lib/firmas-servidor";
import { requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const metadata: Metadata = { title: "Firmar registro" };
export const dynamic = "force-dynamic";

/**
 * El registro como se va a firmar: de solo lectura, con la firma arriba
 * del todo en el celular —es lo único que la persona vino a hacer— y
 * repetida abajo, para quien prefiere leer todo antes.
 */
export default async function PaginaFirmarRegistro({ params }: { params: { id: string } }) {
  const usuario = await requerirUsuario();
  const supabase = await crearClienteServidor();
  const registro = await leerRegistroConFirmantes(supabase, params.id);
  if (!registro || registro.estado === "borrador") notFound();

  const correo = usuario.correo.toLowerCase();
  const miFirma = registro.firmantes.find((firmante) => firmante.correo === correo);
  const debeFirmar = registro.estado === "en_firma" && miFirma && !miFirma.firmado_en;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <EncabezadoPagina
        titulo={registro.titulo}
        acciones={
          <div className="flex flex-wrap gap-2">
            <Boton comoHijo tamano="pequeno" variante="fantasma">
              <Link href="/mis-firmas">
                <ArrowLeft aria-hidden /> Mis firmas
              </Link>
            </Boton>
            <Boton comoHijo tamano="pequeno" variante="contorno">
              <a href={`/mis-firmas/${registro.id}/pdf`} target="_blank" rel="noreferrer">
                <FileDown aria-hidden /> PDF
              </a>
            </Boton>
          </div>
        }
      />

      <CabeceraRegistro registro={registro} />

      {registro.estado === "anulado" ? (
        <Aviso variante="peligro">Este registro fue anulado y ya no se firma.</Aviso>
      ) : null}
      {miFirma?.firmado_en ? (
        <Aviso variante="exito">Usted ya firmó este registro.</Aviso>
      ) : null}

      {debeFirmar ? <FormularioFirma registroId={registro.id} rolFirma={miFirma.rol_firma} nombre={miFirma.nombre} /> : null}

      <Tarjeta>
        <TarjetaContenido className="pt-4">
          <ItemsDeSoloLectura registro={registro} />
        </TarjetaContenido>
      </Tarjeta>

      <ListaDeFirmantes firmantes={registro.firmantes} />

      {debeFirmar && registro.items.length > 6 ? (
        <FormularioFirma registroId={registro.id} rolFirma={miFirma.rol_firma} nombre={miFirma.nombre} />
      ) : null}
    </div>
  );
}
