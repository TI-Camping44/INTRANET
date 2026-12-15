-- El último ingreso lo escribe la base, no la aplicación.
--
-- SÍNTOMA: cuatro personas que ingresaron figuraban como que nunca
-- habían entrado. Cesar Aguilera (3 sesiones desde el 23/11), Roque
-- Méndez (2, la última el 11/12), Fabricio Gómez (11/12) y Lucas Álvarez
-- (12/12) tenían sus ingresos registrados en `ingresos` y
-- `usuarios.ultimo_ingreso` en nulo, así que «Ingresos al sistema», la
-- ficha de la persona y el perfil decían «Nunca ingresó».
--
-- LA CAUSA DE FONDO ES DE DISEÑO, no un error de una línea.
-- `ultimo_ingreso` lo escribía UN SOLO LUGAR: `src/app/auth/callback`,
-- con un `await` cuyo resultado se descartaba —el comentario decía «si
-- falla no impide el acceso»—. Es una escritura de mejor esfuerzo, con
-- una ida y vuelta de red extra, dentro de la respuesta de redirección
-- del ingreso. Cuando no llega, nadie se entera: PostgREST devuelve cero
-- filas sin error y el código no lo mira.
--
-- Y EL DISPARADOR NO LO COMPENSA: la rama `insert` de
-- `crear_perfil_usuario()` no escribe `ultimo_ingreso` —solo la rama
-- `on conflict do update`, que en un primer ingreso no corre—, así que
-- el primer ingreso de cada persona dependía por completo de que esa
-- llamada llegara.
--
-- QUÉ SE DESCARTÓ, para que nadie lo vuelva a revisar: no es RLS
-- —`usuarios_actualiza_propio` es `id = auth.uid()` y se probó haciéndose
-- pasar por esa persona: actualiza 1 fila—; no son los disparadores de
-- guarda —`proteger_campos_criticos_usuario()` y
-- `proteger_campos_del_perfil()` dejan pasar un cambio que solo toca
-- `ultimo_ingreso`—; no es el SQL, que corre bien; y no es un cambio
-- nuestro ni de una dependencia —`callback/route.ts` no se toca desde el
-- 12 de octubre y el `package-lock.json` está versionado—.
--
-- LA SOLUCIÓN ES LA DOCTRINA DEL PROYECTO: lo que tiene valor de
-- auditoría lo escribe un disparador, no la aplicación, «así ningún
-- camino de escritura puede evadirlo». `registrar_ingreso()` ya corre
-- sobre `auth.sessions` y ya registra cada ingreso en `ingresos`, que es
-- la fuente que nunca falló. `usuarios.ultimo_ingreso` pasa a salir de
-- ahí: es una copia de algo que `ingresos` ya sabe.
--
-- VA EN SU PROPIO BLOQUE DE EXCEPCIÓN. Esto corre dentro de la
-- transacción que inicia la sesión: si fallara, nadie podría ingresar al
-- sistema. Un `ultimo_ingreso` sin actualizar es un dato de pantalla; un
-- ingreso que se cae es la puerta de entrada de las 55 personas. El
-- registro en `ingresos` queda igual, que es el que vale para auditoría.

create or replace function public.registrar_ingreso()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if exists (select 1 from public.usuarios where id = new.user_id) then
    insert into public.ingresos (usuario_id, ocurrido_en, agente, ip)
    values (new.user_id, coalesce(new.created_at, now()), new.user_agent, host(new.ip));

    -- La copia para las pantallas. Nunca puede voltear un ingreso.
    begin
      update public.usuarios
         set ultimo_ingreso = greatest(
               coalesce(ultimo_ingreso, '-infinity'::timestamptz),
               coalesce(new.created_at, now())
             )
       where id = new.user_id;
    exception
      when others then null;
    end;
  end if;

  return new;
end;
$function$;

-- ---------------------------------------------------------------------
-- Lo que ya pasó se recupera de `ingresos`
-- ---------------------------------------------------------------------
--
-- No hace falta pedirle a nadie que vuelva a entrar: cada ingreso quedó
-- registrado. Se toma el más reciente de cada persona y nunca se
-- retrocede una fecha ya cargada.

update public.usuarios u
   set ultimo_ingreso = v.ultimo
  from (
    select usuario_id, max(ocurrido_en) as ultimo
      from public.ingresos
     group by usuario_id
  ) as v
 where v.usuario_id = u.id
   and (u.ultimo_ingreso is null or u.ultimo_ingreso < v.ultimo);

comment on function public.registrar_ingreso() is
  'Registra cada ingreso en `ingresos` y actualiza `usuarios.ultimo_ingreso`. '
  'La copia va en su propio bloque de excepción: un fallo al actualizarla '
  'nunca puede impedir que alguien ingrese al sistema.';

comment on column public.usuarios.ultimo_ingreso is
  'Copia del ingreso más reciente, para las pantallas. La escribe '
  '`registrar_ingreso()` sobre auth.sessions, no la aplicación. El registro '
  'que vale para auditoría es `ingresos`, que no se pisa nunca.';
