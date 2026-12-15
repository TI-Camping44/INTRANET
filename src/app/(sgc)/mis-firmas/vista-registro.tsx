import { CheckCircle2, Clock } from "lucide-react";

import { Insignia } from "@/components/ui/insignia";
import { Tarjeta, TarjetaCabecera, TarjetaContenido, TarjetaTitulo } from "@/components/ui/tarjeta";
import { formatearFechaHora } from "@/lib/formato";
import {
  ETIQUETAS_CONCLUSION,
  ETIQUETAS_ESTADO_REGISTRO,
  ETIQUETAS_TIPO_REGISTRO,
  agruparPorSeccion,
  codigoRegistro,
  type EstadoRegistroFirma,
  type FirmanteRegistro,
  type RegistroFirma,
} from "@/lib/firmas";

export const VARIANTE_ESTADO_REGISTRO: Record<EstadoRegistroFirma, "neutra" | "advertencia" | "exito" | "peligro"> = {
  borrador: "neutra",
  en_firma: "advertencia",
  firmado: "exito",
  anulado: "peligro",
};

/** La cabecera del registro: código, tipo, estado, título y descripción. */
export function CabeceraRegistro({ registro }: { registro: RegistroFirma }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-atenuado-contraste">
        <span className="tabular font-semibold">{codigoRegistro(registro.numero)}</span>
        <span>{ETIQUETAS_TIPO_REGISTRO[registro.tipo]}</span>
        <Insignia variante={VARIANTE_ESTADO_REGISTRO[registro.estado]}>
          {ETIQUETAS_ESTADO_REGISTRO[registro.estado]}
        </Insignia>
      </div>
      {registro.descripcion ? (
        <p className="text-xs leading-relaxed text-atenuado-contraste">{registro.descripcion}</p>
      ) : null}
      {registro.encabezado.length > 0 ? (
        <dl className="mt-2 grid gap-x-4 gap-y-1 rounded-md border border-borde p-3 text-xs sm:grid-cols-2">
          {registro.encabezado.map((dato) => (
            <div key={dato.etiqueta} className="min-w-0">
              <dt className="text-[11px] text-atenuado-contraste">{dato.etiqueta}</dt>
              <dd className="break-words font-medium">{dato.valor || "—"}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/** Los ítems, de solo lectura, como se van a firmar. */
export function ItemsDeSoloLectura({ registro }: { registro: RegistroFirma }) {
  return (
    <div className="space-y-4">
      {agruparPorSeccion(registro.items).map((grupo, indice) => (
        <div key={`${grupo.seccion ?? "sin-seccion"}-${indice}`} className="space-y-1.5">
          {grupo.seccion ? <p className="text-xs font-semibold">{grupo.seccion}</p> : null}
          <ul className="divide-y divide-borde rounded-md border border-borde">
            {grupo.items.map((item) => (
              <li key={item.id} className="flex flex-col gap-1 p-2.5 text-xs sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="break-words leading-relaxed">{item.texto}</p>
                  {item.observacion ? (
                    <p className="mt-0.5 text-[11px] text-atenuado-contraste">Obs.: {item.observacion}</p>
                  ) : null}
                </div>
                {item.opciones.length > 0 ? (
                  <span
                    className={
                      item.valor
                        ? "shrink-0 font-semibold sm:pl-3 sm:text-right"
                        : "shrink-0 font-semibold text-semaforo-critico sm:pl-3 sm:text-right"
                    }
                  >
                    {item.valor ?? "Sin responder"}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="rounded-md border border-borde bg-atenuado/40 p-3 text-xs">
        <p>
          <span className="font-semibold">Resultado del control: </span>
          {registro.conclusion ? ETIQUETAS_CONCLUSION[registro.conclusion] : "sin declarar"}
        </p>
        {registro.observaciones ? (
          <p className="mt-1 whitespace-pre-line leading-relaxed">{registro.observaciones}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Quién firma y en qué estado está cada firma. */
export function ListaDeFirmantes({ firmantes }: { firmantes: FirmanteRegistro[] }) {
  return (
    <Tarjeta>
      <TarjetaCabecera>
        <TarjetaTitulo className="text-sm">Firmas</TarjetaTitulo>
      </TarjetaCabecera>
      <TarjetaContenido>
        <ul className="space-y-2">
          {[...firmantes]
            .sort((a, b) => a.orden - b.orden)
            .map((firmante) => (
              <li key={firmante.id} className="flex items-start gap-2 rounded-md border border-borde p-2.5 text-xs">
                {firmante.firmado_en ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-semaforo-bajo" aria-hidden />
                ) : (
                  <Clock className="mt-0.5 size-4 shrink-0 text-semaforo-medio" aria-hidden />
                )}
                <div className="min-w-0">
                  <p className="font-semibold">{firmante.rol_firma}</p>
                  <p className="break-words">
                    {firmante.nombre} · <span className="text-atenuado-contraste">{firmante.correo}</span>
                  </p>
                  <p className={firmante.firmado_en ? "text-semaforo-bajo" : "text-atenuado-contraste"}>
                    {firmante.firmado_en
                      ? `Firmó electrónicamente el ${formatearFechaHora(firmante.firmado_en)}`
                      : firmante.avisado_en
                        ? `Pendiente · avisado el ${formatearFechaHora(firmante.avisado_en)}`
                        : "Pendiente"}
                  </p>
                  {firmante.comentario ? <p className="mt-0.5 italic">«{firmante.comentario}»</p> : null}
                </div>
              </li>
            ))}
        </ul>
      </TarjetaContenido>
    </Tarjeta>
  );
}
