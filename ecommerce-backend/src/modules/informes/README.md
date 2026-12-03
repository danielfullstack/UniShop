# Dashboard e informes administrativos

## Contratos

Todos los endpoints son GET y requieren un ID token Firebase, un usuario activo y el rol PostgreSQL ADMINISTRADOR. Las respuestas JSON usan `data`. Los archivos se devuelven como adjuntos privados sin caché.

| Ruta relativa a `/api/v1/admin` | Resultado |
| --- | --- |
| `/dashboard` | Indicadores y series agregadas |
| `/informes` | Categorías y tipos permitidos |
| `/informes/:tipo` | Columnas, filas, métricas, total del informe y paginación `pagina` desde 1 |
| `/informes/:tipo/exportar/:formato` | `pdf`, `xlsx` o `csv` con el mismo alcance y hasta 2000 filas |

Tipos disponibles `ventas`, `pedidos`, `productos`, `categorias`, `inventario`, `movimientos`, `clientes`, `pagos`, `cupones` y `resumen`.

Los filtros `desde` y `hasta` son fechas inclusivas en America/Lima. El límite es 366 días. Las consultas usan límites UTC semiabiertos sobre las fechas originales para poder aprovechar índices. `categoria` es el identificador actual del producto. Estado y método son códigos del catálogo del checkout. No se envían correos, nombres, direcciones ni teléfonos de los clientes.

## Definiciones

- Las cifras de aprobación usan fecha de pago y únicamente pagos APROBADOS. Se separan los métodos o referencias de simulación. La categoría “sin marca de simulación” clasifica el registro y no certifica una liquidación externa.
- Pedidos creados, pendientes, cancelados y el gráfico de estados usan fecha de creación y estado actual. El filtro de método en pedidos encuentra pedidos con al menos un intento por ese método. El ticket es el importe aprobado medio del periodo. Cada pedido tiene como máximo un pago aprobado por el índice parcial existente.
- El filtro de categoría selecciona pedidos que contienen líneas de esa categoría. En ellos, el importe del pago es el importe completo del pedido. Las estadísticas de categoría y de producto suman solo las líneas elegibles con sus precios históricos, sin repartir cupones ni envío.
- Los descuentos de cupón usan el importe persistido del pedido pagado. El ahorro por promociones solo refleja el importe histórico capturado por el checkout simulado. El ahorro histórico por envío gratis no tiene importe base persistido para reconstruirlo.
- Productos, productos activos, disponibilidad, stock y alertas son una foto actual y solo toman el filtro de categoría. Agotado es stock cero. Stock bajo excluye los agotados. Clientes registrados cuenta todos los perfiles CLIENTE. Clientes frecuentes usa el número de compras aprobadas y muestra el identificador interno en vez del nombre.
- Los movimientos usan su propia fecha. Al filtrar por método solo se consideran movimientos de pedidos vinculados a un pago aprobado por ese método. El total del informe de pagos suma la columna monto de los resultados mostrados, incluyendo rechazados, por separado del indicador de ingresos aprobados.
- El panel muestra los 60 días con ventas más recientes y los primeros 10 resultados de los rankings. Los informes recorren todo el periodo válido. Ventas mensuales agrupa por mes local.

## Revisión de las vistas existentes

| Vista | Decisión |
| --- | --- |
| `vw_estado_inventario` | Reutilizada para disponibilidad, stock y presencia de alerta activa. |
| `vw_resumen_dashboard` | Referencia de conciliación. Omite filtros y separación de simulaciones. |
| `vw_ventas_diarias` | Ya excluye rechazos y usa fecha local. Se complementa para separar simulaciones y compartir filtros con todos los informes. |
| `vw_ventas_mensuales` | Agrega la vista diaria. El módulo agrupa directamente la fecha de Lima y admite rango parcial de un mes. |
| `vw_productos_mas_vendidos` | Valida la existencia de aprobación. El módulo filtra por fecha de pago y usa nombre y SKU del detalle histórico. |
| `vw_ventas_por_categoria` | Suma subtotales históricos de línea. Su importe no equivale al pago cobrado. No sumar pagos después de unir líneas por posible duplicación. |
| `vw_ventas_por_metodo_pago` | Cuenta solo aprobados. Se complementa con categoría, estado y clasificación por simulación. |
| `vw_pedidos_por_estado` | Estado actual agrupado por fecha de creación. El módulo incorpora los demás filtros antes de agregar. |
| `vw_clientes_frecuentes` | Cuenta compras aprobadas. El módulo excluye el nombre del cliente y limita el periodo. |
| `vw_rendimiento_cupones` | Usa descuentos persistidos. El módulo filtra sobre la misma población de pagos aprobados del dashboard. |

## Diseño y operación

El repositorio mantiene el SQL y las consultas agregadas. El servicio valida filtros y garantiza una lectura coherente mediante una transacción de solo lectura con aislamiento repetible. Las rutas aplican autenticación, autorización y negociación de respuesta. Los adaptadores de exportación se seleccionan por formato. PDFKit y write-excel-file generan los archivos localmente. CSV neutraliza prefijos de fórmulas y Excel escribe celdas como texto, preservando también los decimales exactos. React utiliza la escala de D3 con barras HTML, valores visibles y una ruta de carga diferida.

Paginación de 20 filas, exportación máxima de 2000 y tiempo máximo por consulta de 5 segundos. La primera validación usa un PostgreSQL descartable. Conviene medir con volumen representativo antes de diseñar índices. No se necesitan tablas, permisos extra ni migraciones para esta entrega.

El checkout de desarrollo sigue desactivado. Si se autoriza más adelante, la variable `CHECKOUT_SIMULATION_ENABLED=true` se debe aplicar únicamente al proceso que apunta a `unishop_dev`. Aprobar un pago descuenta stock en la base conectada. Delivery requiere una tarifa de prueba explícita con dos decimales. Producción rechaza el modo simulado.
