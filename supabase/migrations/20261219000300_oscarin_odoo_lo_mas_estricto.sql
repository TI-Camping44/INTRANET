-- Oscarin: Odoo en vivo con lo más estricto entre el usuario de Odoo y la matriz por puesto
--
-- Qué cambia:
--   1. oscarin_mi_matriz_odoo(): devuelve, para quien pregunta, la fila de accesos_por_puesto de su puesto
--      (solo las columnas de Odoo). La función oscarin cruza eso con los grupos reales de su usuario de Odoo
--      y se queda con lo más estricto de los dos.
--   2. Sale oscarin_usuarios.permisos (los temas cargados a mano el mismo día): lo que cada persona ve ahora sale
--      de los permisos que ya tiene en cada sistema, no de una lista aparte.
--   3. oscarin_usuarios.odoo pasa a ser solo el interruptor de Odoo en vivo, y se enciende para todos.
--
-- Por qué: el 19/12 se comparó qué ve cada persona en cada sistema y los usuarios de Odoo tienen más permisos
-- que la matriz (Sergio Divano, contabilidad completa en lectura; Alicia Ortiz, compras y contabilidad admin).
-- Copiar Odoo tal cual habría abierto en Oscarin justo lo que se quería cerrar. Los sueldos no dependen de esto:
-- la función los cierra para todos.
create or replace function public.oscarin_mi_matriz_odoo()
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(x) from (
    select a.estado, a.odoo_ventas, a.odoo_inventario, a.odoo_compras, a.odoo_contabilidad, a.odoo_reparaciones
      from usuarios u join accesos_por_puesto a on a.puesto_id = u.puesto_id
     where u.id = auth.uid()
       and exists (select 1 from oscarin_usuarios o where o.correo = u.correo and o.activo)
     limit 1) x;
$$;
revoke all on function public.oscarin_mi_matriz_odoo() from public, anon;
grant execute on function public.oscarin_mi_matriz_odoo() to authenticated;

create or replace function public.oscarin_mi_acceso()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('puede', true, 'odoo', o.odoo, 'nombre', o.nombre)
                     from oscarin_usuarios o
                    where o.correo = lower(auth.jwt() ->> 'email') and o.activo),
                  jsonb_build_object('puede', false, 'odoo', false));
$$;
revoke all on function public.oscarin_mi_acceso() from public, anon;
grant execute on function public.oscarin_mi_acceso() to authenticated;

alter table public.oscarin_usuarios drop constraint if exists oscarin_usuarios_permisos_validos;
alter table public.oscarin_usuarios drop column if exists permisos;
update public.oscarin_usuarios set odoo = true where not odoo;
