import { moduloDeRuta, type PermisosDelRol } from "@/lib/permisos";
import type { RolUsuario } from "@/lib/tipos";

/**
 * Estructura del menu. Cada entrada declara que roles la ven; la
 * restriccion real la aplican las politicas RLS de la base de datos,
 * esto solo evita mostrar lo que la persona no puede usar.
 *
 * La misma estructura alimenta las dos formas del menu: la barra
 * horizontal de pantalla grande y el cajon lateral del celular. Son dos
 * dibujos de un solo arbol, no dos menus que hay que mantener iguales.
 *
 * El segundo nivel —`subentradas`— son atajos a vistas que YA existen:
 * una pestana, un filtro, un alta. No se inventa ninguna. Un submenu que
 * lleva a una pantalla que no esta es peor que no tener submenu.
 */

export type FaseModulo = "operativo" | "en_construccion";

export interface SubentradaNavegacion {
  titulo: string;
  ruta: string;
  /** Solo para quien puede escribir: un alta no le sirve a Direccion. */
  soloGestion?: boolean;
  /**
   * Restringe el atajo a roles concretos.
   *
   * Es mas estrecho que `soloGestion`, que solo saca a Direccion. El alta
   * de documentos, por ejemplo, la hace unicamente el Administrador SGC:
   * ofrecersela a un colaborador es prometer un boton que la pantalla
   * despues le niega. El control real sigue estando en RLS.
   */
  roles?: RolUsuario[];
}

export interface EntradaNavegacion {
  titulo: string;
  ruta: string;
  icono: string;
  roles?: RolUsuario[];
  fase: FaseModulo;
  /** Texto mostrado en los modulos que aun no tienen interfaz completa. */
  notaFase?: string;
  /** Se muestra solo a quien esta vinculado al informe comercial. */
  soloComerciales?: boolean;
  /**
   * El modulo no tiene pantalla propia: su ruta redirige a uno de sus
   * submodulos. Sin esto, el menu agrega un «Ir a X» que lleva al mismo
   * lugar que la primera subentrada, y quedan dos lineas para el mismo
   * destino.
   */
  sinPantallaPropia?: boolean;
  subentradas?: SubentradaNavegacion[];
}

export interface GrupoNavegacion {
  titulo: string;
  entradas: EntradaNavegacion[];
}

