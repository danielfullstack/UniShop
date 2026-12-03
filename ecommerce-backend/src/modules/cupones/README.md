# Cupones administrativos

La ruta web es `/admin/cupones`. Las rutas API cuelgan de `/api/v1/admin/cupones` y requieren un token Firebase válido, un perfil activo y el rol PostgreSQL ADMINISTRADOR.

| Ruta | Operación |
| --- | --- |
| `GET /` | Lista paginada, 20 filas por página. Admite `q`, `estado`, `tipo` y `pagina`. |
| `POST /` | Crea un cupón, con código normalizado a mayúsculas y sin espacios en los extremos. |
| `PATCH /:id` | Guarda la configuración con la versión leída del registro. |
| `PATCH /:id/estado` | Cambia solo el indicador de habilitación mediante `activo` y `version`. |

La configuración incluye código, nombre, descripción, tipo, valor, compra mínima, inicio, fin opcional y habilitación. Los importes se envían como cadenas decimales de hasta dos decimales. Los porcentajes son positivos y no superan 100. El monto fijo es positivo. Envío gratis usa valor cero y solo aplica si el checkout calcula un costo de envío positivo. La compra mínima se evalúa sobre el subtotal efectivo después de las promociones de producto. Se admite un cupón por pedido.

La vigencia usa `[inicio, fin)` con zona horaria en la API y hora de Lima en la interfaz. Un cupón deshabilitado figura inactivo. Si está habilitado, puede figurar programado, activo o vencido según sus fechas. Los cupones nuevos se presentan deshabilitados por defecto en el formulario hasta que el administrador marque la habilitación.

La clave única impide códigos duplicados. El código puede cambiar mientras no esté asociado a pedidos. La clave foránea con `ON UPDATE RESTRICT` preserva los códigos históricos incluso si una edición y un checkout ocurren al mismo tiempo. La API no ofrece eliminación y el rol de aplicación carece de DELETE. La confirmación del checkout bloquea el cupón durante la cotización final y la creación del pedido. El pedido conserva el código y los importes confirmados, aunque se editen las condiciones después.

Los usos y el rendimiento histórico se calculan a partir de pedidos con pago aprobado, con el mismo criterio del dashboard y los informes. Se muestran también la cantidad de pedidos asociados y el importe correspondiente a operaciones simuladas. Los descuentos se leen del pedido, no del valor vigente del cupón. Para envío gratis, el esquema conserva el costo final de envío, pero no almacena la tarifa anterior para reconstruir ese ahorro.

El módulo reutiliza `public.cupones`, la secuencia, las restricciones y los permisos existentes. No requiere migraciones. Las escrituras de prueba deben dirigirse a PostgreSQL descartable.
