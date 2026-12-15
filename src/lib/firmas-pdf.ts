/**
 * El PDF de los registros firmados en la Intranet.
 *
 * Es lo que queda como evidencia en la acción de la no conformidad: el
 * contenido del registro tal como se firmó y, al pie, cada firma
 * electrónica con quién firmó, con qué cuenta y cuándo. Varios registros
 * van en un mismo archivo —uno por página o más—, porque la evidencia de
 * una acción admite hasta cinco archivos y las altas de regularización
 * son 47.
 *
 * Usa las tipografías estándar del PDF (Helvetica), que no necesitan
 * archivos de fuente. Cubren el castellano —tildes, eñes, «·», «—»—; lo
 * que no se puede codificar se reemplaza en `limpiar()` antes de
 * escribir, porque pdf-lib corta con error ante un solo carácter raro.
 *
 * NO TIENE "use server": lo usan una acción de servidor y una ruta.
 */

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { formatearFechaHora } from "@/lib/formato";
import {
  ETIQUETAS_CONCLUSION,
  ETIQUETAS_ESTADO_REGISTRO,
  ETIQUETAS_TIPO_REGISTRO,
  agruparPorSeccion,
  codigoRegistro,
  type FirmanteRegistro,
  type RegistroFirma,
} from "@/lib/firmas";

export interface RegistroParaPdf extends RegistroFirma {
  firmantes: FirmanteRegistro[];
}

const ANCHO = 595.28;
const ALTO = 841.89;
const MARGEN = 40;
const ANCHO_UTIL = ANCHO - MARGEN * 2;

const TINTA = rgb(0.08, 0.09, 0.11);
const GRIS = rgb(0.38, 0.38, 0.4);
const LINEA = rgb(0.75, 0.75, 0.77);
const ROJO = rgb(0.88, 0.12, 0.22);
const VERDE = rgb(0.12, 0.49, 0.23);

const REEMPLAZOS: Record<string, string> = {
  "→": "->",
  "←": "<-",
  "✔": "Sí",
  "✘": "No",
  "☐": "[ ]",
  "≥": ">=",
  "≤": "<=",
  "×": "x",
};

/** Deja solo lo que la fuente puede escribir. */
function limpiar(texto: string, fuente: PDFFont): string {
  let salida = "";
  for (const caracter of texto.replace(/\r/g, "")) {
    const reemplazo = REEMPLAZOS[caracter];
    if (reemplazo !== undefined) {
      salida += reemplazo;
      continue;
    }
    try {
      fuente.encodeText(caracter);
      salida += caracter;
    } catch {
      salida += "?";
    }
  }
  return salida;
}

/** Corta un texto en renglones que entran en el ancho dado. */
function partir(texto: string, fuente: PDFFont, tamano: number, ancho: number): string[] {
  const renglones: string[] = [];
  for (const parrafo of texto.split("\n")) {
    const palabras = parrafo.split(/\s+/).filter(Boolean);
    if (palabras.length === 0) {
      renglones.push("");
      continue;
    }
    let actual = "";
    for (const palabra of palabras) {
      const candidato = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(candidato, tamano) <= ancho) {
        actual = candidato;
        continue;
      }
      if (actual) renglones.push(actual);
      // Una palabra más ancha que la columna se corta a la fuerza.
      let resto = palabra;
      while (fuente.widthOfTextAtSize(resto, tamano) > ancho && resto.length > 1) {
        let corte = resto.length - 1;
        while (corte > 1 && fuente.widthOfTextAtSize(resto.slice(0, corte), tamano) > ancho) corte--;
        renglones.push(resto.slice(0, corte));
        resto = resto.slice(corte);
      }
      actual = resto;
    }
    if (actual) renglones.push(actual);
  }
  return renglones;
}

class Lienzo {
  private pagina!: PDFPage;
  private y = 0;
  private numeroPagina = 0;

  constructor(
    private readonly documento: PDFDocument,
    private readonly normal: PDFFont,
    private readonly negrita: PDFFont,
    private readonly cabecera: string,
    private readonly generado: string,
  ) {}

