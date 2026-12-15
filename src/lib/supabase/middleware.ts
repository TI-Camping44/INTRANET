import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Los dominios autorizados para ingresar.
 *
 * Se repiten aca en vez de importarse de `lib/constantes`: el middleware
 * corre en el entorno de borde y arrastrar ese archivo entero trae el
 * resto de las constantes del sistema. Si cambia la lista, cambia en los
 * dos lados y en el disparador de la base.
 */
export const DOMINIOS_AUTORIZADOS = ["camping44.com.py", "vitalica.com.py"];

/** El principal, el que se muestra en las pantallas. */
export const DOMINIO_AUTORIZADO = DOMINIOS_AUTORIZADOS[0];

/**
 * Rutas accesibles sin sesion iniciada.
 *
 * `/ayuda` ESTA ACA A PROPOSITO: es el paso a paso para entrar, y lo lee
 * justamente quien todavia no tiene sesion. Mientras no estaba, los
 * enlaces del correo de invitacion mandaban a `/ingresar` a las 53
 * personas a las que iban dirigidos, que es lo contrario de lo que el
 * tutorial tiene que hacer.
 *
 * Cubre tambien los archivos que cuelgan de `public/ayuda/` —el video y
 * el PDF—, porque la comparacion es por prefijo. POR ESO MISMO, NADA
 * PRIVADO PUEDE VIVIR BAJO `/ayuda`: todo lo que se ponga ahi queda
 * abierto a Internet.
 */
const RUTAS_PUBLICAS = ["/ingresar", "/auth", "/sin-acceso", "/api/cron", "/ayuda"];

function esRutaPublica(ruta: string) {
  return RUTAS_PUBLICAS.some((publica) => ruta === publica || ruta.startsWith(`${publica}/`));
}

/**
 * Renueva la sesion en cada peticion y corta el paso a quien no tenga
 * sesion valida o no pertenezca al dominio autorizado. La validacion de
 * dominio se repite aqui, en el servidor, ademas de en la base de datos:
 * la interfaz por si sola no es un control de acceso.
 */
/** Encabezado interno con la ruta que pidió la persona. */
export const ENCABEZADO_RUTA = "x-ruta-solicitada";

export async function actualizarSesion(peticion: NextRequest) {
  // El retorno del ingreso con Google se valida en su propia ruta, y el
  // middleware no debe tocar las cookies de esa peticion: entre ellas
  // viaja el verificador PKCE que la ruta necesita para canjear el
  // codigo por la sesion. Si el middleware lo borra al comprobar que
  // todavia no hay sesion, el canje falla y el ingreso queda trabado.
  if (peticion.nextUrl.pathname.startsWith("/auth/")) {
    return NextResponse.next({ request: peticion });
  }

  // La ruta pedida viaja como encabezado para que el servidor sepa a
  // dónde volver después de completar el perfil: el layout no la conoce,
  // y sin esto quien llega desde el enlace de un correo —«Mis firmas»—
  // terminaba en Inicio sin saber a dónde tenía que ir.
  peticion.headers.set(ENCABEZADO_RUTA, peticion.nextUrl.pathname + peticion.nextUrl.search);

  let respuesta = NextResponse.next({ request: peticion });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return peticion.cookies.getAll();
        },
        setAll(cookiesNuevas: { name: string; value: string; options: CookieOptions }[]) {
          cookiesNuevas.forEach(({ name, value }) => peticion.cookies.set(name, value));
          respuesta = NextResponse.next({ request: peticion });
          cookiesNuevas.forEach(({ name, value, options }) =>
            respuesta.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user: usuario },
  } = await supabase.auth.getUser();

  const ruta = peticion.nextUrl.pathname;

  if (!usuario) {
    if (esRutaPublica(ruta)) return respuesta;
    const destino = peticion.nextUrl.clone();
    destino.pathname = "/ingresar";
    destino.searchParams.set("continuar", ruta);
    return NextResponse.redirect(destino);
  }

  const dominio = usuario.email?.split("@")[1]?.toLowerCase();
  if (!dominio || !DOMINIOS_AUTORIZADOS.includes(dominio)) {
    await supabase.auth.signOut();
    const destino = peticion.nextUrl.clone();
    destino.pathname = "/sin-acceso";
    destino.searchParams.set("motivo", "dominio");
    return NextResponse.redirect(destino);
  }

  // Con sesion valida, la pantalla de ingreso pierde sentido.
  if (ruta === "/ingresar") {
    const destino = peticion.nextUrl.clone();
    destino.pathname = "/inicio";
    destino.search = "";
    return NextResponse.redirect(destino);
  }

  return respuesta;
}