export const NAVEGACION: GrupoNavegacion[] = [
  {
    titulo: "Intranet",
    entradas: [
      { titulo: "Inicio", ruta: "/inicio", icono: "Home", fase: "operativo" },
      // Se pregunta con palabras y la IA busca en toda la Intranet. Sin
      // módulo en la matriz a propósito, como «Mis firmas»: lo abre
      // cualquiera, y lo que la IA lee lo acota RLS con la sesión de cada
      // persona. También tiene un botón propio en la cabecera.
      { titulo: "Oscarin · Consulta con IA", ruta: "/consulta-ia", icono: "Sparkles", fase: "operativo" },
      { titulo: "Directorio", ruta: "/directorio", icono: "Contact", fase: "operativo" },
      // Lo que a la persona le piden firmar. Sin módulo en la matriz a
      // propósito: lo abre cualquiera, y RLS le muestra solo lo suyo.
      { titulo: "Mis firmas", ruta: "/mis-firmas", icono: "PenLine", fase: "operativo" },
      {
        titulo: "Aplicaciones",
        ruta: "/aplicaciones",
        icono: "LayoutGrid",
        fase: "operativo",
        // «Administrar» sale de `soloGestion`, que mira «editar» del
        // modulo: asi el atajo lo ve quien de verdad puede usarlo, sea
        // hoy el Administrador SGC o manana otro rol al que Calidad le
        // habilite la casilla.
        subentradas: [
          { titulo: "Todas", ruta: "/aplicaciones" },
          { titulo: "Administrar", ruta: "/aplicaciones/administrar", soloGestion: true },
        ],
      },
      // La busqueda NO va en la barra: ya esta el campo de arriba, que
      // lleva a la misma pantalla. Dos accesos al mismo lugar, uno al
      // lado del otro, se leen como dos cosas distintas.
      // `/buscar` sigue existiendo: es adonde escribe el campo.
      {
        // Solo la ve quien esta vinculado al informe comercial. No es un
        // control de acceso —la pantalla vuelve a comprobarlo, y el dato
        // se filtra en el servidor— es para no ofrecerle a cuarenta
        // personas una pantalla que les va a decir «usted no es
        // comercial».
        titulo: "Mis ventas",
        ruta: "/mis-ventas",
        icono: "TrendingUp",
        fase: "operativo",
        soloComerciales: true,
      },
    ],
  },
  {
    titulo: "Calidad · SGC",
    // EL ORDEN LO FIJO CALIDAD y no es alfabetico ni historico: baja por
    // el ciclo del sistema de gestion. Primero donde se mira el estado
    // (Panel), despues lo que lo sostiene (informacion documentada,
    // riesgos, objetivos), despues como se controla (auditoria, cambios)
    // y por ultimo lo que sale mal y como se trata (no conformidades,
    // acciones, reclamos). Al final los modulos de soporte.
    //
    // Satisfaccion del cliente salio de aca: es el NPS, lo lleva
    // Marketing, y ya esta publicado en Aplicaciones como «Panel de NPS».
    // La pantalla /satisfaccion sigue existiendo y se llega por ahi.
    entradas: [
      { titulo: "Panel de calidad", ruta: "/panel", icono: "LayoutDashboard", fase: "operativo" },
      {
        titulo: "Información documentada",
        ruta: "/documentos",
        icono: "FileText",
        fase: "operativo",
        // Las dos empresas del grupo. Los ids son fijos: estan en el
        // seed y no cambian. Un `select` no serviria, porque el menu se
        // arma en un archivo de configuracion sin acceso a la base.
        subentradas: [
          { titulo: "Todos", ruta: "/documentos" },
          {
            titulo: "Camping 44 S.A.",
            ruta: "/documentos?empresa=11111111-1111-4111-8111-111111111111",
          },
          {
            titulo: "Vitalica E.A.S.",
            ruta: "/documentos?empresa=22222222-2222-4222-8222-222222222222",
          },
          {
            titulo: "+ Nuevo Documento",
            ruta: "/documentos/nuevo",
            roles: ["administrador_sgc"],
          },
        ],
      },
      {
        titulo: "Riesgos y Oportunidades",
        ruta: "/riesgos",
        icono: "ShieldAlert",
        fase: "operativo",
        subentradas: [
          { titulo: "Riesgos", ruta: "/riesgos" },
          { titulo: "Oportunidades", ruta: "/oportunidades" },
          { titulo: "Matriz 5×5", ruta: "/riesgos/matriz" },
          { titulo: "+ Nuevo riesgo", ruta: "/riesgos/nuevo", soloGestion: true },
          { titulo: "+ Nueva oportunidad", ruta: "/oportunidades/nueva", soloGestion: true },
        ],
      },
      {
        titulo: "Objetivos e Indicadores",
        ruta: "/indicadores",
        icono: "TrendingUp",
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/indicadores" },
          // La hoja 6.2.2 es otro formulario de Calidad —el F-EST-01-06—
          // y tiene una fila por accion, no por indicador: va en su
          // propia pantalla.
          { titulo: "Plan de Objetivos", ruta: "/indicadores/plan" },
          { titulo: "+ Nuevo Objetivo", ruta: "/indicadores/objetivos/nuevo", soloGestion: true },
          // «Nuevo indicador» salio del menu el 8 de octubre: el
          // indicador se carga dentro de la ficha del objetivo que mide.
          // Darlo de alta suelto era lo que dejaba indicadores colgados
          // de ningun objetivo.
        ],
      },
      {
        titulo: "Auditoría",
        ruta: "/auditorias",
        icono: "ClipboardCheck",
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/auditorias" },
          { titulo: "+ Nueva auditoría", ruta: "/auditorias/nueva", soloGestion: true },
        ],
      },
      {
        titulo: "Planificación y Gestión de Cambios",
        ruta: "/cambios",
        icono: "GitBranch",
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/cambios" },
          { titulo: "+ Nuevo Cambio", ruta: "/cambios/nuevo", soloGestion: true },
        ],
      },
      {
        titulo: "No Conformidades",
        ruta: "/no-conformidades",
        icono: "TriangleAlert",
        fase: "operativo",
        // ACCIONES CORRECTIVAS DEJO DE SER UNA ENTRADA PROPIA el 15 de
        // diciembre, a pedido de Calidad: la accion correctiva se carga y
        // se lee dentro de cada no conformidad. Lo unico que no cabia
        // adentro de una ficha es la pregunta «que esta pendiente y quien
        // lo debe», que no se contesta abriendo veintisiete: eso queda
        // como «Acciones pendientes», segunda vista de este mismo modulo.
        //
        // El alta no figura: una accion correctiva nace de una
        // desviacion, no suelta, asi que se carga desde su ficha.
        subentradas: [
          { titulo: "Todos", ruta: "/no-conformidades" },
          { titulo: "Acciones pendientes", ruta: "/no-conformidades/acciones" },
          {
            titulo: "+ Nueva No Conformidad",
            ruta: "/no-conformidades/nueva",
            soloGestion: true,
          },
        ],
      },
      {
        titulo: "Reclamos de Clientes",
        ruta: "/reclamos",
        icono: "MessageSquareWarning",
        fase: "operativo",
        // ABIERTOS, FUERA DE PLAZO Y CERRADOS SALIERON DEL MENU el 12
        // de octubre: son filtros de la misma lista, no secciones
        // distintas, y el menu se leia como si fueran cuatro pantallas.
        // Los tres siguen adentro, como botones de la pantalla.
        subentradas: [
          { titulo: "Todos", ruta: "/reclamos" },
          { titulo: "+ Nuevo Reclamo", ruta: "/reclamos/nuevo", soloGestion: true },
        ],
      },
      {
        titulo: "Infraestructura y Tecnología",
        ruta: "/activos",
        icono: "Wrench",
        fase: "operativo",
        // Edilicios y tecnologicos se llevan por separado desde el 6
        // de octubre. Son dos cortes del mismo inventario, no dos
        // tablas: comparten el calendario de mantenimientos y el
        // historial.
        subentradas: [
          { titulo: "Todos", ruta: "/activos" },
          { titulo: "Activos Edilicios", ruta: "/activos?clase=edilicio" },
          { titulo: "Activos Tecnológicos", ruta: "/activos?clase=tecnologico" },
          {
            titulo: "+ Nuevo Activo Edilicio",
            ruta: "/activos/nuevo?clase=edilicio",
            soloGestion: true,
          },
          {
            titulo: "+ Nuevo Activo Tecnológico",
            ruta: "/activos/nuevo?clase=tecnologico",
            soloGestion: true,
          },
        ],
      },
      {
        titulo: "Personas",
        ruta: "/recursos-humanos",
        icono: "Users",
        fase: "operativo",
        // Dos submodulos, como lo pidio Direccion el 5 de octubre. El
        // perfil de puesto es documental —el puesto y su PDF firmado— y
        // la formacion es un plan anual con su calendario: no comparten
        // ni una pantalla ni un criterio.
        // `/recursos-humanos` solo redirige a los puestos, asi que un
        // «Ir a Personas» seria la misma linea dos veces.
        sinPantallaPropia: true,
        subentradas: [
          { titulo: "Perfil de Resultados de Puesto", ruta: "/recursos-humanos/puestos" },
          { titulo: "Formación y Competencia", ruta: "/recursos-humanos/formacion" },
          // El alta de las dos vive en un dialogo de su listado, no en
          // una pantalla propia: `?nuevo=1` lo abre al llegar.
          {
            titulo: "+ Nuevo Puesto",
            ruta: "/recursos-humanos/puestos?nuevo=1",
            soloGestion: true,
          },
          {
            titulo: "+ Nueva Formación",
            ruta: "/recursos-humanos/formacion?nuevo=1",
            soloGestion: true,
          },
        ],
      },
      {
        titulo: "Asociados de Negocio",
        ruta: "/proveedores",
        icono: "Truck",
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/proveedores" },
          { titulo: "+ Nuevo Asociado de Negocio", ruta: "/proveedores/nuevo", soloGestion: true },
        ],
      },
    ],
  },
  {
    // EL AREA DE TI TIENE SU PROPIA SECCION desde el 17 de noviembre.
    // Va aparte de Calidad · SGC porque no es un modulo del sistema de
    // gestion sino el trabajo de un area: lo primero que entro son los
    // controles periodicos que piden el MP-SOP-03 y el MP-SOP-07, que la
    // auditoria interna (NC-2026-014 y NC-2026-022) pidio ver
    // programados aca. Lo que venga despues del area —licencias,
    // tickets— se cuelga de este mismo grupo.
    titulo: "Informática",
    entradas: [
      {
        // EL REGISTRO DE LO QUE TI DEJA HECHO, desde el 24 de noviembre.
        // Lo que se pide y se sigue vive en la ticketera; acá queda qué
        // cambió en cada sistema, para que Dirección y la auditoría lo
        // vean sin preguntar. Va primero porque es lo que más se mira.
        titulo: "Avances y cambios",
        ruta: "/informatica/avances",
        icono: "ClipboardList",
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/informatica/avances" },
          { titulo: "+ Registrar avance", ruta: "/informatica/avances/nuevo", soloGestion: true },
        ],
      },
      {
        // Copia de la ticketera de TI —la planilla «TICKETS - BASE»—, que
        // manda un Apps Script de la planilla cada hora. Los pedidos se
        // siguen haciendo por el formulario de siempre: acá se ve qué se
        // hizo en cada uno y qué avances quedaron registrados con su
        // número. Va al lado de «Avances y cambios» porque son las dos
        // caras del mismo trabajo: lo pedido y lo hecho.
        titulo: "Seguimiento de tickets",
        ruta: "/informatica/tickets",
        icono: "ListChecks",
        fase: "operativo",
      },
      {
        // Los controles e informes que antes se imprimían para firmar
        // —relevamientos, actas, validaciones de la matriz—. Pedido de
        // Calidad del 15 de diciembre: sin papel. Lo firmado se adjunta
        // como evidencia a la acción de la no conformidad.
        titulo: "Registros para firmar",
        ruta: "/informatica/firmas",
        icono: "FileSignature",
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/informatica/firmas" },
          { titulo: "+ Nuevo registro", ruta: "/informatica/firmas/nuevo", soloGestion: true },
        ],
      },
      {
        titulo: "Controles periódicos",
        ruta: "/informatica/controles",
        icono: "CalendarCheck",
        fase: "operativo",
        subentradas: [
          { titulo: "Cronograma", ruta: "/informatica/controles" },
          { titulo: "+ Nuevo control", ruta: "/informatica/controles/nuevo", soloGestion: true },
        ],
      },
      {
        // La matriz de accesos por puesto, que pidió la NC-2026-019: qué
        // recibe cada puesto en cada sistema, contra lo que se demuestra
        // el mínimo privilegio.
        titulo: "Accesos por puesto",
        ruta: "/informatica/accesos",
        icono: "KeyRound",
        fase: "operativo",
      },
      {
        // Cada persona que entra o sale, con lo que TI hizo en cada
        // sistema. La matriz de arriba dice qué corresponde; esto deja
        // constancia de qué se hizo. Entró el 24 de noviembre.
        titulo: "Altas y bajas",
        ruta: "/informatica/altas-bajas",
        icono: "UserPlus",
        fase: "operativo",
        subentradas: [
          { titulo: "Todas", ruta: "/informatica/altas-bajas" },
          { titulo: "+ Registrar alta o baja", ruta: "/informatica/altas-bajas/nuevo", soloGestion: true },
        ],
      },
      {
        // Los scripts que corren solos y su último aviso. Un Apps Script
        // que pierde su activador no avisa a nadie: esto lo hace visible.
        titulo: "Automatismos",
        ruta: "/informatica/automatismos",
        icono: "Activity",
        fase: "operativo",
      },
      {
        // Los intangibles de Activos vistos desde TI: cantidades, costo
        // mensual y vencimientos. No tienen tabla propia.
        titulo: "Licencias y vencimientos",
        ruta: "/informatica/licencias",
        icono: "BadgeCheck",
        fase: "operativo",
      },
      {
        // Facturas y pagos del área. Lo ven quien edita Informática y
        // Dirección: es un dato económico.
        titulo: "Gastos de TI",
        ruta: "/informatica/gastos",
        icono: "Wallet",
        // La tabla la leen quien edita Informática y Dirección. El Auditor
        // ve el módulo pero no los gastos: sin esto el menú le ofrecería
        // una pantalla que lo manda a «Sin acceso».
        roles: ["administrador_sgc", "direccion"],
        fase: "operativo",
        subentradas: [
          { titulo: "Todos", ruta: "/informatica/gastos" },
          { titulo: "+ Registrar gasto", ruta: "/informatica/gastos/nuevo", soloGestion: true },
        ],
      },
    ],
  },
  {
    // Se llamaba «Administración» y pasó a «Configuraciones» el 9 de
    // octubre. Administración es además un área de la empresa, así que
    // el menú se leía como «las pantallas del área de Administración»,
    // que no es lo que hay adentro: lo que hay es la configuración del
    // sistema.
    titulo: "Configuraciones",
    entradas: [
      {
        // SE UNIFICO CON EL PADRON el 12 de octubre. Eran dos entradas
        // con la misma gente —«Padron de la nomina» las 55 que pueden
        // entrar, «Usuarios y roles» las que entraron— y para configurar
        // a alguien habia que saber de antemano en cual de las dos caia,
        // que es justo lo que no se sabe. La ruta del padron redirige.
        titulo: "Usuarios",
        ruta: "/administracion/usuarios",
        icono: "UserCog",
        roles: ["administrador_sgc"],
        fase: "operativo",
      },
      {
        titulo: "Permisos por rol",
        ruta: "/administracion/permisos",
        icono: "ShieldCheck",
        roles: ["administrador_sgc"],
        fase: "operativo",
      },
      {
        titulo: "Ingresos al sistema",
        ruta: "/administracion/accesos",
        icono: "LogIn",
        roles: ["administrador_sgc", "auditor", "direccion"],
        fase: "operativo",
      },
      {
        titulo: "Bitácora",
        ruta: "/bitacora",
        icono: "History",
        roles: ["administrador_sgc", "auditor", "direccion"],
        fase: "operativo",
      },
    ],
  },
];

