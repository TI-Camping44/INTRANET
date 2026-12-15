import { NextResponse, type NextRequest } from "next/server";
import { revisarSecreto } from "@/lib/trabajos-programados";
import { crearClienteAdministrador } from "@/lib/supabase/administrador";
import { botonesDelAviso, notificar } from "@/lib/notificaciones";
import { publicarEfemeridesDelDia } from "@/lib/anuncios-de-efemerides";
import { avisarFirmasPendientes } from "@/lib/avisos-firmas";
import { describirHace, estadoDelAutomatismo } from "@/lib/automatismos-ti";
import {
  DIAS_AVISO_CIERRE_CONTROL,
  describirPeriodo,
  periodoDe,
  periodosPendientes,
  sumarMesesAPeriodo,
} from "@/lib/controles-ti";
import { enviarCorreo, urlAbsoluta } from "@/lib/correo";
import { formatearFecha, hoyEnAsuncion, sumarDias } from "@/lib/formato";
import {
  CORREO_TODOS,
  DIAS_AVISO_ACCION,
  DIAS_AVISO_REVISION_DOCUMENTO,
  DIAS_AVISO_VENCIMIENTO_INTANGIBLE,
  DIAS_DE_REENVIO_DE_CORREO,
  DIAS_LIMITE_CIERRE_NC,
  ESTADOS_NC_ABIERTOS,
  ETIQUETAS_TIPO_AUDITORIA,
  esIntangible,
} from "@/lib/constantes";
import {
  DIAS_AVISO_RECLAMO,
  DIAS_VERIFICACION_PLAN_C,
  ESTADOS_RECLAMO_ABIERTOS,
  sumarDiasHabiles,
} from "@/lib/reclamos";

/**
 * Trabajo programado de alertas por vencimiento.
 *
 * Se ejecuta una vez por dia desde Vercel Cron (ver vercel.json) y
 * atiende cinco frentes:
 *   1. Acciones correctivas proximas a vencer.
 *   2. Acciones vencidas: aviso al responsable. Sin escalamiento al
 *      lider: lo retiro Calidad el 23 de septiembre.
 *   3. Documentos vigentes que se acercan a su fecha de revision.
 *   4. Riesgos que llegaron a su fecha de reevaluacion.
 *   5. Mantenimientos preventivos programados para la semana.
 *   6. Reenvio de las notificaciones cuyo correo no salio en su momento.
 *   7. Aviso de auditoria a la lista de distribucion de la empresa.
 *   8. Reclamos de clientes: contacto o resolucion vencidos, resolucion
 *      por vencer y verificacion del Plan C pendiente.
 *   9. No conformidades sin responder: aviso diario al responsable
 *      mientras la desviacion no tenga ninguna accion correctiva.
 *  10. Licencias, dominios y certificados que vencen en 30 dias o ya
 *      vencieron (MP-SOP-03, actividad 1).
 *  11. Controles periodicos de TI que tocan este mes, estan por cerrar
 *      sin registro o vencieron.
 *  12. Avisos de registros para firmar que no salieron en su momento.
 *
 * Corre con la clave de servicio porque no hay sesion de usuario. La
 * duplicacion de avisos se evita con la clave de unicidad de cada
 * notificacion, no con el estado del proceso.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface Resumen {
  accionesPorVencer: number;
  accionesVencidas: number;
  documentosPorRevisar: number;
  riesgosPorReevaluar: number;
  mantenimientosProximos: number;
  avisosDeAuditoria: number;
  correosReenviados: number;
  reclamosPorVencer: number;
  reclamosVencidos: number;
  verificacionesPendientes: number;
  ncSinResponder: number;
  vencimientosDeActivos: number;
  controlesTiPendientes: number;
  automatismosCaidos: number;
  saludosPublicados: number;
  /** Firmantes avisados por correo; -1 si el paso falló. */
  avisosDeFirma: number;
}

