/**
 * Registros que se completan y se firman en la Intranet.
 *
 * Lo pidió Calidad el 15 de diciembre: las evidencias de los controles
 * de TI (relevamientos, controles de equipos, altas de regularización,
 * validación de la matriz de accesos, auditoría de cuentas, licencias,
 * antivirus, contratos y legajos) no se imprimen. El Responsable de TI
 * completa el registro desde el celular, lo manda a firmar y cada
 * firmante firma con su cuenta de Google de la empresa.
 *
 * Las reglas viven en los dos lados: acá y en la migración
 * `20261215000200_los_controles_se_firman_en_la_intranet.sql`.
 */

export const TIPOS_REGISTRO_FIRMA = [
  "relevamiento_activos",
  "control_equipo",
  "alta_regularizacion",
  "validacion_matriz",
  "auditoria_cuentas",
  "control_licencias",
  "relevamiento_antivirus",
  "acta_contratos",
  "revision_legajos",
  "otro",
] as const;

export type TipoRegistroFirma = (typeof TIPOS_REGISTRO_FIRMA)[number];

export const ETIQUETAS_TIPO_REGISTRO: Record<TipoRegistroFirma, string> = {
  relevamiento_activos: "Relevamiento de activos y etiquetas",
  control_equipo: "Control de equipo de usuario",
  alta_regularizacion: "Alta de credenciales (F-SOP-07-01)",
  validacion_matriz: "Validación de la matriz de accesos",
  auditoria_cuentas: "Auditoría de cuentas activas (CTI-02)",
  control_licencias: "Control de licencias",
  relevamiento_antivirus: "Relevamiento de antivirus",
  acta_contratos: "Acta de entrega de contratos",
  revision_legajos: "Revisión de legajos",
  otro: "Otro registro",
};

export const ESTADOS_REGISTRO_FIRMA = ["borrador", "en_firma", "firmado", "anulado"] as const;
export type EstadoRegistroFirma = (typeof ESTADOS_REGISTRO_FIRMA)[number];

export const ETIQUETAS_ESTADO_REGISTRO: Record<EstadoRegistroFirma, string> = {
  borrador: "Borrador",
  en_firma: "En firma",
  firmado: "Firmado",
  anulado: "Anulado",
};

export const CONCLUSIONES_REGISTRO = ["conforme", "con_observaciones", "no_conforme"] as const;
export type ConclusionRegistro = (typeof CONCLUSIONES_REGISTRO)[number];

export const ETIQUETAS_CONCLUSION: Record<ConclusionRegistro, string> = {
  conforme: "Conforme",
  con_observaciones: "Con observaciones",
  no_conforme: "No conforme",
};

/** Un dato de la cabecera del registro: «Equipo», «Usuario», «Área». */
export interface DatoEncabezado {
  etiqueta: string;
  valor: string;
}

/** Una línea de lo que se controla, con su resultado. */
export interface ItemRegistro {
  id: string;
  /** Agrupa los ítems en la pantalla y en el PDF: «A. Cuentas de Google Workspace». */
  seccion?: string | null;
  texto: string;
  /** Las respuestas posibles. Vacío: el ítem solo admite observación. */
  opciones: string[];
  valor: string | null;
  observacion: string | null;
}

export interface FirmanteRegistro {
  id: string;
  orden: number;
  rol_firma: string;
  nombre: string;
  correo: string;
  firmado_en: string | null;
  comentario: string | null;
  avisado_en: string | null;
}

export interface RegistroFirma {
  id: string;
  numero: number;
  tipo: TipoRegistroFirma;
  titulo: string;
  descripcion: string | null;
  encabezado: DatoEncabezado[];
  items: ItemRegistro[];
  conclusion: ConclusionRegistro | null;
  observaciones: string | null;
  nc_accion_ids: string[];
  estado: EstadoRegistroFirma;
  enviado_en: string | null;
  firmado_en: string | null;
  creado_en: string;
}

export const LARGO_MAXIMO_OBSERVACION_ITEM = 500;
export const LARGO_MAXIMO_OBSERVACIONES = 2000;
export const LARGO_MAXIMO_COMENTARIO_FIRMA = 500;

export function esTipoRegistro(valor: string): valor is TipoRegistroFirma {
  return (TIPOS_REGISTRO_FIRMA as readonly string[]).includes(valor);
}

export function esEstadoRegistro(valor: string): valor is EstadoRegistroFirma {
  return (ESTADOS_REGISTRO_FIRMA as readonly string[]).includes(valor);
}

export function esConclusion(valor: string): valor is ConclusionRegistro {
  return (CONCLUSIONES_REGISTRO as readonly string[]).includes(valor);
}

/** «FIR-0007»: así se nombra el registro en la pantalla, el correo y el PDF. */
export function codigoRegistro(numero: number): string {
  return `FIR-${String(numero).padStart(4, "0")}`;
}

/**
 * Lee los ítems tal como vienen de la base, descartando lo que no tenga
 * forma de ítem. La columna es `jsonb`: lo que se escribió a mano en el
 * panel de Supabase no tiene por qué respetar el formato.
 */
