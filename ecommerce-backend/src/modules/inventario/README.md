# Inventario administrativo

El módulo de React está en `/admin/inventario`. Express exige un ID Token válido, una cuenta activa y el rol `ADMINISTRADOR` de PostgreSQL. El responsable se toma del perfil autenticado. Los cambios confirmados permanecen en el historial. Para corregirlos, registra un movimiento compensatorio con un motivo.

## API

Rutas bajo `/api/v1/admin/inventario`. Las listas devuelven `{data, meta}` con `pagina`, `limite`, `total` y `paginas`. La página predeterminada es 1 y el límite predeterminado es 20, con un máximo de 100.

| Método y ruta | Contrato |
| --- | --- |
| `GET /` | Lista paginada por nombre e ID. `q` busca por nombre, SKU o categoría. `disponibilidad` admite `AGOTADO`, `STOCK_BAJO` y `DISPONIBLE`. Incluye stock, mínimo, estado, alerta activa y versión. |
| `GET /indicadores` | Devuelve conteos globales por disponibilidad, productos con alerta activa y unidades totales. `unidades` es texto decimal para preservar precisión. |
| `GET /alertas` | Devuelve las alertas activas paginadas por fecha e ID descendentes. |
| `GET /productos/:id/movimientos` | Devuelve el historial paginado por fecha e ID descendentes. Devuelve 404 si el producto no existe. |
| `POST /productos/:id/movimientos` | Recibe `{tipo, cantidad, motivo, version}` y devuelve 201 con el movimiento y la nueva versión. |

Los tipos administrativos son `ENTRADA`, `SALIDA` y `AJUSTE`. Entrada y salida requieren un entero positivo. En un ajuste, la cantidad es el conteo absoluto y admite cero. El motivo requiere de 1 a 1000 caracteres tras recortar espacios. Se rechazan campos extra. La entrada se guarda como `REPOSICION`. La salida administrativa y el conteo se guardan como `AJUSTE`, siguiendo el catálogo del esquema. El stock previo, el nuevo y la diferencia permiten saber la dirección. `VENTA` y `DEVOLUCION` están reservados a movimientos con pedido.

El servicio responde 409 para versiones obsoletas, stock resultante fuera de rango o un conteo sin diferencia. Si se pierde la respuesta, revisa el historial antes de enviar una solicitud con una versión nueva. Reenviar la versión original no vuelve a aplicar el movimiento. `PATCH /admin/productos/:id` solo admite cambiar el mínimo, entre otros campos comerciales. El stock se ajusta mediante movimientos.

## Esquema y permisos

- `productos` controla stock no negativo, mínimo mayor o igual a 1, precio positivo y claves foráneas a categoría y estado. `trg_productos_actualizacion` actualiza la fecha. No hay un trigger para el cálculo de stock.
- `movimientos_inventario` exige stocks distintos y no negativos, un motivo, y usuario para ajustes y reposiciones. `cantidad_movimiento` se genera en PostgreSQL. El rol de aplicación dispone de SELECT e INSERT, sin UPDATE ni DELETE.
- `vw_estado_inventario` clasifica cero como agotado, de 1 hasta el mínimo como bajo y por encima del mínimo como disponible. Incluye también productos en edición e inactivos.
- `alertas_stock` registra el stock y el mínimo al detectar el problema. El índice parcial `uq_alerta_activa_producto` limita la alerta abierta a una por producto. No hay disparadores sobre alertas o movimientos. El servicio crea o conserva la alerta mientras el stock sea menor o igual al mínimo y la resuelve al superarlo. La creación del producto y el cambio del mínimo ejecutan la misma reconciliación. Las alertas históricas conservan sus valores originales.
- `notificaciones` puede referenciar una alerta y un usuario. El esquema no crea notificaciones por disparador. Esta fase consulta y mantiene las alertas de inventario. No introduce una política de destinatarios. `usuarios` se consulta para comprobar estado y rol.
- Los permisos efectivos de `unishop_dev_app` se comprobaron en modo de solo lectura. Puede leer e insertar productos y alertas y actualizar ambas tablas. Puede consultar la vista. El acceso SQL directo con este rol puede actualizar stock y omitir el servicio. Las escrituras de inventario deben pasar por el servicio.

Las alertas se sincronizan al crear un producto, ajustar inventario o cambiar el mínimo desde la API. La auditoría encontró una alerta faltante en Laptop Gamer, ID 25. El saneamiento autorizado creó la alerta 7 al verificar versión 1139, stock y mínimo de 5 y ausencia de alerta activa. La transacción conservó los productos, movimientos, imágenes, notificaciones y demás alertas. La comprobación posterior encontró cero alertas faltantes, obsoletas o duplicadas.

## Concurrencia e idempotencia

