"use client";

import * as React from "react";
import Link from "next/link";
import { Menu as IconoMenu } from "lucide-react";
import { Boton } from "@/components/ui/boton";
import {
  Dialogo,
  DialogoContenido,
  DialogoDisparador,
  DialogoTitulo,
} from "@/components/ui/dialogo";
import { BuscadorGlobal } from "@/components/comunes/buscador-global";
import { CampanaNotificaciones } from "@/components/comunes/campana-notificaciones";
import { CaraOscarin } from "@/components/comunes/cara-oscarin";
import { LogotipoCompleto } from "@/components/comunes/logotipo";
import { MenuUsuario } from "@/components/comunes/menu-usuario";
import { NavegacionLateral } from "@/components/comunes/navegacion-lateral";
import { SelectorTema } from "@/components/comunes/selector-tema";
import type { GrupoNavegacion } from "@/lib/navegacion";
import type { Notificacion, Usuario } from "@/lib/tipos";

export function Cabecera({
  usuario,
  grupos,
  notificaciones,
  sinLeer,
}: {
  usuario: Usuario;
  grupos: GrupoNavegacion[];
  notificaciones: Notificacion[];
  sinLeer: number;
}) {
  const [menuAbierto, definirMenuAbierto] = React.useState(false);

  return (
    <header
      className="flex h-14 items-center gap-2 border-b border-borde bg-fondo/95 px-3
                 backdrop-blur supports-[backdrop-filter]:bg-fondo/80 sm:px-4"
    >
      {/* Menú lateral en pantallas chicas: se usa desde el piso de venta. */}
      <Dialogo open={menuAbierto} onOpenChange={definirMenuAbierto}>
        <DialogoDisparador asChild>
          <Boton variante="fantasma" tamano="icono" className="lg:hidden" aria-label="Abrir menú">
            <IconoMenu />
          </Boton>
        </DialogoDisparador>
        <DialogoContenido className="left-0 top-0 h-full max-h-full w-72 max-w-[85vw] translate-x-0 translate-y-0 rounded-none p-0">
          <DialogoTitulo className="sr-only">Navegación</DialogoTitulo>
          <div className="border-b border-borde px-4 py-3">
            <LogotipoCompleto />
          </div>
          <NavegacionLateral grupos={grupos} alNavegar={() => definirMenuAbierto(false)} />
        </DialogoContenido>
      </Dialogo>

      <Link href="/inicio" className="shrink-0">
        <LogotipoCompleto className="[&_span:last-child]:hidden sm:[&_span:last-child]:block" />
      </Link>

      <div className="ml-auto flex flex-1 items-center justify-end gap-1.5 lg:justify-between">
        <div className="hidden max-w-xl flex-1 lg:block lg:pl-6">
          <BuscadorGlobal />
        </div>
        <div className="flex items-center gap-1">
          {/* La Consulta con IA va a la vista en todas las pantallas, al lado
              de la campana: es la forma más corta de llegar a cualquier dato,
              y un acceso escondido en el menú no se usa. En el celular queda
              solo el ícono. */}
          <Link
            href="/consulta-ia"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primario px-2.5 text-xs font-medium text-primario-contraste
                       shadow-sm shadow-primario/30 transition-colors hover:bg-primario/90 focus-visible:outline-none
                       focus-visible:ring-2 focus-visible:ring-anillo focus-visible:ring-offset-2 focus-visible:ring-offset-fondo sm:px-3"
            title="Oscarin, la consulta con IA: pregúntele con sus palabras"
          >
            {/* Oscarin es el nombre del asistente de IA en todos los sistemas de TI (pedido del Responsable de TI, 19/12/2026). */}
            <CaraOscarin tamano={20} className="ring-primario-contraste/70" />
            <span className="sr-only sm:not-sr-only">Oscarin</span>
          </Link>
          <CampanaNotificaciones notificaciones={notificaciones} sinLeer={sinLeer} />
          <SelectorTema />
          <MenuUsuario usuario={usuario} />
        </div>
      </div>
    </header>
  );
}