export function leerItems(crudo: unknown): ItemRegistro[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((elemento, indice) => {
    if (!elemento || typeof elemento !== "object") return [];
    const item = elemento as Record<string, unknown>;
    const texto = typeof item.texto === "string" ? item.texto : "";
    if (!texto) return [];
    const opciones = Array.isArray(item.opciones)
      ? item.opciones.filter((opcion): opcion is string => typeof opcion === "string")
      : [];
    return [
      {
        id: typeof item.id === "string" && item.id ? item.id : `i${indice + 1}`,
        seccion: typeof item.seccion === "string" ? item.seccion : null,
        texto,
        opciones,
        valor: typeof item.valor === "string" && item.valor ? item.valor : null,
        observacion: typeof item.observacion === "string" && item.observacion ? item.observacion : null,
      },
    ];
  });
}

export function leerEncabezado(crudo: unknown): DatoEncabezado[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((elemento) => {
    if (!elemento || typeof elemento !== "object") return [];
    const dato = elemento as Record<string, unknown>;
    if (typeof dato.etiqueta !== "string") return [];
    return [{ etiqueta: dato.etiqueta, valor: typeof dato.valor === "string" ? dato.valor : "" }];
  });
}

/** Cuántos ítems con opciones tienen respuesta. Los de solo observación no cuentan. */
export function avanceDeItems(items: ItemRegistro[]): { respondidos: number; total: number } {
  const conOpciones = items.filter((item) => item.opciones.length > 0);
  return {
    respondidos: conOpciones.filter((item) => item.valor !== null).length,
    total: conOpciones.length,
  };
}

/** Los ítems agrupados por sección, en el orden en que aparecen. */
export function agruparPorSeccion(items: ItemRegistro[]): { seccion: string | null; items: ItemRegistro[] }[] {
  const grupos: { seccion: string | null; items: ItemRegistro[] }[] = [];
  for (const item of items) {
    const seccion = item.seccion ?? null;
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.seccion === seccion) {
      ultimo.items.push(item);
    } else {
      grupos.push({ seccion, items: [item] });
    }
  }
  return grupos;
}

/** El texto que acompaña al PDF cuando se adjunta como evidencia (máximo 200 caracteres). */
export function descripcionDeEvidencia(cantidad: number, firmados: number): string {
  const texto =
    `Registros firmados electrónicamente en la Intranet (Informática → Firmas): ` +
    `${firmados} de ${cantidad}. Cada uno con quién firmó y cuándo.`;
  return texto.slice(0, 200);
}

/** El prefijo del archivo de evidencia: sirve para reemplazar el anterior al regenerarlo. */
export const PREFIJO_ARCHIVO_EVIDENCIA = "Firmas electronicas - ";

/** Las respuestas que se ofrecen al crear un registro. «Sin opciones» deja el ítem solo con observación. */
export const RESPUESTAS_PREDEFINIDAS: { clave: string; etiqueta: string; opciones: string[] }[] = [
  { clave: "conforme", etiqueta: "Conforme / No conforme", opciones: ["Conforme", "No conforme"] },
  { clave: "si_no", etiqueta: "Sí / No", opciones: ["Sí", "No"] },
  { clave: "coincide", etiqueta: "Coincide / Difiere", opciones: ["Coincide", "Difiere"] },
  { clave: "relevamiento", etiqueta: "Está y etiquetado / Está, sin etiqueta / No está", opciones: ["Está y etiquetado", "Está, sin etiqueta", "No está"] },
  { clave: "sin_opciones", etiqueta: "Sin opciones (solo constancia y observación)", opciones: [] },
];

export const MAXIMO_ITEMS_REGISTRO = 300;
export const LARGO_MAXIMO_TEXTO_ITEM = 500;

/**
 * Arma los ítems a partir de un texto con uno por renglón. Un renglón que
 * empieza con «#» abre una sección: los ítems que siguen quedan agrupados
 * bajo ese título, en la pantalla y en el PDF.
 */
export function armarItemsDesdeTexto(texto: string, opciones: string[]): ItemRegistro[] {
  const items: ItemRegistro[] = [];
  let seccion: string | null = null;
  for (const crudo of texto.split("\n")) {
    const renglon = crudo.trim();
    if (!renglon) continue;
    if (renglon.startsWith("#")) {
      seccion = renglon.replace(/^#+\s*/, "").slice(0, 120) || null;
      continue;
    }
    items.push({
      id: `i${String(items.length + 1).padStart(3, "0")}`,
      seccion,
      texto: renglon.slice(0, LARGO_MAXIMO_TEXTO_ITEM),
      opciones: [...opciones],
      valor: null,
      observacion: null,
    });
  }
  return items;
}

/** Arma los datos de cabecera a partir de renglones «Etiqueta: valor». */
export function armarEncabezadoDesdeTexto(texto: string): DatoEncabezado[] {
  return texto
    .split("\n")
    .map((renglon) => renglon.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((renglon) => {
      const corte = renglon.indexOf(":");
      return corte > 0
        ? { etiqueta: renglon.slice(0, corte).trim().slice(0, 60), valor: renglon.slice(corte + 1).trim().slice(0, 200) }
        : { etiqueta: renglon.slice(0, 60), valor: "" };
    });
}
