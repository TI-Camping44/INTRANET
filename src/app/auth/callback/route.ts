import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { dominioAutorizado } from "@/lib/constantes";

/**
 * Retorno del ingreso con Google.
 *
 * Aqui se valida el dominio del lado del servidor: aunque alguien logre
 * autenticarse con una cuenta ajena a camping44.com.py, la sesion se
 * cierra antes de entregar cookie alguna. Es la segunda de las tres
 * barreras (parametro hd en Google, esta validacion, y el disparador de
 * la base de datos).
 */
export async function GET(peticion: NextRequest) {
  const { searchParams, origin } = peticion.nextUrl;
  const codigo = searchParams.get("code");
  const continuar = searchParams.get("continuar") ?? "/inicio";

  if (!codigo) {
    return NextResponse.redirect(`${origin}/ingresar?error=sin_codigo`);
  }

  let respuesta = NextResponse.redirect(`${origin}${continuar}`);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return peticion.cookies.getAll();
        },
        setAll(cookiesNuevas: { name: string; value: string; options: CookieOptions }[]) {
          cookiesNuevas.forEach(({ name, value, options }) =>
            respuesta.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(codigo);

  if (error || !data.user) {
    // El motivo se propaga a la pantalla de ingreso. Un "no se pudo,
    // vuelva a intentarlo" sin mas obliga a adivinar, y quien atiende el
    // problema no siempre tiene acceso a los registros del servidor.
    const destino = new URL("/ingresar", origin);
    destino.searchParams.set("error", "intercambio");
    if (error?.message) destino.searchParams.set("detalle", error.message);
    return NextResponse.redirect(destino);
  }

  if (!dominioAutorizado(data.user.email)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/sin-acceso?motivo=dominio`);
  }

  // EL INGRESO NO SE REGISTRA DESDE ACA. Lo escribe `registrar_ingreso()`,
  // el disparador sobre `auth.sessions`, que deja la fila en `ingresos` y
  // actualiza `usuarios.ultimo_ingreso`.
  //
  // Hasta el 15 de diciembre esta ruta actualizaba `ultimo_ingreso` con un
  // `await` cuyo resultado se descartaba. Era la UNICA escritura de esa
  // columna y, cuando no llegaba, nadie se enteraba: PostgREST devuelve
  // cero filas sin error. Cuatro personas que habian ingresado figuraban
  // como que nunca lo hicieron. Lo que tiene valor de auditoria lo escribe
  // un disparador, no la aplicacion.
  return respuesta;
}