export async function GET(peticion: NextRequest) {
  // Vercel Cron envía el secreto en la cabecera Authorization, tomado de
  // la variable CRON_SECRET. Ver src/lib/trabajos-programados.ts.
  const rechazo = revisarSecreto(peticion.headers.get("authorization"));

  if (rechazo === "sin_secreto") {
    return NextResponse.json(
      {
        error: "CRON_SECRET no está configurada",
        detalle:
          "Sin esa variable Vercel no firma el trabajo programado y las " +
          "alertas no se envían. Cárguela y vuelva a desplegar.",
      },
      { status: 503 },
    );
  }

  if (rechazo) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const supabase = crearClienteAdministrador();
  const hoy = hoyEnAsuncion();

  const resumen: Resumen = {
    accionesPorVencer: 0,
    accionesVencidas: 0,
    documentosPorRevisar: 0,
    riesgosPorReevaluar: 0,
    mantenimientosProximos: 0,
    avisosDeAuditoria: 0,
    correosReenviados: 0,
    reclamosPorVencer: 0,
    reclamosVencidos: 0,
    verificacionesPendientes: 0,
    ncSinResponder: 0,
    vencimientosDeActivos: 0,
    controlesTiPendientes: 0,
    automatismosCaidos: 0,
    saludosPublicados: 0,
    avisosDeFirma: 0,
  };

  // -------------------------------------------------------------------
  // 1 y 2 · Acciones correctivas
  // -------------------------------------------------------------------
  const { data: acciones } = await supabase
    .from("nc_acciones")
    .select(
      "id, descripcion, fecha_limite, estado, nivel_escalamiento, responsable_id, " +
        "no_conformidad_id, no_conformidades:no_conformidad_id (codigo, titulo), " +
        "responsable:responsable_id (id, correo, nombre_completo, superior_id)",
    )
    .in("estado", ["pendiente", "en_curso"])
    .lte("fecha_limite", sumarDias(hoy, DIAS_AVISO_ACCION));

  for (const accion of (acciones ?? []) as any[]) {
    const responsable = accion.responsable;
    if (!responsable) continue;

    const enlace = `/no-conformidades/${accion.no_conformidad_id}`;
    const codigo = accion.no_conformidades?.codigo ?? "";
    const diasVencida = Math.floor(
      (new Date(`${hoy}T12:00:00`).getTime() -
        new Date(`${accion.fecha_limite}T12:00:00`).getTime()) /
        86_400_000,
    );

    if (diasVencida < 0) {
      // Aviso previo al vencimiento.
      await notificar(supabase, {
        usuarioId: responsable.id,
        correoDestino: responsable.correo,
        tipo: "accion_por_vencer",
        titulo: `Acción por vencer · ${codigo}`,
        mensaje:
          `La acción "${accion.descripcion}" vence el ${accion.fecha_limite}. ` +
          "Registre el avance en la ficha de la no conformidad.",
        enlace,
        entidad: "nc_acciones",
        entidadId: accion.id,
        claveUnicidad: `accion-por-vencer:${accion.id}:${accion.fecha_limite}`,
      });
      resumen.accionesPorVencer += 1;
      continue;
    }

    // Acción vencida: aviso al responsable.
    await notificar(supabase, {
      usuarioId: responsable.id,
      correoDestino: responsable.correo,
      tipo: "accion_vencida",
      titulo: `Acción vencida · ${codigo}`,
      mensaje:
        `La acción "${accion.descripcion}" venció el ${accion.fecha_limite} ` +
        `(${diasVencida} ${diasVencida === 1 ? "día" : "días"} de atraso).`,
      enlace,
      entidad: "nc_acciones",
      entidadId: accion.id,
      claveUnicidad: `accion-vencida:${accion.id}:${hoy}`,
    });
    resumen.accionesVencidas += 1;

    // El escalamiento por linea de mando se retiro el 23 de septiembre,
    // a pedido de Calidad: «que no avise nada a nadie, eso lo gestiono yo
    // por fuera». El aviso al responsable de la accion vencida se
    // conserva —es de el y de su trabajo—; lo que deja de salir es el
    // aviso al lider y al nivel siguiente.
    //
    // La columna `nivel_escalamiento` se conserva con lo que ya tenia
    // cargado: es historia de lo que paso, no una regla vigente. Si
    // Calidad lo vuelve a pedir, esto se reactiva sin migrar nada.
  }

  // -------------------------------------------------------------------
  // 3 · Documentos próximos a su revisión
  // -------------------------------------------------------------------
  const { data: documentos } = await supabase
    .from("documentos")
    .select(
      "id, codigo, titulo, fecha_proxima_revision, " +
        "responsable:responsable_id (id, correo)",
    )
    .eq("estado", "vigente")
    .lte("fecha_proxima_revision", sumarDias(hoy, DIAS_AVISO_REVISION_DOCUMENTO));

  for (const documento of (documentos ?? []) as any[]) {
    if (!documento.responsable) continue;

    await notificar(supabase, {
      usuarioId: documento.responsable.id,
      correoDestino: documento.responsable.correo,
      tipo: "documento_por_revisar",
      titulo: `Documento por revisar · ${documento.codigo ?? documento.titulo}`,
      mensaje:
        `"${documento.titulo}" tiene su revisión prevista para el ` +
        `${documento.fecha_proxima_revision}. Confirme la vigencia del contenido o publique una versión nueva.`,
      enlace: `/documentos/${documento.id}`,
      entidad: "documentos",
      entidadId: documento.id,
      claveUnicidad: `doc-revision:${documento.id}:${documento.fecha_proxima_revision}`,
    });
    resumen.documentosPorRevisar += 1;
  }

  // -------------------------------------------------------------------
  // 4 · Riesgos que llegaron a su fecha de reevaluación
  // -------------------------------------------------------------------
  const { data: riesgos } = await supabase
    .from("riesgos")
    .select("id, codigo, titulo, nivel, fecha_proxima_revision, responsable:responsable_id (id, correo)")
    .in("estado", ["identificado", "en_tratamiento", "materializado"])
    .lte("fecha_proxima_revision", hoy);

  for (const riesgo of (riesgos ?? []) as any[]) {
    if (!riesgo.responsable) continue;

    await notificar(supabase, {
      usuarioId: riesgo.responsable.id,
      correoDestino: riesgo.responsable.correo,
      tipo: "riesgo_por_reevaluar",
      titulo: `Riesgo por reevaluar · ${riesgo.codigo}`,
      mensaje:
        `"${riesgo.titulo}" (nivel ${riesgo.nivel}) alcanzó su fecha de reevaluación. ` +
        "Revise si la probabilidad y el impacto siguen vigentes.",
      enlace: `/riesgos/${riesgo.id}`,
      entidad: "riesgos",
      entidadId: riesgo.id,
      claveUnicidad: `riesgo-reevaluar:${riesgo.id}:${riesgo.fecha_proxima_revision}`,
    });
    resumen.riesgosPorReevaluar += 1;
  }

  // -------------------------------------------------------------------
  // 5 · Mantenimientos preventivos de la semana
  // -------------------------------------------------------------------
  // Primero se marcan como vencidos los que ya pasaron de fecha.
  await supabase.rpc("marcar_mantenimientos_vencidos");

  const { data: mantenimientos } = await supabase
    .from("mantenimientos")
    .select(
      "id, descripcion, fecha_programada, activo_id, activos:activo_id (codigo, nombre), " +
        "responsable:responsable_id (id, correo)",
    )
    .in("estado", ["programado", "vencido"])
    .lte("fecha_programada", sumarDias(hoy, 7));

  for (const mantenimiento of (mantenimientos ?? []) as any[]) {
    if (!mantenimiento.responsable) continue;

    await notificar(supabase, {
      usuarioId: mantenimiento.responsable.id,
      correoDestino: mantenimiento.responsable.correo,
      tipo: "mantenimiento_programado",
      titulo: `Mantenimiento programado · ${mantenimiento.activos?.codigo ?? ""}`,
      mensaje:
        `${mantenimiento.activos?.nombre ?? "Activo"} tiene mantenimiento previsto para el ` +
        `${mantenimiento.fecha_programada}.`,
      enlace: "/activos",
      entidad: "mantenimientos",
      entidadId: mantenimiento.id,
      claveUnicidad: `mantenimiento:${mantenimiento.id}:${mantenimiento.fecha_programada}`,
    });
    resumen.mantenimientosProximos += 1;
  }

  // -------------------------------------------------------------------
  // 6 · Reenvio de los correos pendientes
  // -------------------------------------------------------------------
  // Dentro de una peticion el envio tiene un tope de espera corto, para no
  // demorar la respuesta que ve la persona. Lo que no salio en aquel
  // momento se reintenta aca, donde nadie esta esperando.
  const { data: pendientes } = await supabase
    .from("notificaciones")
    .select("id, tipo, titulo, mensaje, enlace, entidad_id, usuarios:usuario_id (correo)")
    .eq("requiere_correo", true)
    .eq("correo_enviado", false)
    .gte(
      "creado_en",
      new Date(Date.now() - DIAS_DE_REENVIO_DE_CORREO * 86_400_000).toISOString(),
    )
    .order("creado_en", { ascending: true })
    .limit(50);

  for (const notificacion of (pendientes ?? []) as any[]) {
    const destino = notificacion.usuarios?.correo;
    if (!destino) continue;

    // LOS BOTONES SE DEDUCEN ACA TAMBIEN. Por este camino sale casi
    // todo el correo —el envio dentro de la peticion tiene seis segundos
    // y rara vez llega— asi que si el reenvio mandara un solo boton, el
    // correo que la gente recibe seria el incompleto. Y el enlace
    // deducido pisa al guardado: las filas escritas antes del 19 de
    // noviembre apuntan al formulario, y rotular eso «Ver la no
    // conformidad» seria peor que el problema original.
    const botones = botonesDelAviso({
      tipo: notificacion.tipo,
      entidadId: notificacion.entidad_id,
    });

    const enviado = await enviarCorreo({
      para: destino,
      asunto: notificacion.titulo,
      titulo: notificacion.titulo,
      cuerpo: notificacion.mensaje,
      enlace: urlAbsoluta(botones?.enlace ?? notificacion.enlace),
      textoEnlace: botones?.texto,
      enlaceSecundario: botones ? urlAbsoluta(botones.enlaceSecundario) : null,
      textoEnlaceSecundario: botones?.textoSecundario,
    });

    if (enviado) {
      await supabase
        .from("notificaciones")
        .update({ correo_enviado: true, correo_enviado_en: new Date().toISOString() })
        .eq("id", notificacion.id);
      resumen.correosReenviados += 1;
    }
  }

  // ---------------------------------------------------------------
  // 7 · Aviso de auditoria a toda la empresa
  // ---------------------------------------------------------------
  // Calidad fija la fecha al planificar la auditoria. Ese dia sale un
  // correo a la lista de distribucion: es un anuncio, no una asignacion,
  // asi que no genera notificacion en la campana de nadie.
  //
  // Se toman tambien las fechas ya pasadas (lte y no eq): si el trabajo
  // no corrio un dia, el aviso sale al siguiente en vez de perderse. La
  // marca `aviso_enviado` es lo que evita que se repita.
  const { data: auditoriasPorAvisar } = await supabase
    .from("auditorias")
    .select("id, codigo, tipo, objetivo, fecha_planificada")
    .eq("aviso_enviado", false)
    .not("fecha_aviso", "is", null)
    .lte("fecha_aviso", hoy)
    .in("estado", ["planificada", "en_curso"]);

  for (const auditoria of (auditoriasPorAvisar ?? []) as any[]) {
    const enviado = await enviarCorreo({
      para: CORREO_TODOS,
      asunto: `Auditoría ${auditoria.codigo} · ${formatearFecha(auditoria.fecha_planificada)}`,
      titulo: `Auditoría ${ETIQUETAS_TIPO_AUDITORIA[auditoria.tipo] ?? auditoria.tipo}`,
      cuerpo:
        `Se realizará la auditoría ${auditoria.codigo} el ` +
        `${formatearFecha(auditoria.fecha_planificada)}.\n\n${auditoria.objetivo}`,
      enlace: urlAbsoluta(`/auditorias/${auditoria.id}`),
      textoEnlace: "Ver la auditoría",
    });

    if (enviado) {
      await supabase.from("auditorias").update({ aviso_enviado: true }).eq("id", auditoria.id);
      resumen.avisosDeAuditoria += 1;
    }
  }

  // ---------------------------------------------------------------
  // 8 · Reclamos de clientes
  // ---------------------------------------------------------------
  // ES LO QUE HACE QUE EL PLAZO EXISTA. El procedimiento pone 24 horas
  // habiles para el primer contacto y de 3 a 15 dias habiles para
  // resolver; sin un aviso, el unico que mira el vencimiento es quien
  // abre el listado, y el caso vencido es justamente el que nadie abrio.
  //
  // El aviso va al gestor del caso, con copia al responsable del area
  // cuando esta cargado y es otra persona. No hay escalamiento al lider:
  // el mismo criterio que Calidad fijo para las acciones correctivas.
  //
  // LO VENCIDO SE AVISA TODOS LOS DIAS, no una sola vez: por eso la clave
  // de unicidad de esos dos avisos lleva la fecha de hoy y no la del
  // vencimiento. Es la convencion que ya tiene «accion vencida», y la
  // razon es la misma: un plazo incumplido que avisa una vez y despues se
  // calla vuelve a ser un plazo que nadie mira. Se comprobo en la corrida
  // real del 30 de septiembre: REC-2026-901 estaba vencido desde el 26,
  // aviso ese dia y al dia siguiente ya no aviso nada.
  //
  // «Por vencer» sigue atado al vencimiento, que es lo correcto: es un
  // adelanto, y un adelanto repetido todos los dias no adelanta nada.
  const { data: reclamos } = await supabase
    .from("reclamos")
    .select(
      "id, codigo, titulo, plan, estado, tramite_digemabel, cliente_nombre, " +
        "fecha_limite_contacto, fecha_contacto, fecha_limite_resolucion, fecha_resolucion, " +
        "gestor:gestor_id (id, correo), responsable_area:responsable_area_id (id, correo)",
    )
    .in("estado", ESTADOS_RECLAMO_ABIERTOS);

  const limiteAviso = sumarDiasHabiles(hoy, DIAS_AVISO_RECLAMO);

  for (const reclamo of (reclamos ?? []) as any[]) {
    const destinatarios = [reclamo.gestor, reclamo.responsable_area].filter(
      (persona, indice, todos) =>
        persona && todos.findIndex((otra) => otra?.id === persona.id) === indice,
    );
    if (destinatarios.length === 0) continue;

    const avisar = async (
      tipo: "reclamo_vencido" | "reclamo_por_vencer",
      titulo: string,
      mensaje: string,
      clave: string,
    ) => {
      for (const persona of destinatarios) {
        await notificar(supabase, {
          usuarioId: persona.id,
          correoDestino: persona.correo,
          tipo,
          titulo,
          mensaje,
          enlace: `/reclamos/${reclamo.id}`,
          entidad: "reclamos",
          entidadId: reclamo.id,
          claveUnicidad: `${clave}:${persona.id}`,
        });
      }
    };

    // El primer contacto no lo tapa nada: el tramite ante la DIGEMABEL
    // suspende la resolucion, pero si al cliente todavia no se le hablo,
    // ese plazo esta vencido igual.
    if (!reclamo.fecha_contacto && reclamo.fecha_limite_contacto < hoy) {
      await avisar(
        "reclamo_vencido",
        `Sin contactar al cliente · ${reclamo.codigo}`,
        `El plazo para el primer contacto de "${reclamo.titulo}" (${reclamo.cliente_nombre}) ` +
          `venció el ${formatearFecha(reclamo.fecha_limite_contacto)} y el caso sigue sin contacto ` +
          "registrado. Llame al cliente y deje la fecha cargada.",
        `reclamo-contacto:${reclamo.id}:${hoy}`,
      );
      resumen.reclamosVencidos += 1;
    }

    // Un caso suspendido por tramite no tiene plazo corriendo: avisar de
    // un vencimiento detenido seria pedir algo que no se puede hacer.
    if (reclamo.fecha_resolucion || reclamo.tramite_digemabel) continue;

    if (reclamo.fecha_limite_resolucion < hoy) {
      await avisar(
        "reclamo_vencido",
        `Reclamo vencido · ${reclamo.codigo}`,
        `"${reclamo.titulo}" (${reclamo.cliente_nombre}) tenía que estar resuelto el ` +
          `${formatearFecha(reclamo.fecha_limite_resolucion)} y sigue abierto. ` +
          "Resuélvalo o registre por qué no se pudo.",
        `reclamo-vencido:${reclamo.id}:${hoy}`,
      );
      resumen.reclamosVencidos += 1;
    } else if (reclamo.fecha_limite_resolucion <= limiteAviso) {
      await avisar(
        "reclamo_por_vencer",
        `Reclamo por vencer · ${reclamo.codigo}`,
        `"${reclamo.titulo}" (${reclamo.cliente_nombre}) vence el ` +
          `${formatearFecha(reclamo.fecha_limite_resolucion)}.`,
        `reclamo-por-vencer:${reclamo.id}:${reclamo.fecha_limite_resolucion}`,
      );
      resumen.reclamosPorVencer += 1;
    }
  }

  // Verificacion con el cliente a los 30 dias de cerrar un Plan C. Son
  // dias corridos y no habiles: el procedimiento habla de un mes despues,
  // no de una carga de trabajo.
  const { data: porVerificar } = await supabase
    .from("reclamos")
    .select("id, codigo, titulo, cliente_nombre, fecha_cierre, gestor:gestor_id (id, correo)")
    .eq("plan", "c")
    .eq("estado", "cerrado")
    .is("fecha_verificacion", null)
    .not("fecha_cierre", "is", null)
    .lte("fecha_cierre", sumarDias(hoy, -DIAS_VERIFICACION_PLAN_C));

  for (const reclamo of (porVerificar ?? []) as any[]) {
    if (!reclamo.gestor) continue;

    await notificar(supabase, {
      usuarioId: reclamo.gestor.id,
      correoDestino: reclamo.gestor.correo,
      tipo: "reclamo_verificacion_pendiente",
      titulo: `Verificación pendiente · ${reclamo.codigo}`,
      mensaje:
        `Se cumplieron ${DIAS_VERIFICACION_PLAN_C} días del cierre de "${reclamo.titulo}" ` +
        `(${reclamo.cliente_nombre}). El Plan C pide volver a hablar con el cliente y dejar ` +
        "registrado si la solución se sostuvo.",
      enlace: `/reclamos/${reclamo.id}`,
      entidad: "reclamos",
      entidadId: reclamo.id,
      claveUnicidad: `reclamo-verificacion:${reclamo.id}`,
    });
    resumen.verificacionesPendientes += 1;
  }

  // ---------------------------------------------------------------
  // 9 · No conformidades sin responder
  // ---------------------------------------------------------------
  // RESPONDER ES CARGAR LA ACCION CORRECTIVA, y para eso el plazo es de
  // DIAS_LIMITE_CIERRE_NC dias corridos desde la deteccion. Cerrarla no
  // tiene plazo: las acciones pueden necesitar el tiempo que necesiten.
  //
  // El aviso sale TODOS LOS DIAS mientras no haya ni una accion cargada,
  // por eso la clave de unicidad lleva la fecha de hoy. Hasta ahora el
  // responsable recibia un correo el dia que se le asignaba la desviacion
  // y despues nada: el plazo mas corto del sistema era el unico sin
  // recordatorio.
  const { data: sinResponder } = await supabase
    .from("no_conformidades")
    .select(
      "id, codigo, titulo, fecha_deteccion, fecha_limite_cierre, " +
        "responsable:responsable_id (id, correo), nc_acciones (id)",
    )
    .in("estado", ESTADOS_NC_ABIERTOS);

  for (const nc of (sinResponder ?? []) as any[]) {
    if (!nc.responsable) continue;
    if ((nc.nc_acciones ?? []).length > 0) continue;

    const limite = nc.fecha_limite_cierre;
    const dias =
      limite === null
        ? null
        : Math.round(
            (new Date(`${limite}T12:00:00`).getTime() - new Date(`${hoy}T12:00:00`).getTime()) /
              86_400_000,
          );

    const cuanto =
      dias === null
        ? `Tiene ${DIAS_LIMITE_CIERRE_NC} días corridos desde la detección para responderla.`
        : dias > 1
          ? `Vence en ${dias} días, el ${formatearFecha(limite)}.`
          : dias === 1
            ? `Vence mañana, ${formatearFecha(limite)}.`
            : dias === 0
              ? `Vence hoy, ${formatearFecha(limite)}.`
              : `Venció el ${formatearFecha(limite)}, hace ${Math.abs(dias)} ` +
                `${Math.abs(dias) === 1 ? "día" : "días"}.`;

    await notificar(supabase, {
      usuarioId: nc.responsable.id,
      correoDestino: nc.responsable.correo,
      tipo: "no_conformidad_por_responder",
      titulo: `Sin responder · ${nc.codigo}`,
      mensaje:
        `"${nc.titulo}" sigue sin ninguna acción correctiva cargada. ${cuanto} ` +
        "Responder es cargar el análisis de causa raíz y al menos una acción; el cierre " +
        "puede llevar el tiempo que las acciones necesiten.",
      // LLEVA A LA DESVIACION, NO AL FORMULARIO DE CARGA. Hasta el 19 de
      // noviembre apuntaba a `/acciones/nueva?nc=<id>`, asi que quien
      // apretaba «Abrir en la Intranet» caia en el formulario vacio sin
      // haber visto nunca la desviacion: ni la descripcion completa, ni
      // el area, ni la severidad, ni quien la detecto. Lo marco Ariel
      // Kemper, que es justamente el responsable de la NC-2026-010 y el
      // destinatario del aviso. El correo le pide analizar la causa
      // raiz: para eso hay que leer el hallazgo primero. La ficha ya
      // lleva «Cargar la accion correctiva» para quien puede cargarla,
      // asi que no se pierde el camino, se le antepone el detalle. Y es
      // ademas lo que hacen las otras seis alertas del archivo, que
      // llevan todas a la ficha del registro.
      enlace: `/no-conformidades/${nc.id}`,
      entidad: "no_conformidades",
      entidadId: nc.id,
      claveUnicidad: `nc-sin-responder:${nc.id}:${hoy}`,
    });
    resumen.ncSinResponder += 1;
  }

  // ---------------------------------------------------------------
  // 10 · Vencimiento de licencias, dominios y certificados
  // ---------------------------------------------------------------
  // Lo exige el MP-SOP-03, actividad 1: los intangibles se registran con
  // «alerta de vencimiento a 30 días». La ficha ya guardaba la fecha en
  // `vencimiento_garantia`, pero nada la miraba: lo encontró la auditoría
  // interna en la NC-2026-024.
  //
  // Por vencer se avisa UNA vez por fecha de vencimiento —es un adelanto—
  // y vencido se avisa TODOS LOS DÍAS, con la fecha de hoy en la clave:
  // la misma convención que las acciones y los reclamos, por la misma
  // razón. Una licencia vencida que avisa una vez y se calla es una
  // licencia que nadie renueva. Renovar es cargar la fecha nueva en la
  // ficha, y eso corta el aviso.
  //
  // Las suscripciones mensuales van sin fecha: se renuevan con cada
  // factura y no tienen un vencimiento que avisar.
  const { data: porVencer } = await supabase
    .from("activos")
    .select(
      "id, codigo, nombre, categoria, vencimiento_garantia, " +
        "responsable:responsable_id (id, correo)",
    )
    .neq("estado", "dado_de_baja")
    .not("vencimiento_garantia", "is", null)
    .lte("vencimiento_garantia", sumarDias(hoy, DIAS_AVISO_VENCIMIENTO_INTANGIBLE));

  for (const activo of (porVencer ?? []) as any[]) {
    if (!activo.responsable || !esIntangible(activo.categoria)) continue;

    const vencido = activo.vencimiento_garantia < hoy;
    const fecha = formatearFecha(activo.vencimiento_garantia);

    await notificar(supabase, {
      usuarioId: activo.responsable.id,
      correoDestino: activo.responsable.correo,
      tipo: "vencimiento_de_activo",
      titulo: `${vencido ? "Vencido" : "Por vencer"} · ${activo.codigo}`,
      mensaje: vencido
        ? `"${activo.nombre}" venció el ${fecha}. Renuévelo y cargue la fecha nueva en la ficha, ` +
          "o pase el activo a «Dado de baja» si ya no se usa."
        : `"${activo.nombre}" vence el ${fecha}. Gestione la renovación y cargue la fecha nueva ` +
          "en la ficha cuando esté confirmada.",
      enlace: `/activos/${activo.id}`,
      entidad: "activos",
      entidadId: activo.id,
      claveUnicidad: vencido
        ? `activo-vencido:${activo.id}:${hoy}`
        : `activo-por-vencer:${activo.id}:${activo.vencimiento_garantia}`,
    });
    resumen.vencimientosDeActivos += 1;
  }

  // ---------------------------------------------------------------
  // 11 · Controles periódicos de TI que tocan o vencieron
  // ---------------------------------------------------------------
  // El cronograma de Informática dice qué control toca cada mes, pero
  // hasta ahora solo lo veía quien abría la pantalla. Ahora el
  // responsable recibe tres avisos por período, y ninguno más:
  //   - el primer día que corre el trabajo en el mes que le toca;
  //   - cuando quedan DIAS_AVISO_CIERRE_CONTROL días para que el mes
  //     termine y sigue sin registro;
  //   - una vez, cuando el mes terminó sin registro.
  // Las claves llevan el período y no la fecha de hoy: un control
  // vencido no se recuerda todos los días, porque sigue a la vista en
  // el cronograma con su estado «Vencido» y la auditoría lo va a mirar
  // ahí.
  const { data: controles } = await supabase
    .from("controles_ti")
    .select(
      "id, codigo, nombre, frecuencia_meses, primer_periodo, " +
        "responsable:responsable_id (id, correo), control_ti_ejecuciones (periodo)",
    )
    .eq("vigente", true);

  const periodoActual = periodoDe(hoy);
  const finDeMes = sumarDias(sumarMesesAPeriodo(periodoActual, 1), -1);
  const cierreCercano = hoy >= sumarDias(finDeMes, -DIAS_AVISO_CIERRE_CONTROL);

  for (const control of (controles ?? []) as any[]) {
    if (!control.responsable) continue;

    const ejecutados = new Set<string>(
      (control.control_ti_ejecuciones ?? []).map((e: { periodo: string }) => e.periodo),
    );

    for (const periodo of periodosPendientes(control, ejecutados, hoy)) {
      const enCurso = periodo === periodoActual;
      const momento = !enCurso ? "vencido" : cierreCercano ? "por-cerrar" : "toca";
      const titulos = {
        toca: `Control de TI este mes · ${control.codigo}`,
        "por-cerrar": `Control de TI sin registrar · ${control.codigo}`,
        vencido: `Control de TI vencido · ${control.codigo}`,
      } as const;
      const mensajes = {
        toca:
          `«${control.nombre}» toca en ${describirPeriodo(periodo).toLowerCase()}. ` +
          "Ejecútelo y registre el resultado con su evidencia en Informática → Controles.",
        "por-cerrar":
          `«${control.nombre}» toca en ${describirPeriodo(periodo).toLowerCase()} y sigue sin ` +
          `registro. El mes termina el ${formatearFecha(finDeMes)}.`,
        vencido:
          `«${control.nombre}» tocaba en ${describirPeriodo(periodo).toLowerCase()} y no se ` +
          "registró. Ejecútelo y regístrelo en ese período, o deje escrito por qué no se hizo.",
      } as const;

      await notificar(supabase, {
        usuarioId: control.responsable.id,
        correoDestino: control.responsable.correo,
        tipo: "control_ti_pendiente",
        titulo: titulos[momento],
        mensaje: mensajes[momento],
        enlace: `/informatica/controles/${control.id}`,
        entidad: "controles_ti",
        entidadId: control.id,
        claveUnicidad: `control-ti:${control.id}:${periodo}:${momento}`,
      });
      resumen.controlesTiPendientes += 1;
    }
  }

  // ---------------------------------------------------------------
  // 12 · Automatismos de TI caídos o con error
  // ---------------------------------------------------------------
  // Un Apps Script que pierde su activador o su autorización deja de
  // correr sin avisar a nadie. Cada script avisa a la Intranet que
  // corrió; acá se mira quién se calló.
  //
  // Caído se avisa UNA vez por caída: la clave lleva el último aviso
  // del script, así que no se repite todos los días —el automatismo
  // sigue en rojo en la pantalla— y vuelve a avisar si el script revive
  // y se vuelve a caer. Con error se avisa una vez por día mientras el
  // último aviso siga siendo un error.
  //
  // El estado sale de `estadoDelAutomatismo`, la misma regla que usa la
  // pantalla: si cada uno tuviera su cuenta, la pantalla podría decir
  // «al día» de un automatismo por el que ya llegó el aviso de caído.
  const { data: automatismos } = await supabase
    .from("vista_automatismos_ti")
    .select(
      "id, nombre, clave, vigente, frecuencia_horas, ultimo_latido_en, ultimo_resultado, " +
        "ultimo_mensaje, responsable:responsable_id (id, correo)",
    )
    .eq("vigente", true)
    .not("responsable_id", "is", null);

  const ahora = new Date();
  for (const automatismo of (automatismos ?? []) as any[]) {
    if (!automatismo.responsable) continue;
    const estado = estadoDelAutomatismo(automatismo, ahora);
    if (estado !== "caido" && estado !== "con_error") continue;

    const caido = estado === "caido";
    await notificar(supabase, {
      usuarioId: automatismo.responsable.id,
      correoDestino: automatismo.responsable.correo,
      tipo: "automatismo_caido",
      titulo: `${caido ? "Automatismo caído" : "Automatismo con error"} · ${automatismo.nombre}`,
      mensaje: caido
        ? `«${automatismo.nombre}» no avisa desde ${describirHace(automatismo.ultimo_latido_en, ahora)}. ` +
          "Revise su activador y su autorización en el proyecto de Apps Script."
        : `«${automatismo.nombre}» avisó un error: ${automatismo.ultimo_mensaje ?? "sin detalle"}.`,
      enlace: `/informatica/automatismos/${automatismo.id}`,
      entidad: "automatismos_ti",
      entidadId: automatismo.id,
      claveUnicidad: caido
        ? `automatismo-caido:${automatismo.id}:${automatismo.ultimo_latido_en}`
        : `automatismo-error:${automatismo.id}:${hoy}`,
    });
    resumen.automatismosCaidos += 1;
  }

  // -------------------------------------------------------------------
  // Avisos de registros para firmar que no salieron
  // -------------------------------------------------------------------
  //
  // «Mandar a firmar» intenta avisar dentro de la petición, con el tope
  // de seis segundos, y casi nunca alcanza. Lo que quedó sin `avisado_en`
  // sale acá, sin tope. En su propio `try` por la misma razón que los
  // saludos: un correo de firmas no se lleva puesto el resto.
  try {
    const avisos = await avisarFirmasPendientes(supabase);
    resumen.avisosDeFirma = avisos.avisadas;
  } catch {
    resumen.avisosDeFirma = -1;
  }

  // -------------------------------------------------------------------
  // Los saludos del día en el muro
  // -------------------------------------------------------------------
  //
  // VA ACÁ Y NO EN UN CRON PROPIO. Son cuatro renglones de trabajo y el
  // plan de Vercel cuenta los trabajos programados, así que un cuarto
  // es gastar un cupo escaso en algo que este ya tiene resuelto: corre
  // una vez por día, a las 11:00 UTC —las 08:00 en Asunción—, que es
  // además buena hora para un saludo.
  //
  // Va al final y en su propio `try`: si algo falla acá, las alertas que
  // se mandaron arriba ya salieron y no se pierden por un cumpleaños.
  try {
    const saludos = await publicarEfemeridesDelDia(supabase, hoy);
    resumen.saludosPublicados = saludos.creadas;
  } catch (error) {
    return NextResponse.json({
      ejecutado: hoy,
      resumen,
      saludosConError: error instanceof Error ? error.message : String(error),
    });
  }

  return NextResponse.json({ ejecutado: hoy, resumen });
}

/**
 * Sube por la linea de mando tantos niveles como indique el escalamiento.
 * Si la cadena se corta antes, devuelve el ultimo superior disponible.
 */
async function resolverSuperior(
  supabase: ReturnType<typeof crearClienteAdministrador>,
  superiorId: string | null,
  niveles: number,
): Promise<{ id: string; correo: string } | null> {
  let actual = superiorId;
  let anterior: { id: string; correo: string } | null = null;

  for (let nivel = 1; nivel <= niveles && actual; nivel += 1) {
    const { data } = await supabase
      .from("usuarios")
      .select("id, correo, superior_id, activo")
      .eq("id", actual)
      .maybeSingle();

    if (!data || !data.activo) break;

    anterior = { id: data.id, correo: data.correo };
    if (nivel === niveles) return anterior;
    actual = data.superior_id;
  }

  return anterior;
}
