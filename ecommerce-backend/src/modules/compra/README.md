# Carrito y favoritos

Todas las rutas devuelven `{ data }` y usan el prefijo `/api/v1`. Los IDs de productos son enteros PostgreSQL. Las cantidades son enteros de 1 a 99. La cotización y las respuestas de carrito expresan dinero en cadenas decimales PEN. El subtotal usa las unidades disponibles y el precio efectivo, con ahorro respecto al precio base. Cada línea incluye cantidad solicitada, cantidad disponible para el carrito, producto visible y motivo cuando corresponde. Los productos retirados se muestran sin nombre, marca, precio, imagen ni stock.

| Método y ruta | Solicitud y respuesta |
|---|---|
| POST `/carrito/cotizar` | Público. `{ items: [{ id, cantidad }] }`, hasta 200 IDs distintos. Devuelve cotización, subtotal, ahorro y cantidad. |
| GET `/carrito` | Devuelve el carrito vigente y su versión en el cuerpo y en ETag. |
| POST `/carrito/items/:id` | `{ cantidad }`. Suma bajo bloqueo del carrito y ajusta al stock vigente. Una adición ordinaria es una intención nueva. |
| PUT `/carrito/items/:id` | `{ cantidad }` absoluta y `If-Match` con la versión consultada entre comillas. Devuelve el carrito actualizado. |
| DELETE `/carrito/items/:id` | Retira un elemento con `If-Match`. |
| DELETE `/carrito` | Vacía con `If-Match`, conservando el identificador del carrito y sus recibos de sincronización. |
| POST `/carrito/sincronizar` | `{ clave, items }` con UUID v4 persistido por el invitado e IDs únicos. Devuelve el carrito, ajustes, `repetida` y una confirmación por producto: guardado, ajustado o excluido. Requiere la migración 010. |
| GET `/favoritos` | Devuelve `{ items }` con disponibilidad actual. |
| PUT o DELETE `/favoritos/:id` | Fija o retira la pertenencia al conjunto. Devuelve el conjunto vigente. |
| POST `/favoritos/sincronizar` | `{ ids }` con IDs únicos. Devuelve favoritos y IDs omitidos. |

Las rutas privadas usan Firebase y el perfil activo en PostgreSQL. El cliente nunca elige el ID de usuario. El carrito admite 60 productos distintos y favoritos admite 200. Una solicitud inválida devuelve 400, sin sesión 401 y un perfil no habilitado 403. La disponibilidad o el límite generan 409, una versión desactualizada 412 y una versión ausente 428. La sincronización devuelve 503 en ausencia de la columna de recibos. No crea un carrito ni modifica filas en ese caso.

El Repository encapsula SQL parametrizado, bloqueos de filas, proyección por lote y resolución de imágenes. El servicio coordina transacciones y reglas de cantidades y calcula totales usando centavos enteros. Las rutas validan el contrato y resuelven la identidad. El contexto React comparte el estado de la compra con el catálogo, los contadores y ambas pantallas. Revalida al volver a la ventana y periódicamente mientras la página está visible. Los precios y tokens quedan fuera del almacenamiento de invitado.

El precio comercial usa `cms.web_precios(ids)`, el resolvedor vigente de UniShop. El stock se lee para cotizar y limitar cantidades. Ninguna operación del carrito reserva ni descuenta unidades. El proceso de pedido vuelve a validar ambos valores. El checkout exige autenticación y procesa únicamente pagos simulados.

## Recibos de combinación

La migración 010 añade una columna JSONB con los recibos por carrito. La transacción bloquea el carrito y los productos disponibles en orden de ID, compara el UUID y un hash de los IDs y cantidades ordenados, aplica los cambios y guarda el recibo antes de confirmar. La respuesta detalla por ID cuántas unidades del lote quedaron guardadas o si se excluyeron con un motivo. Una repetición devuelve el carrito actual y la confirmación original, incluso tras vaciar el carrito. Los recibos anteriores a esa confirmación detallada se reconstruyen desde sus ajustes. La reutilización de la misma clave con otro contenido produce 409. Se conservan hasta 512 recibos por cuenta; al alcanzar el límite se rechazan nuevas combinaciones antes de modificar el carrito. No se purgan claves automáticamente.

El navegador congela el lote y conserva su clave tras errores ambiguos. Valida la clave y la confirmación completa por producto antes de retirar el lote. También comprueba que el contenido local siga igual y que el almacenamiento acepte el vaciado; si no, conserva los productos para un reintento idempotente. Los mensajes distinguen una combinación nueva, un reintento confirmado, ajustes de disponibilidad y productos locales que siguen pendientes. Cuando el servidor responde que la combinación aún está deshabilitada, el visitante puede volver a editar porque la transacción no aplicó el lote. Los favoritos se combinan por unión y su unicidad evita duplicados. Repetir una unión vuelve a incluir un favorito retirado después del primer intento si la confirmación anterior se perdió; la interfaz mantiene pendiente el lote hasta recibir la primera confirmación satisfactoria.

La migración se prueba en una base descartable antes de instalarse en desarrollo. DML y secuencias del carrito y favoritos ya están concedidos al aplicativo; con las concesiones de tabla vigentes la columna nueva no requiere permisos adicionales. No se agregan tablas.

## Retención y crecimiento

Cada recibo guarda un SHA-256, su UUID, hasta 60 ajustes y un resultado compacto por producto. El límite de aplicación de 512 recibos por carrito mantiene acotado el tamaño. PostgreSQL puede comprimir y almacenar el documento en TOAST, pero una actualización toma el bloqueo del carrito y reescribe el documento. Conviene observar el número de recibos por carrito, el tamaño con `pg_column_size` y los errores `SYNC_RECEIPTS_LIMIT` mediante agregados que omitan el contenido privado.

La retención es indefinida mientras exista el carrito. Vaciarlo elimina sus líneas y conserva el registro padre y los recibos. La aplicación rechaza el lote nuevo al alcanzar el límite y sigue reconociendo los UUID registrados. Una purga por antigüedad permitiría repetir cargas con una clave antigua. Cualquier política futura de compactación debe conservar un registro durable de las claves rechazadas o utilizar un protocolo con épocas asignadas por el servidor y rechazo verificable de épocas caducadas. La recuperación desde un respaldo anterior a una combinación exige preservar o reconciliar sus recibos antes de volver a aceptar lotes pendientes.

## Transición heredada

La aplicación deja de montar los proveedores heredados de carrito, favoritos y productos. `/productos` redirige al catálogo PostgreSQL. `/checkout` ya no ejecuta la confirmación heredada. El código heredado se conserva como referencia para la transición; identificadores anteriores de Firestore o almacenamiento antiguo no se importan. Firebase Authentication y Storage siguen en uso. El paquete Firebase todavía incluye Firestore como dependencia, por lo que se conserva el override de gRPC aunque Firestore quede fuera del bundle de estas rutas.
