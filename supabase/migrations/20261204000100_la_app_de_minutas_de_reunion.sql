-- La App de Minutas de Reunión en Aplicaciones.
--
-- Lo pidió Carlos González (Calidad) el 4 de diciembre, en el ticket
-- TI-0163. Es la aplicación de Apps Script que él mismo presentó a toda
-- la empresa por correo el 3 de diciembre: registra lo tratado en cada
-- reunión, los acuerdos y quién entrega qué y para cuándo.
--
-- VA EN «PARA TODA LA EMPRESA» Y LA VEN TODOS LOS ROLES, porque así se
-- presentó: el correo fue a todos@ y pide usarla desde ese día. No es de
-- un área.
--
-- ES UNA HERRAMIENTA, no un tablero ni una solicitud: con ella se carga
-- algo —la minuta— y no es un pedido que resuelva un departamento, así
-- que `departamento_que_resuelve` queda nulo.
--
-- `empresa_de_la_aplicacion_id` queda nulo: es del grupo, la usan las
-- dos empresas.
--
-- NO SE PUDO ABRIR EL ENLACE PARA VERIFICARLO. Es una aplicación de
-- Apps Script y exige cuenta del dominio. El nombre sale del correo de
-- quien la publicó, como con sus hermanas.
--
-- `orden` se carga pero no decide nada: la pantalla ordena por tipo y
-- después por nombre dentro de cada grupo.

insert into public.aplicaciones
  (empresa_id, nombre, descripcion, url, publico, tipo, orden,
   roles_visibles, usuarios_visibles, departamento_que_resuelve,
   empresa_de_la_aplicacion_id)
values (
  (select id from public.empresas where nombre = 'Camping 44'),
  'Minutas de Reunión',
  'Para registrar cada reunión: los temas tratados, los acuerdos y quién entrega qué y para cuándo. La lleva Calidad.',
  'https://script.google.com/a/macros/camping44.com.py/s/AKfycbxrhjCMuptJws4HYKShRH9V5AeV6wP-Wc3yJRdKFWo8KZiVj0XpbtI0tr_9h6G-dNk/exec',
  'general',
  'herramienta',
  14,
  array['direccion', 'responsable_proceso', 'auditor', 'vendedor', 'colaborador']::public.rol_usuario[],
  '{}'::uuid[],
  null,
  null
)
on conflict (empresa_id, nombre) do nothing;