  nuevaPagina() {
    this.pagina = this.documento.addPage([ANCHO, ALTO]);
    this.numeroPagina += 1;
    const tope = ALTO - 24;
    this.pagina.drawText("Camping 44 S.A. · Área de TI", {
      x: MARGEN,
      y: tope,
      size: 8,
      font: this.negrita,
      color: TINTA,
    });
    const derecha = limpiar(this.cabecera, this.normal);
    this.pagina.drawText(derecha, {
      x: ANCHO - MARGEN - this.normal.widthOfTextAtSize(derecha, 8),
      y: tope,
      size: 8,
      font: this.normal,
      color: GRIS,
    });
    this.pagina.drawLine({
      start: { x: MARGEN, y: tope - 5 },
      end: { x: ANCHO - MARGEN, y: tope - 5 },
      thickness: 0.6,
      color: ROJO,
    });
    const pie = limpiar(`${this.generado} · Página ${this.numeroPagina}`, this.normal);
    this.pagina.drawText(pie, { x: MARGEN, y: 20, size: 7, font: this.normal, color: GRIS });
    this.y = tope - 22;
  }

  /** Asegura lugar para `alto` puntos; si no entra, pasa de página. */
  lugar(alto: number) {
    if (this.y - alto < 40) this.nuevaPagina();
  }

  espacio(alto: number) {
    this.y -= alto;
  }

  texto(
    contenido: string,
    opciones: { tamano?: number; negrita?: boolean; color?: ReturnType<typeof rgb>; x?: number; ancho?: number } = {},
  ) {
    const tamano = opciones.tamano ?? 9;
    const fuente = opciones.negrita ? this.negrita : this.normal;
    const x = opciones.x ?? MARGEN;
    const ancho = opciones.ancho ?? ANCHO_UTIL - (x - MARGEN);
    const renglones = partir(limpiar(contenido, fuente), fuente, tamano, ancho);
    const interlineado = tamano * 1.3;
    for (const renglon of renglones) {
      this.lugar(interlineado);
      this.pagina.drawText(renglon, {
        x,
        y: this.y - tamano,
        size: tamano,
        font: fuente,
        color: opciones.color ?? TINTA,
      });
      this.y -= interlineado;
    }
  }

  /** Dos columnas en el mismo renglón: el texto del ítem y su resultado. */
  filaDeItem(texto: string, resultado: string | null, observacion: string | null) {
    const tamano = 8.5;
    const anchoResultado = 120;
    const anchoTexto = ANCHO_UTIL - anchoResultado - 10;
    const renglonesTexto = partir(limpiar(texto, this.normal), this.normal, tamano, anchoTexto);
    const resultadoLimpio = limpiar(resultado ?? "Sin responder", this.negrita);
    const renglonesResultado = partir(resultadoLimpio, this.negrita, tamano, anchoResultado);
    const renglonesObs = observacion
      ? partir(limpiar(`Obs.: ${observacion}`, this.normal), this.normal, tamano - 0.5, anchoTexto)
      : [];
    const interlineado = tamano * 1.3;
    const alto =
      Math.max(renglonesTexto.length, renglonesResultado.length) * interlineado +
      renglonesObs.length * interlineado +
      6;

    this.lugar(alto);
    const inicio = this.y;
    renglonesTexto.forEach((renglon, indice) => {
      this.pagina.drawText(renglon, {
        x: MARGEN,
        y: inicio - tamano - indice * interlineado,
        size: tamano,
        font: this.normal,
        color: TINTA,
      });
    });
    renglonesResultado.forEach((renglon, indice) => {
      this.pagina.drawText(renglon, {
        x: MARGEN + anchoTexto + 10,
        y: inicio - tamano - indice * interlineado,
        size: tamano,
        font: this.negrita,
        color: resultado ? TINTA : ROJO,
      });
    });
    const despues = inicio - Math.max(renglonesTexto.length, renglonesResultado.length) * interlineado;
    renglonesObs.forEach((renglon, indice) => {
      this.pagina.drawText(renglon, {
        x: MARGEN + 8,
        y: despues - tamano - indice * interlineado,
        size: tamano - 0.5,
        font: this.normal,
        color: GRIS,
      });
    });
    this.y = inicio - alto;
    this.pagina.drawLine({
      start: { x: MARGEN, y: this.y + 3 },
      end: { x: ANCHO - MARGEN, y: this.y + 3 },
      thickness: 0.3,
      color: LINEA,
    });
  }

