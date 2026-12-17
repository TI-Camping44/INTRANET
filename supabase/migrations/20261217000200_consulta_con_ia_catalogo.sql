-- =====================================================================
-- Consulta con IA: qué puede leer y cómo se describe cada tabla
-- =====================================================================
--
-- Carga la lista blanca de `20261217000100_consulta_con_ia.sql`. Cada
-- fila dice a qué módulo pertenece la tabla, qué guarda (en palabras
-- que la IA usa para elegir dónde buscar), la ruta de su ficha en la
-- Intranet y en qué columnas busca `ia_buscar()`.
--
-- Una tabla nueva entra a la IA con una fila acá, en una migración
-- nueva. Estar en la lista NO da permiso de nada: la lectura pasa por
-- RLS con la sesión de quien pregunta.
-- =====================================================================

insert into public.ia_tablas (tabla, modulo, descripcion, enlace, columnas_busqueda, columnas_ocultas, orden) values
-- Calidad · Información documentada
('public.documentos', 'Calidad · Información documentada', 'Documentos del sistema de gestión (manuales de proceso, procedimientos, instructivos, políticas, planes, formularios y registros): código, título, tipo, estado (vigente, obsoleto, anulado, en revisión), versión declarada, fechas de aprobación, vigencia y próxima revisión, proceso al que pertenecen y empresa del grupo. El contenido se lee con leer_documento.', '/documentos/{id}', '{codigo,titulo,descripcion,categoria}', '{}', 10),
('public.documento_versiones', 'Calidad · Información documentada', 'Historial de versiones de cada documento: número, estado, resumen de cambios, quién la elaboró y aprobó y cuándo.', '/documentos/{documento_id}', '{}', '{}', 11),
('public.documento_categorias', 'Calidad · Información documentada', 'Carpetas de la lista maestra de documentos.', '/documentos', '{}', '{}', 12),
('public.documento_revisores', 'Calidad · Información documentada', 'Revisores de cada versión de un documento y su respuesta.', null, '{}', '{}', 13),
('public.documento_lecturas', 'Calidad · Información documentada', 'Quién confirmó haber leído cada versión de un documento.', null, '{}', '{}', 14),
('public.documento_difusion', 'Calidad · Información documentada', 'A quién o a qué proceso se difundió cada documento.', null, '{}', '{}', 15),
('public.procesos', 'Calidad · Mapa de procesos', 'Procesos del mapa de procesos (versiones 00 y 01; la 01 es la que usa casi todo el sistema), con su código, tipo y responsable.', null, '{codigo,nombre}', '{}', 16),
('public.normas', 'Calidad · Mapa de procesos', 'Normas de referencia (ISO 9001 y otras).', null, '{}', '{}', 17),
-- Calidad · No conformidades
('public.no_conformidades', 'Calidad · No conformidades', 'No conformidades (desviaciones): código NC-AAAA-NNN, título, descripción, origen, severidad (menor, mayor, observación), estado (abierta, en tratamiento, cerrada), área, empresa afectada, detección, responsable, plazo de cierre (15 días corridos), causa raíz, eficacia y cierre.', '/no-conformidades/{id}', '{codigo,titulo,descripcion,area}', '{}', 20),
('public.nc_acciones', 'Calidad · No conformidades', 'Tareas de la acción correctiva de cada no conformidad: descripción, tipo, responsable, fecha límite, estado, fecha de ejecución, si se ejecutó en plazo, evidencia y verificación.', '/no-conformidades/{no_conformidad_id}', '{descripcion}', '{}', 21),
('public.nc_porques', 'Calidad · No conformidades', 'Análisis de los cinco porqués de las no conformidades que lo tienen (registro histórico).', '/no-conformidades/{no_conformidad_id}', '{}', '{}', 22),
-- Calidad · Riesgos
('public.riesgos', 'Calidad · Riesgos y oportunidades', 'Riesgos y oportunidades (columna tipo): código, título, descripción, causas, consecuencias, probabilidad × severidad = nivel (1-3 bajo, 4-9 moderado, 10-14 alto, 15-25 crítico), estado, responsable y fechas de evaluación. Las oportunidades se valoran por beneficio × factibilidad.', '/riesgos/{id}', '{codigo,titulo,descripcion}', '{}', 30),
('public.riesgo_acciones', 'Calidad · Riesgos y oportunidades', 'Acciones de tratamiento de cada riesgo u oportunidad: descripción, responsable, plazo, estado, ejecución y eficacia.', '/riesgos/{riesgo_id}', '{descripcion}', '{}', 31),
('public.riesgo_evaluaciones', 'Calidad · Riesgos y oportunidades', 'Historial de evaluaciones de cada riesgo (probabilidad, severidad y nivel en cada fecha).', '/riesgos/{riesgo_id}', '{}', '{}', 32),
('public.riesgo_documentos', 'Calidad · Riesgos y oportunidades', 'Documentos contra los que se identificó cada riesgo.', '/riesgos/{riesgo_id}', '{}', '{}', 33),
-- Calidad · Auditorías
('public.auditorias', 'Calidad · Auditorías internas', 'Auditorías internas: código, tipo, objetivo, alcance, fechas planificadas y reales, estado, auditor líder, empresa auditada y conclusiones.', '/auditorias/{id}', '{codigo,objetivo,alcance}', '{}', 40),
('public.programas_auditoria', 'Calidad · Auditorías internas', 'Programas anuales de auditoría y su aprobación.', '/auditorias/programas/{id}', '{nombre}', '{}', 41),
('public.auditoria_hallazgos', 'Calidad · Auditorías internas', 'Hallazgos de auditorías (registro histórico).', '/auditorias/{auditoria_id}', '{}', '{}', 42),
('public.auditoria_equipo', 'Calidad · Auditorías internas', 'Equipo auditor de cada auditoría.', '/auditorias/{auditoria_id}', '{}', '{}', 43),
('public.auditoria_documentos', 'Calidad · Auditorías internas', 'Documentos que abarca cada auditoría.', '/auditorias/{auditoria_id}', '{}', '{}', 44),
('public.auditoria_procesos', 'Calidad · Auditorías internas', 'Procesos que abarca cada auditoría (auditorías anteriores al 6/10).', '/auditorias/{auditoria_id}', '{}', '{}', 45),
-- Calidad · Cambios
('public.cambios', 'Calidad · Gestión de cambios', 'Cambios planificados al sistema de gestión: código, título, propósito y consecuencias, estado, responsable, fechas de solicitud, aprobación, implementación y revisión, resultado y decisión.', '/cambios/{id}', '{codigo,titulo,proposito}', '{}', 50),
-- Calidad · Reclamos
('public.reclamos', 'Calidad · Reclamos de clientes', 'Reclamos de clientes: código, título, descripción, cliente, origen, tipo de falla, gravedad (leve, real, grave), plan, estado, plazos de contacto, plan y resolución, compensación y resolución del caso.', '/reclamos/{id}', '{codigo,titulo,descripcion,cliente_nombre}', '{}', 60),
('public.reclamo_acciones', 'Calidad · Reclamos de clientes', 'Acciones del plan de cada reclamo: descripción, responsable, plazo y fecha de ejecución.', '/reclamos/{reclamo_id}', '{descripcion}', '{}', 61),
-- Calidad · Objetivos e indicadores
('public.objetivos', 'Calidad · Objetivos e indicadores', 'Objetivos de la calidad (plan estratégico): código, nombre, año de la línea base, meta, tipo de resultado, valores mínimo y máximo, frecuencia de medición, estado, responsable y si se alcanzó.', '/indicadores/objetivos/{id}', '{codigo,nombre,descripcion}', '{}', 70),
('public.objetivo_mediciones', 'Calidad · Objetivos e indicadores', 'Resultado mensual de cada objetivo (año, mes, valor, sí/no o texto, comentario).', '/indicadores/objetivos/{objetivo_id}', '{}', '{}', 71),
('public.objetivo_planes', 'Calidad · Objetivos e indicadores', 'Plan de acción de cada objetivo: qué se va a hacer, responsable, fecha de finalización, avance, estado y eficacia.', '/indicadores/objetivos/{objetivo_id}', '{que_se_va_a_hacer}', '{}', 72),
('public.indicadores', 'Calidad · Objetivos e indicadores', 'Indicadores de gestión: código, nombre, fórmula, unidad, frecuencia, meta y responsable.', '/indicadores/{id}', '{codigo,nombre}', '{}', 73),
('public.indicador_mediciones', 'Calidad · Objetivos e indicadores', 'Mediciones de cada indicador por período (valor real y meta).', '/indicadores/{indicador_id}', '{}', '{}', 74),
('public.vista_indicadores_looker', 'Calidad · Objetivos e indicadores', 'Vista plana de mediciones de indicadores con empresa, proceso, período, valor, meta y si cumple.', null, '{}', '{}', 75),
('public.objetivo_indicadores', 'Calidad · Objetivos e indicadores', 'Qué indicadores miden cada objetivo.', null, '{}', '{}', 76),
-- Calidad · Satisfacción
('public.encuestas', 'Calidad · Satisfacción del cliente', 'Encuestas de satisfacción (NPS).', '/satisfaccion/{id}', '{nombre}', '{}', 80),
('public.encuesta_respuestas', 'Calidad · Satisfacción del cliente', 'Respuestas de encuestas: puntaje 0-10, categoría NPS (promotor, pasivo, detractor), comentario, canal y fecha.', '/satisfaccion/{encuesta_id}', '{comentario}', '{}', 81),
-- Calidad · Proveedores
('public.proveedores', 'Calidad · Asociados de negocio', 'Asociados de negocio (proveedores evaluados): código, razón social, RUC, rubro, si es crítico, estado, calificación y fechas de evaluación.', '/proveedores/{id}', '{codigo,razon_social,nombre_comercial,ruc,rubro}', '{}', 90),
('public.proveedor_evaluaciones', 'Calidad · Asociados de negocio', 'Evaluaciones de proveedores (F-SOP-08-01): calidad, logística, legal y servicio de 1 a 5, puntaje y resultado.', '/proveedores/{proveedor_id}', '{}', '{}', 91),
-- Infraestructura
('public.activos', 'Infraestructura y activos', 'Inventario de activos edilicios y tecnológicos (incluye licencias, dominios y certificados): código, nombre, categoría, clase, criticidad, estado, marca, modelo, número de serie, ubicación, a quién está asignado, mantenimiento, garantía, vencimiento y costo de licencias.', '/activos/{id}', '{codigo,nombre,categoria,marca,modelo,numero_serie,asignado_correo,area_asignada,ubicacion}', '{}', 100),
('public.mantenimientos', 'Infraestructura y activos', 'Mantenimientos de activos: tipo, descripción, fecha programada y de ejecución, estado y costo.', '/activos/{activo_id}', '{descripcion}', '{}', 101),
('public.sedes', 'Infraestructura y activos', 'Sedes de la empresa.', null, '{nombre}', '{}', 102),
-- Recursos humanos
('public.puestos', 'Personas · Puestos y competencias', 'Perfiles de puesto (R-02-01): código, nombre, área, departamento, misión, a quién reporta, responsabilidades, funciones, formación y experiencia requeridas.', '/recursos-humanos/puestos/{id}', '{codigo,nombre,area,departamento}', '{}', 110),
('public.puesto_competencias', 'Personas · Puestos y competencias', 'Competencias exigidas por cada puesto y su nivel.', '/recursos-humanos/puestos/{puesto_id}', '{}', '{}', 111),
('public.competencias', 'Personas · Puestos y competencias', 'Catálogo de competencias.', null, '{nombre}', '{}', 112),
('public.evaluaciones_competencia', 'Personas · Puestos y competencias', 'Evaluaciones de competencia de cada persona (nivel actual, requerido y brecha).', null, '{}', '{}', 113),
('public.capacitaciones', 'Personas · Formación', 'Capacitaciones: código, nombre, tipo, modalidad, instructor, fechas, horas, costo, estado y si requiere evaluar eficacia.', '/recursos-humanos/formacion/{id}', '{codigo,nombre,descripcion,instructor}', '{}', 114),
('public.capacitacion_participantes', 'Personas · Formación', 'Participantes de cada capacitación, asistencia, calificación y eficacia.', '/recursos-humanos/formacion/{capacitacion_id}', '{}', '{}', 115),
-- Intranet
('public.vista_directorio', 'Intranet · Directorio', 'Directorio de personas de Camping 44 y Vitalica: nombre, correo, teléfono, puesto, proceso, departamento, empresa y a quién reporta.', '/directorio', '{nombre_completo,correo,departamento,proceso_nombre}', '{}', 120),
('public.usuarios', 'Intranet · Usuarios', 'Personas que ya ingresaron a la Intranet: nombre, correo, rol en el sistema, puesto, superior, fecha de ingreso a la empresa y último ingreso al sistema.', '/administracion/usuarios/{id}', '{nombre_completo,correo}', '{telefono}', 121),
('public.vista_efemerides', 'Intranet · Directorio', 'Cumpleaños y aniversarios de ingreso (mes y día) de quienes ya ingresaron a la Intranet.', '/inicio', '{}', '{}', 122),
('public.personas_nomina', 'Intranet · Usuarios', 'Padrón de la nómina exportada de Odoo (las 55 personas, ingresaron o no): nombre, correo, puesto, departamento, gerente, empresa, fecha de ingreso y si fue invitada.', '/administracion/usuarios', '{nombre_completo,correo,puesto_nombre,departamento}', '{telefono}', 123),
('public.publicaciones', 'Intranet · Muro', 'Publicaciones del muro de inicio: anuncios, novedades, logros, reconocimientos, bienvenidas, eventos, cumpleaños.', '/inicio', '{titulo,cuerpo,resumen}', '{}', 124),
('public.aplicaciones', 'Intranet · Aplicaciones', 'Catálogos, tableros, herramientas y formularios de solicitud que la empresa tiene publicados, con su enlace, área y tipo.', '/aplicaciones', '{nombre,descripcion}', '{}', 125),
('public.notificaciones', 'Intranet · Mis notificaciones', 'Las notificaciones de la propia persona (avisos de tareas, vencimientos, asignaciones).', '/notificaciones', '{titulo,mensaje}', '{}', 126),
('public.empresas', 'Intranet · Empresas', 'Empresas del grupo (Camping 44 S.A. y Vitalica E.A.S.).', null, '{}', '{}', 127),
('public.clientes', 'Intranet · Clientes', 'Cartera de clientes exportada de Odoo (código, razón social, RUC, ciudad), usada en reclamos.', null, '{razon_social,ruc}', '{}', 128),
('public.ventas_mensuales', 'Comercial · Mis ventas', 'Venta, devoluciones y meta por vendedor, canal, año y mes (2026), según el informe comercial.', '/mis-ventas', '{vendedor,canal}', '{}', 129),
('public.adjuntos', 'Intranet · Archivos adjuntos', 'Archivos adjuntos a registros (nombre, tipo, a qué registro pertenecen, quién los subió).', null, '{nombre_archivo,descripcion}', '{}', 130),
('public.permisos', 'Intranet · Configuración', 'Matriz de permisos rol × módulo (ver y editar).', '/administracion/permisos', '{}', '{}', 131),
('public.ingresos', 'Intranet · Configuración', 'Historial de ingresos al sistema por persona (desde el 9/10/2026).', '/administracion/accesos', '{}', '{}', 132),
('public.bitacora', 'Intranet · Configuración', 'Bitácora de auditoría: qué registro cambió, qué campos, valores anteriores y nuevos, quién y cuándo.', '/bitacora', '{}', '{}', 133),
-- Firmas
('public.registros_firma', 'Informática · Registros para firmar', 'Registros de control de TI que se firman electrónicamente (relevamientos, actas, validaciones): número, tipo, título, estado y fechas.', '/informatica/firmas/{id}', '{titulo,descripcion}', '{}', 140),
('public.registro_firmantes', 'Informática · Registros para firmar', 'Quién tiene que firmar cada registro y cuándo firmó.', '/informatica/firmas/{registro_id}', '{nombre,correo}', '{}', 141),
-- Informática
('public.tickets_ti', 'Informática · Tickets de TI', 'Tickets de la ticketera de TI (TI-NNNN): solicitante, área, tipo, categoría, prioridad, impacto, descripción, estado (Nuevo, En análisis, En espera del usuario, Resuelto, Cerrado, Rechazado), responsable, fechas, avance, observaciones y resolución.', '/informatica/tickets/{numero}', '{numero,asunto,descripcion,solicitante_correo,area,observaciones}', '{}', 150),
('public.ticket_ti_comentarios', 'Informática · Tickets de TI', 'Comentarios de cada ticket de TI, con fecha y autor.', '/informatica/tickets/{numero_ticket}', '{mensaje}', '{}', 151),
('public.avances_ti', 'Informática · Avances y cambios', 'Avances y cambios que hizo TI en los sistemas: fecha, título, tipo, sistema, ticket, descripción, impacto, entorno, quién lo aprobó, cómo revertirlo y cómo se verificó.', '/informatica/avances/{id}', '{titulo,descripcion,ticket,sistema}', '{}', 152),
('public.controles_ti', 'Informática · Controles periódicos', 'Controles periódicos de TI (MP-SOP-03 y MP-SOP-07): código, nombre, frecuencia en meses, primer período y responsable.', '/informatica/controles/{id}', '{codigo,nombre}', '{}', 153),
('public.control_ti_ejecuciones', 'Informática · Controles periódicos', 'Ejecución de cada control de TI por período: fecha, resultado y observaciones.', '/informatica/controles/{control_id}', '{}', '{}', 154),
('public.gastos_ti', 'Informática · Gastos de TI', 'Pagos y facturas del área de TI: fecha, proveedor, concepto, categoría, monto, moneda (guaraníes y dólares no se suman), empresa imputada y medio de pago.', '/informatica/gastos/{id}', '{proveedor,concepto}', '{}', 155),
('public.vista_automatismos_ti', 'Informática · Automatismos', 'Automatismos de TI (Apps Script y otros) con su frecuencia, último aviso, último resultado y errores de los últimos 7 días.', '/informatica/automatismos/{id}', '{nombre,clave,descripcion}', '{}', 156),
('public.accesos_por_puesto', 'Informática · Matriz de accesos', 'Qué accesos corresponden a cada puesto en Google Workspace, la Intranet y cada módulo de Odoo, y si la fila está validada.', '/informatica/accesos/{puesto_id}', '{}', '{}', 157),
('public.movimientos_accesos_ti', 'Informática · Altas y bajas', 'Altas y bajas de personas con lo que TI tiene que hacer en cada sistema: tipo, persona, puesto, empresa, fecha efectiva y ticket.', '/informatica/altas-bajas/{id}', '{persona_nombre,persona_correo}', '{}', 158),
('public.movimiento_accesos_pasos', 'Informática · Altas y bajas', 'Pasos de cada alta o baja por sistema y su estado.', '/informatica/altas-bajas/{movimiento_id}', '{}', '{}', 159),
('public.retiros_equipos', 'Informática · Notas de retiro de equipos', 'Notas de retiro de equipos F-SOP-07-03 generadas por autogestión: número, persona, cargo, área, equipo, motivo, fechas de salida y retorno y estado.', null, '{nombre_completo,equipo,codigo}', '{}', 160),
-- Tesorería
('tesoreria.solicitudes_pago', 'Tesorería · Solicitudes de pago', 'Solicitudes de pago a proveedores: número, empresa, área, solicitante, proveedor, factura, concepto, importe, moneda, vencimiento, forma de pago, aprobador, urgencia, estado y fecha de pago.', null, '{numero,proveedor,concepto,solicitante,numero_factura}', '{}', 200),
('tesoreria.comprobantes', 'Tesorería · Comprobantes', 'Comprobantes (facturas de proveedores) recibidos: empresa, proveedor, RUC, timbrado, número, fecha, condición, moneda, montos gravados e IVA, total, estado, concepto, cuenta contable y estado en Odoo.', null, '{proveedor,numero,ruc,concepto}', '{}', 201),
('tesoreria.odoo_facturas', 'Tesorería · Facturas de proveedores en Odoo', 'Facturas de proveedores copiadas de Odoo: empresa, número, proveedor, RUC, fecha, vencimiento, moneda, total, saldo y estado de pago.', null, '{numero,proveedor,ruc}', '{}', 202),
('tesoreria.anticipos', 'Tesorería · Anticipos y viáticos', 'Anticipos y viáticos: número, fondo, empresa, área, funcionario, motivo, destino, monto estimado y entregado, fechas, límite de rendición y estado.', null, '{numero,funcionario,motivo,destino}', '{}', 203),
('tesoreria.rendicion_lineas', 'Tesorería · Anticipos y viáticos', 'Líneas de rendición de anticipos: comprobante, proveedor, concepto e importe.', null, '{}', '{}', 204),
('tesoreria.rendicion_revisiones', 'Tesorería · Anticipos y viáticos', 'Revisiones de rendiciones y su resultado.', null, '{}', '{}', 205),
('tesoreria.viaticos_fijos', 'Tesorería · Anticipos y viáticos', 'Viáticos fijos asignados a funcionarios.', null, '{funcionario}', '{}', 206),
('tesoreria.fondos', 'Tesorería · Fondos', 'Fondos fijos y cajas: empresa, área, monto asignado, tope, custodio y titular.', null, '{fondo,custodio}', '{}', 207),
('tesoreria.fondo_movimientos', 'Tesorería · Fondos', 'Movimientos de cada fondo.', null, '{}', '{}', 208),
('tesoreria.arqueos', 'Tesorería · Fondos', 'Arqueos de fondos: saldo de registro, efectivo contado, diferencia y estado.', null, '{}', '{}', 209),
('tesoreria.presupuestos', 'Tesorería · Presupuesto', 'Presupuesto por empresa, área, concepto, año y mes.', null, '{}', '{}', 210),
('tesoreria.proveedores_recurrentes', 'Tesorería · Proveedores recurrentes', 'Pagos recurrentes a proveedores con día de vencimiento e importe de referencia.', null, '{proveedor,concepto}', '{}', 211),
('tesoreria.config_proveedores', 'Tesorería · Configuración', 'Proveedores habilitados en Tesorería con su RUC y conceptos.', null, '{proveedor,ruc}', '{}', 212),
('tesoreria.config_conceptos', 'Tesorería · Configuración', 'Conceptos de gasto con su producto y cuenta contable en Odoo.', null, '{concepto,codigo}', '{}', 213),
('tesoreria.config_empresas', 'Tesorería · Configuración', 'Empresas y cuentas de Tesorería con su saldo disponible.', null, '{}', '{}', 214),
('tesoreria.config_areas', 'Tesorería · Configuración', 'Áreas por empresa con su gerente y responsable operativo.', null, '{}', '{}', 215),
('tesoreria.config_usuarios', 'Tesorería · Configuración', 'Usuarios de la app de Tesorería con su rol, área y empresas.', null, '{nombre,correo}', '{}', 216),
('tesoreria.solicitudes_observaciones', 'Tesorería · Solicitudes de pago', 'Observaciones hechas a solicitudes de pago.', null, '{}', '{}', 217),
('tesoreria.odoo_cuentas', 'Tesorería · Configuración', 'Plan de cuentas de Odoo por empresa.', null, '{}', '{}', 218),
('tesoreria.log_cambios', 'Tesorería · Historial', 'Historial de cambios en la app de Tesorería.', null, '{}', '{}', 219),
('tesoreria.auditoria', 'Tesorería · Historial', 'Registro de auditoría de altas, cambios y bajas en Tesorería.', null, '{}', '{}', 220),
-- Comex
('comex.operaciones', 'Comex · Operaciones de importación', 'Operaciones de comercio exterior: tipo, empresa, proveedor, referencia, origen, moneda, monto total, etapa, agente, puerto, fechas de inicio, próxima etapa, llegada prevista y finiquito, notas y pendiente.', null, '{referencia,proveedor,agente,notas}', '{}', 300),
('comex.egresos', 'Comex · Operaciones de importación', 'Egresos (pagos) de cada operación de importación: concepto, moneda, monto, fecha prevista y de pago.', null, '{concepto,descripcion}', '{}', 301),
('comex.pedidos', 'Comex · Pedidos', 'Pedidos de importación hechos a Comex: título, detalle, proveedor, cantidad, fecha necesaria, prioridad, estado y respuesta.', null, '{titulo,detalle,proveedor}', '{}', 302),
('comex.operacion_etapas', 'Comex · Operaciones de importación', 'Etapas por las que pasó cada operación y desde cuándo.', null, '{}', '{}', 303),
('comex.etapas', 'Comex · Operaciones de importación', 'Nombre de cada etapa por tipo de operación.', null, '{}', '{}', 304),
('comex.odoo_movimientos', 'Comex · Facturas de Odoo', 'Facturas de gastos de importación traídas de Odoo para revisar: factura, contacto, fecha, moneda, monto, saldo, estado, despacho y operación asignada.', null, '{factura,contacto,despacho}', '{lineas}', 305),
('comex.historial', 'Comex · Historial', 'Historial de cambios en Comex.', null, '{}', '{}', 306),
('comex.corrida_meses', 'Comex · Proyección', 'Proyección de pagos de importación por mes y concepto.', null, '{}', '{}', 307),
('comex.parametros', 'Comex · Configuración', 'Tipos de cambio vigentes en Comex.', null, '{}', '{}', 308)
on conflict (tabla) do update set
  modulo = excluded.modulo,
  descripcion = excluded.descripcion,
  enlace = excluded.enlace,
  columnas_busqueda = excluded.columnas_busqueda,
  columnas_ocultas = excluded.columnas_ocultas,
  orden = excluded.orden;
