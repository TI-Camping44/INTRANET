import type { Metadata } from "next";

import { EncabezadoPagina } from "@/components/comunes/encabezado-pagina";
import { requerirUsuario } from "@/lib/sesion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import type { ConversacionCompleta, ConversacionResumida } from "@/lib/consulta-ia";
import { ConsultaIA } from "./consulta-ia";

export const metadata: Metadata = { title: "Oscarin · Consulta con IA" };
export const dynamic = "force-dynamic";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Consulta con IA: se pregunta con palabras y la IA busca en toda la
 * Intranet —y en Tesorería, Comex, Flota y el Histórico Hansa, para quien
 * tiene acceso—.
 *
 * NO ESTÁ EN LA MATRIZ DE PERMISOS A PROPÓSITO, como «Mis firmas»: la abre
 * cualquiera que haya ingresado, porque lo que la IA puede leer lo acota
 * RLS con la sesión de cada persona. Un colaborador pregunta y la IA ve lo
 * que ese colaborador ve en sus pantallas; nada más.
 *
 * La página trae el historial ya armado —la lista y, si la dirección dice
 * `?c=<id>`, esa conversación entera— para que nada espere a la red al
 * abrir.
 */
export default async function PaginaConsultaIA({ searchParams }: { searchParams: { c?: string } }) {
  const usuario = await requerirUsuario();
  const supabase = crearClienteServidor();
  const pedida = searchParams.c && ES_UUID.test(searchParams.c) ? searchParams.c : null;

  const [{ data: lista }, { data: abierta }] = await Promise.all([
    supabase
      .from("ia_conversaciones")
      .select("id, titulo, preguntas, actualizado_en")
      .order("actualizado_en", { ascending: false })
      .limit(300),
    pedida
      ? supabase.from("ia_conversaciones").select("id, titulo, preguntas, actualizado_en, mensajes").eq("id", pedida).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <EncabezadoPagina
        titulo="👨🏽‍🦲 Oscarin · Consulta con IA"
        descripcion="Pregúntele a Oscarin con sus palabras: busca en toda la Intranet y le responde con enlaces a cada registro. Solo consulta, no cambia nada, y solo ve lo que su rol puede ver."
      />
      <ConsultaIA
        historialInicial={(lista as ConversacionResumida[] | null) ?? []}
        conversacionInicial={(abierta as ConversacionCompleta | null) ?? null}
        nombre={usuario.nombres || usuario.nombre_completo || ""}
      />
    </div>
  );
}