/**
 * Filtra el menu segun los permisos de la persona conectada.
 *
 * SALE DE LA MISMA TABLA QUE LAS POLITICAS RLS. Antes el menu tenia su
 * propia lista de roles escrita aca, asi que lo que se veia y lo que se
 * podia leer eran dos verdades que podian separarse —y se habian
 * separado: de 61 entradas solo 5 declaraban rol, y las politicas
 * dejaban leer casi todo a cualquiera—. Ahora las dos leen `permisos`.
 *
 * Tambien saca los atajos de alta de los modulos que la persona puede
 * ver pero no editar: ofrecerle "Nuevo documento" a Direccion es
 * prometer un boton que la pantalla despues le va a negar.
 *
 * Esto decide que se dibuja. El control sigue estando en RLS: una ruta
 * que no aparezca en el menu se puede escribir a mano igual, y lo que
 * la corta es la base.
 */
export function navegacionParaPermisos(
  rol: RolUsuario,
  permisos: PermisosDelRol,
  opciones: { esComercial?: boolean } = {},
): GrupoNavegacion[] {
  function puedeVer(entrada: EntradaNavegacion): boolean {
    const modulo = moduloDeRuta(entrada.ruta);
    // Una ruta sin modulo declarado no se acota: una pantalla nueva no
    // tiene que desaparecer sin que nadie entienda por que.
    return modulo ? permisos[modulo].ver : true;
  }

  function puedeEditar(entrada: EntradaNavegacion): boolean {
    const modulo = moduloDeRuta(entrada.ruta);
    return modulo ? permisos[modulo].editar : true;
  }

  return NAVEGACION.map((grupo) => ({
    ...grupo,
    entradas: grupo.entradas
      .filter((entrada) => !entrada.soloComerciales || opciones.esComercial === true)
      .filter((entrada) => !entrada.roles || entrada.roles.includes(rol))
      .filter(puedeVer)
      .map((entrada) => ({
        ...entrada,
        subentradas: entrada.subentradas?.filter(
          (sub) =>
            (!sub.soloGestion || puedeEditar(entrada)) &&
            (!sub.roles || sub.roles.includes(rol)),
        ),
      })),
  })).filter((grupo) => grupo.entradas.length > 0);
}

/** Busca la nota de fase de un modulo por su ruta. */
export function entradaPorRuta(ruta: string): EntradaNavegacion | undefined {
  return NAVEGACION.flatMap((grupo) => grupo.entradas).find((entrada) => entrada.ruta === ruta);
}
