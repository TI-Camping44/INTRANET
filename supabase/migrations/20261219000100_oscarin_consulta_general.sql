-- Oscarin, la consulta general con IA (app aparte: informe-ventas-c44.vercel.app/oscarin/)
--
-- Qué agrega: la lista de quiénes pueden usar la app y si además pueden pedirle datos
-- en vivo a Odoo. Arranca con tres personas para probar (pedido de Facundo del 19/12):
-- Facundo, Diego Kemper y Ariel Kemper.
--
-- Por qué una lista propia y no la matriz de permisos: la app junta TODO lo que cada
-- persona ya puede ver (Intranet con RLS, ventas y stock con sus propios permisos,
-- Hansa y Flota con los suyos). Lo único nuevo que concede es Odoo en vivo, que se
-- lee con la clave de TI y por eso no hereda ningún permiso: va con su propia marca.
create table if not exists public.oscarin_usuarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  correo text not null unique check (correo = lower(correo)),
  nombre text,
  odoo boolean not null default false,
  activo boolean not null default true,
  creado_por uuid references public.usuarios(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
alter table public.oscarin_usuarios enable row level security;

drop policy if exists oscarin_usuarios_lectura on public.oscarin_usuarios;
create policy oscarin_usuarios_lectura on public.oscarin_usuarios for select to authenticated
  using (correo = lower(auth.jwt() ->> 'email') or es_admin_sgc());
drop policy if exists oscarin_usuarios_admin on public.oscarin_usuarios;
create policy oscarin_usuarios_admin on public.oscarin_usuarios for all to authenticated
  using (es_admin_sgc()) with check (es_admin_sgc());
grant select, insert, update, delete on public.oscarin_usuarios to authenticated;

create trigger oscarin_usuarios_actualizacion before update on public.oscarin_usuarios
  for each row execute function marcar_actualizacion();
create trigger bitacora_oscarin_usuarios after insert or delete or update on public.oscarin_usuarios
  for each row execute function registrar_bitacora();

-- Lo que la app pregunta al abrir: ¿puede entrar esta sesión? ¿tiene Odoo en vivo?
create or replace function public.oscarin_mi_acceso()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('puede', true, 'odoo', o.odoo, 'nombre', o.nombre)
                     from oscarin_usuarios o
                    where o.correo = lower(auth.jwt() ->> 'email') and o.activo),
                  jsonb_build_object('puede', false, 'odoo', false));
$$;
revoke all on function public.oscarin_mi_acceso() from public, anon;
grant execute on function public.oscarin_mi_acceso() to authenticated;

insert into public.oscarin_usuarios (empresa_id, correo, nombre, odoo)
select e.id, v.correo, v.nombre, true
  from (values ('facundocolman@camping44.com.py', 'Facundo Colman'),
               ('diegokemper@camping44.com.py', 'Diego Kemper'),
               ('arielkemper@camping44.com.py', 'Ariel Kemper')) v(correo, nombre)
  cross join lateral (select id from public.empresas where nombre ilike 'Camping 44%' order by nombre limit 1) e
on conflict (correo) do nothing;