El servicio usa una transacción y bloquea la fila del producto con `SELECT … FOR UPDATE`. Compara el `xmin` entregado en `version`, registra el movimiento, actualiza existencias y concilia la alerta antes de confirmar. Cualquier error revierte las tres escrituras. La edición y la publicación usan el mismo bloqueo de producto y control de versiones.

El control optimista evita aplicar dos veces la misma solicitud con la versión original, incluso después de reiniciar Node. Una versión obsoleta devuelve 409 y no reproduce el cuerpo de la primera respuesta. Si se necesita una garantía durable independiente de `xmin` y la reproducción de respuestas, se propone una migración con una clave de operación única por producto y un hash de los datos normalizados de la solicitud. Se almacenaría junto al movimiento en la misma transacción. Sin aprobación no se aplica ese cambio. Si otros módulos comienzan a escribir stock directamente, deben compartir la coordinación o usar un mecanismo central en PostgreSQL aprobado por separado.

## Publicación

El catálogo efectivo contiene `EN_EDICION`, `ACTIVO` e `INACTIVO`. La publicación explícita admite `EN_EDICION → ACTIVO` e `INACTIVO → ACTIVO`. La desactivación admite `ACTIVO → INACTIVO`. Antes de activar se comprueban nombre, descripción, SKU, categoría, precio, stock e imagen principal gestionada y verificable. Una caída del Storage impide publicar con HTTP 503. La edición genérica preserva los requisitos de productos activos y rechaza el stock como campo editable.

Un producto `ACTIVO` con cero existencias sigue visible y figura agotado. El catálogo PostgreSQL sigue siendo de solo lectura. La validación transaccional de disponibilidad para compra corresponderá a la implementación de pedidos.

## Diseño y verificación manual

El Controller traduce HTTP y reutiliza autorización y errores administrativos. El validador fija el contrato de entrada. El Service aplica las reglas de negocio dentro de la transacción. El Repository concentra SQL y reutiliza la vista y las restricciones. Esta división aplica responsabilidad única y permite verificar las reglas mediante la API con un PostgreSQL aislado. El mapa de cálculo de stock cubre las tres variantes sin jerarquías Strategy. Las transiciones de publicación se representan con una tabla explícita en el servicio existente y no requieren clases State. Se conserva el Adapter de la galería para Storage.

1. Inicia el backend contra una instancia PostgreSQL descartable con el esquema y catálogos aprobados, autenticación emulada y Storage simulado. Inicia Vite y entra en **Administración → Inventario** como administrador sintético.
2. Crea un producto de prueba en edición. Busca por SKU y categoría. Filtra agotados y comprueba la alerta inicial.
3. Registra una entrada que supere el mínimo. Confirma el resultado de la vista previa y comprueba que la alerta se cierre. Registra una salida y ajusta posteriormente a cero. Verifica historial, alerta y paginación.
4. Abre el mismo producto en dos sesiones. Confirma un movimiento en una y prueba la versión anterior en la otra. Debe aparecer el conflicto y conservarse un único movimiento confirmado.
5. Intenta publicar un producto sintético sin imagen y después con una imagen simulada y atestada. Simula la indisponibilidad de Storage para verificar que se conserva el estado. Agota las existencias de un producto de prueba publicado y verifica que siga visible y agotado.


## Cierre de inventario

La regresión [responsive](../../../../ecommerce-frontend/test/inventory-responsive.browser.mjs) recibe una página de Playwright autenticada. En un entorno descartable, carga el panel con productos, una alerta activa y el historial abierto de un producto con un movimiento. Ejecuta `verifyInventoryLayout(page, [1440, 320, 360, 390, 430, 768])`. La prueba verifica que el documento conserve el ancho de la ventana, que las tres regiones puedan desplazarse internamente y que Tab llegue a Gestionar con el botón visible.

Los siete movimientos históricos con fecha anterior al alta coinciden con `002_datos_dashboard.sql` en ID, producto, usuario, pedido, tipo y stocks. Los textos y fechas de la copia en desarrollo fueron adaptados, pero el fixture conserva la misma inversión cronológica. Para entornos nuevos se propone fechar el alta de cada producto sintético antes o en el instante de su primer movimiento, conservar la secuencia temporal de pedidos y movimientos y añadir una validación de cronología tras cargar el fixture. Validar también los diez indicadores del Dashboard y la integridad referencial. La propuesta deja intactos los datos históricos.

## Línea base para la Fase 4D

La auditoría 4C.1 midió 909,15 kB de JavaScript minificado y 277,39 kB gzip en el bloque principal. Firestore y su dependencia re2js, React DOM y Firebase Auth fueron los aportes principales. Para 4D se propone cargar las rutas administrativas y Checkout bajo demanda, diferir la galería hasta abrir el editor, y separar Firebase Auth de Firestore, Storage y Analytics. Mantener la autenticación común y medir la descarga inicial por ruta, además del tamaño de cada bloque. La optimización queda fuera del cierre de inventario.
