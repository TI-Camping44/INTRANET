import * as React from "react";
import Link from "next/link";

import { DOMINIOS_ENLACE_IA } from "@/lib/consulta-ia";

/**
 * Dibuja la respuesta de la IA, que llega en Markdown: párrafos, títulos,
 * listas, tablas, **negrita** y enlaces.
 *
 * NO SE PINTA COMO HTML. La respuesta la escribe un modelo a partir de
 * datos que cargó gente —descripciones, comentarios, nombres de archivo—,
 * así que todo se arma como elementos de React y el texto queda siempre
 * como texto. Un enlace solo se dibuja si va a la Intranet (empieza con
 * «/») o al Histórico Hansa; cualquier otro queda como texto plano: un
 * `javascript:` o un sitio ajeno no se vuelven clicables.
 */
export function RespuestaIA({ texto }: { texto: string }) {
  return <div className="space-y-2 text-[13px] leading-relaxed">{bloques(texto)}</div>;
}

function bloques(texto: string): React.ReactNode[] {
  const lineas = String(texto || "").split("\n");
  const salida: React.ReactNode[] = [];
  let i = 0;
  let clave = 0;
  while (i < lineas.length) {
    const linea = lineas[i];
    if (/^\s*\|/.test(linea)) {
      const filas: string[] = [];
      while (i < lineas.length && /^\s*\|/.test(lineas[i])) filas.push(lineas[i++]);
      salida.push(<TablaMarkdown key={clave++} filas={filas} />);
      continue;
    }
    if (/^\s*[-*•] /.test(linea)) {
      const items: string[] = [];
      while (i < lineas.length && /^\s*[-*•] /.test(lineas[i])) items.push(lineas[i++].replace(/^\s*[-*•] /, ""));
      salida.push(
        <ul key={clave++} className="list-disc space-y-0.5 pl-5">
          {items.map((x, k) => <li key={k}>{enLinea(x)}</li>)}
        </ul>,
      );
      continue;
    }
    if (/^\s*\d+[.)] /.test(linea)) {
      const items: string[] = [];
      while (i < lineas.length && /^\s*\d+[.)] /.test(lineas[i])) items.push(lineas[i++].replace(/^\s*\d+[.)] /, ""));
      salida.push(
        <ol key={clave++} className="list-decimal space-y-0.5 pl-5">
          {items.map((x, k) => <li key={k}>{enLinea(x)}</li>)}
        </ol>,
      );
      continue;
    }
    const titulo = /^(#{1,4})\s+(.*)$/.exec(linea);
    if (titulo) {
      salida.push(<h3 key={clave++} className="pt-1 text-sm font-semibold">{enLinea(titulo[2])}</h3>);
      i++;
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(linea)) {
      salida.push(<hr key={clave++} className="border-borde" />);
      i++;
      continue;
    }
    if (linea.trim()) salida.push(<p key={clave++}>{enLinea(linea)}</p>);
    i++;
  }
  return salida;
}

const ES_NUMERO = /^[-+]?\s*(Gs\.?|USD|U\$D)?\s*[\d.,]+\s*(Gs\.?|USD|%|u\.?)?$/i;

function TablaMarkdown({ filas }: { filas: string[] }) {
  const celdas = (f: string) => f.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const cuerpo = filas.filter((f, k) => !(k === 1 && /^[\s|:-]+$/.test(f)));
  if (!cuerpo.length) return null;
  const cabecera = celdas(cuerpo[0]);
  const datos = cuerpo.slice(1).map(celdas);
  // Una columna es numérica si todos sus valores lo son: se alinea a la derecha
  const numerica = cabecera.map(
    (_, k) => datos.length > 0 && datos.some((d) => d[k]) && datos.every((d) => !d[k] || ES_NUMERO.test(d[k].replace(/\*\*/g, ""))),
  );
  return (
    <div className="overflow-x-auto rounded-md border border-borde">
      <table className="w-full text-xs">
        <thead className="bg-atenuado/60">
          <tr>
            {cabecera.map((c, k) => (
              <th key={k} className={`whitespace-nowrap px-2.5 py-1.5 font-semibold ${numerica[k] ? "text-right" : "text-left"}`}>
                {enLinea(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-borde">
          {datos.map((d, f) => (
            <tr key={f}>
              {cabecera.map((_, k) => (
                <td key={k} className={`px-2.5 py-1.5 align-top ${numerica[k] ? "tabular whitespace-nowrap text-right" : ""}`}>
                  {enLinea(d[k] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Negrita, código y enlaces dentro de una línea. */
function enLinea(texto: string): React.ReactNode[] {
  const salida: React.ReactNode[] = [];
  const patron = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  let clave = 0;
  while ((m = patron.exec(texto))) {
    if (m.index > ultimo) salida.push(texto.slice(ultimo, m.index));
    if (m[1] !== undefined) salida.push(<strong key={clave++} className="font-semibold">{m[1]}</strong>);
    else if (m[2] !== undefined) salida.push(<code key={clave++} className="rounded bg-atenuado px-1 py-0.5 text-[12px]">{m[2]}</code>);
    else salida.push(<Enlace key={clave++} texto={m[3]} destino={m[4]} />);
    ultimo = patron.lastIndex;
  }
  if (ultimo < texto.length) salida.push(texto.slice(ultimo));
  return salida;
}

function Enlace({ texto, destino }: { texto: string; destino: string }) {
  const clase = "font-medium text-primario underline-offset-2 hover:underline";
  if (destino.startsWith("/") && !destino.startsWith("//")) {
    return <Link href={destino} className={clase}>{texto}</Link>;
  }
  try {
    const url = new URL(destino);
    if (url.protocol === "https:" && DOMINIOS_ENLACE_IA.includes(url.hostname)) {
      return (
        <a href={url.toString()} target="_blank" rel="noopener noreferrer" className={clase}>
          {texto}
        </a>
      );
    }
  } catch {
    // No es una dirección válida: queda como texto
  }
  return <>{texto}</>;
}