  recuadroDeFirma(firmante: FirmanteRegistro) {
    const tamano = 8.5;
    const lineas: { texto: string; negrita?: boolean; color?: ReturnType<typeof rgb> }[] = [
      { texto: firmante.rol_firma, negrita: true },
      { texto: `${firmante.nombre} · ${firmante.correo}` },
      firmante.firmado_en
        ? {
            texto: `Firmado electrónicamente el ${formatearFechaHora(firmante.firmado_en)}, con su cuenta de la empresa.`,
            negrita: true,
            color: VERDE,
          }
        : { texto: "Firma pendiente.", negrita: true, color: ROJO },
    ];
    if (firmante.comentario) lineas.push({ texto: `Comentario: ${firmante.comentario}` });

    const renglones = lineas.flatMap((linea) =>
      partir(
        limpiar(linea.texto, linea.negrita ? this.negrita : this.normal),
        linea.negrita ? this.negrita : this.normal,
        tamano,
        ANCHO_UTIL - 16,
      ).map((renglon) => ({ ...linea, texto: renglon })),
    );
    const interlineado = tamano * 1.35;
    const alto = renglones.length * interlineado + 12;
    this.lugar(alto + 6);
    const inicio = this.y;
    this.pagina.drawRectangle({
      x: MARGEN,
      y: inicio - alto,
      width: ANCHO_UTIL,
      height: alto,
      borderColor: firmante.firmado_en ? VERDE : LINEA,
      borderWidth: 0.8,
    });
    renglones.forEach((renglon, indice) => {
      this.pagina.drawText(renglon.texto, {
        x: MARGEN + 8,
        y: inicio - 6 - tamano - indice * interlineado,
        size: tamano,
        font: renglon.negrita ? this.negrita : this.normal,
        color: renglon.color ?? TINTA,
      });
    });
    this.y = inicio - alto - 6;
  }
}

/**
 * Arma un PDF con los registros dados, cada uno desde una página nueva.
 * `titulo` va en la cabecera de todas las páginas.
 */
export async function generarPdfDeRegistros(
  registros: RegistroParaPdf[],
  titulo: string,
): Promise<Uint8Array> {
  const documento = await PDFDocument.create();
  documento.setTitle(titulo);
  documento.setAuthor("Intranet SGC · Camping 44 S.A.");
  documento.setCreator("Intranet SGC");
  const normal = await documento.embedFont(StandardFonts.Helvetica);
  const negrita = await documento.embedFont(StandardFonts.HelveticaBold);
  const generado = `Generado por la Intranet el ${formatearFechaHora(new Date())}`;
  const lienzo = new Lienzo(documento, normal, negrita, titulo, generado);

  for (const registro of registros) {
    lienzo.nuevaPagina();
    lienzo.texto(`${codigoRegistro(registro.numero)} · ${ETIQUETAS_TIPO_REGISTRO[registro.tipo]}`, {
      tamano: 8,
      color: GRIS,
    });
    lienzo.texto(registro.titulo, { tamano: 13, negrita: true });
    lienzo.texto(
      `Estado: ${ETIQUETAS_ESTADO_REGISTRO[registro.estado]}` +
        (registro.firmado_en ? ` · firmado por todos el ${formatearFechaHora(registro.firmado_en)}` : ""),
      { tamano: 8, color: registro.estado === "firmado" ? VERDE : GRIS },
    );
    if (registro.descripcion) {
      lienzo.espacio(3);
      lienzo.texto(registro.descripcion, { tamano: 8.5, color: GRIS });
    }

    if (registro.encabezado.length > 0) {
      lienzo.espacio(6);
      for (const dato of registro.encabezado) {
        lienzo.texto(`${dato.etiqueta}: ${dato.valor || "—"}`, { tamano: 9 });
      }
    }

    for (const grupo of agruparPorSeccion(registro.items)) {
      lienzo.espacio(8);
      if (grupo.seccion) lienzo.texto(grupo.seccion, { tamano: 10, negrita: true });
      lienzo.espacio(2);
      for (const item of grupo.items) {
        lienzo.filaDeItem(
          item.texto,
          item.opciones.length > 0 ? item.valor : item.valor ?? "—",
          item.observacion,
        );
      }
    }

    lienzo.espacio(8);
    lienzo.texto(
      `Resultado del control: ${registro.conclusion ? ETIQUETAS_CONCLUSION[registro.conclusion] : "sin declarar"}`,
      { tamano: 10, negrita: true },
    );
    if (registro.observaciones) {
      lienzo.texto(`Observaciones: ${registro.observaciones}`, { tamano: 9 });
    }

    lienzo.espacio(10);
    lienzo.texto("Firmas", { tamano: 10, negrita: true });
    lienzo.espacio(3);
    for (const firmante of [...registro.firmantes].sort((a, b) => a.orden - b.orden)) {
      lienzo.recuadroDeFirma(firmante);
    }
  }

  return documento.save();
}
