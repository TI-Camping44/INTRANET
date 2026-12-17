-- =====================================================================
-- Consulta con IA: la cartera de clientes sale de la búsqueda global
-- =====================================================================
--
-- `clientes` tiene 8.551 filas y su política evalúa `misma_empresa()` y
-- `puede_ver('reclamos')` fila por fila: buscar una palabra en toda la
-- cartera tardaba 3,4 segundos, más que las otras 40 tablas juntas, y
-- en cada pregunta que empieza por «buscar».
--
-- La tabla sigue en el catálogo: se consulta con filtros (razón social
-- o RUC con «contiene»), que es como se busca a un cliente puntual. Lo
-- que sale es solo la pasada por la búsqueda por texto en todo.
-- =====================================================================

update public.ia_tablas set columnas_busqueda = '{}' where tabla = 'public.clientes';
