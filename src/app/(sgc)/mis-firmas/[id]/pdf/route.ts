import { NextResponse } from "next/server";

import { codigoRegistro } from "@/lib/firmas";
import { generarPdfDeRegistros } from "@/lib/firmas-pdf";
import { leerRegistroConFirmantes } from "@/lib/firmas-servidor";
import { obtenerUsuarioActual } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export const dynamic = "force-dynamic";

/**
 * El PDF de un registro, con el estado de cada firma.
 *
 * Lo puede abrir quien puede leer el registro —RLS: Informática o un
 * firmante—. No hay control propio: si la consulta no devuelve la fila,
 * para esta persona el registro no existe.
 */
export async function GET(_peticion: Request, { params }: { params: { id: string } }) {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) return new NextResponse("Ingrese a la Intranet para ver este registro.", { status: 401 });

  const supabase = await crearClienteServidor();
  const registro = await leerRegistroConFirmantes(supabase, params.id);
  if (!registro) return new NextResponse("El registro no existe o no tiene acceso.", { status: 404 });

  const codigo = codigoRegistro(registro.numero);
  const bytes = await generarPdfDeRegistros([registro], `${codigo} · ${registro.titulo}`);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${codigo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
