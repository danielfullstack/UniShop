# Checkout, pedidos y pagos simulados

La fase utiliza las 39 tablas instaladas y los permisos del rol de aplicación existentes. Requiere la cadena aprobada hasta 010 para la combinación del carrito invitado. Checkout, pedidos, inventario y pagos usan PostgreSQL. Firebase Authentication identifica al cliente y al administrador. Firebase Storage conserva las imágenes a través del adaptador existente.

## Configuración

`CHECKOUT_SIMULATION_ENABLED` está desactivado por defecto. Para habilitarlo en un entorno local, configurar `CHECKOUT_SIMULATION_ENABLED=true` y reiniciar Express. Con `NODE_ENV=production` se requiere además `CHECKOUT_PRODUCTION_DEMO_ENABLED=true`. Si falta alguna habilitación, producción arranca con el checkout apagado. Para cerrar la demostración de producción, establecer `CHECKOUT_PRODUCTION_DEMO_ENABLED=false` y volver a desplegar.

Stripe, PayPal y Yape se simulan dentro de Express. El endpoint de pago solo recibe la clave idempotente, el método simulado y el resultado deseado. No hay credenciales, llamadas a pasarelas, datos bancarios ni webhooks de pago en este flujo. Recojo en tienda es gratis y no requiere dirección. `CHECKOUT_SIMULATION_DELIVERY_FEE=10.00` habilita delivery por S/ 10.00. La API calcula y valida el importe de cada cotización con los precios y cupones vigentes.

Crear un pedido escribe en la base conectada. Aprobar un pago simulado reduce el stock una sola vez, registra movimientos y actualiza historial y notificaciones. Toda prueba de compra debe apuntar a PostgreSQL descartable. La suite `test/pedidos/order.test.js` usa la configuración explícita de demostración, el rol restringido de PostgreSQL y un verificador de identidad inyectado.

En el navegador, agrega un producto publicado al carrito, inicia sesión, abre **Continuar a compra**, completa los datos de contacto y pulsa **Revisar importe**. Confirma el pedido simulado y elige el resultado de prueba del pago. Un pago rechazado deja el pedido pendiente. Una aprobación descuenta stock y genera movimientos reales en la base conectada, incluso con un pago simulado. Usa el entorno descartable para ese recorrido.

## API

Todas las rutas parten de `/api/v1`, requieren Bearer y un perfil activo y responden con `{data}`. Las rutas administrativas requieren además el rol de PostgreSQL `ADMINISTRADOR`.

| Método y ruta | Responsabilidad |
| --- | --- |
| `GET /checkout` | Disponibilidad de la simulación, delivery de prueba y métodos. |
| `POST /checkout/cotizar` | `entrega`, `cupon` opcional. Cotiza el carrito autenticado y devuelve `huella`, líneas, ahorro, subtotal, descuento, envío y total. |
| `POST /checkout/recuperar` | Busca un pedido propio por la clave del intento, sin datos de contacto ni cambios en el carrito. |
| `POST /pedidos` | `clave` UUID v4, `huella`, `entrega`, `nombre`, `correo`, `telefono` y opcionales `cupon`, `direccion`, `referencia`. Delivery requiere dirección. |
| `GET /pedidos`, `GET /pedidos/:id` | Listado y detalle propios con historial, pagos y notificaciones. |
| `POST /pedidos/:id/pagos` | `clave` UUID v4, `metodo`, `aprobado` booleano. Stripe, PayPal y Yape son simulaciones locales. |
| `POST /pedidos/:id/cancelar` | Cancela un pedido propio pendiente. |
| `GET /admin/pedidos`, `GET /admin/pagos` | Listados. Admiten `q`, `estado`, `metodo`, `desde`, `hasta` y `pagina`. 20 por página. Fechas de calendario en America/Lima. |
| `GET /admin/pedidos/:id` | Detalle administrativo. |
| `PATCH /admin/pedidos/:id/estado` | `estado` solicitado. Aplica transiciones válidas al pedido simulado. |

Las respuestas 409 distinguen cambio de cotización, falta de stock, cupón no aplicable, transición inválida y reutilización de clave con otro contenido. Los pedidos de otro cliente responden 404. Los pedidos históricos ajenos al flujo simulado son de consulta.

## Importes y transacciones

El resolvedor comercial de CMS aporta el precio unitario efectivo vigente. Un único cupón elegible puede acumularse con la promoción del producto. La compra mínima se aplica al subtotal efectivo. El porcentaje se redondea una vez con `round(numeric,2)`, el monto fijo se limita al subtotal y el envío gratis solo aplica cuando existe un costo de delivery positivo. Vigencia semiabierta `[inicio, fin)`. El ahorro por producto se informa aparte y el subtotal ya lo incorpora. Los importes históricos provienen del detalle y del pedido, sin recalcular precios de ventas previas. Diferencias en el importe o las líneas requieren una cotización y confirmación nuevas.

El repositorio separa SQL de la coordinación. La política de estados define las transiciones, y la selección de Stripe, PayPal o Yape comparte el mismo mecanismo de decisión simulada. El historial y las notificaciones se insertan en la transacción del evento comercial. Así solo son visibles tras el COMMIT. Las notificaciones no llaman servicios externos.

El código único del pedido deriva de la cuenta y su UUID. La huella persistente en el bloque `CHECKOUT_SIM_V1:` de `pedidos.observaciones` permite detectar cambios en el contenido del reintento. Ese bloque también mantiene el límite de unidades del carrito que se pueden retirar cuando se paga el pedido. Las reducciones de carrito lo ajustan bajo bloqueo y los incrementos no lo aumentan. Los intentos de pago reutilizan la restricción única de `pagos.clave_idempotencia`. El índice parcial de aprobados sigue siendo la barrera final contra pagos aprobados duplicados.

En la aprobación se bloquean el carrito, el pedido y los productos ordenados por ID. Solo después se registran el pago, el ajuste de inventario, los movimientos VENTA, las alertas aplicables, el estado, el historial, las notificaciones y la parte correspondiente del carrito. Los rechazos no tocan el inventario. No hay devoluciones ni reembolsos en esta fase. Una operación SQL directa ajena al backend queda fuera del protocolo de carrito y no debe modificar el bloque reservado de observaciones.

## Retención e integraciones

Se conservan los 512 recibos de sincronización por carrito. El límite afecta nuevas fusiones, mientras las operaciones ordinarias y los reintentos de claves existentes mantienen su comportamiento. Antes del despliegue conviene introducir una época o marca de corte duradera, vinculada a cada cuenta y firmada por el servidor. Solo se compactan recibos de épocas que el servidor ya rechaza de manera permanente. Deben validarse dispositivos que vuelven tras mucho tiempo, la rotación de claves y la respuesta de recuperación cuando un lote ya venció. Eliminar claves antiguas por antigüedad sin un corte durable permitiría aplicar pedidos de sincronización dos veces.

El frontend retiró los flujos comerciales heredados de Firestore. Se mantiene temporalmente el override de gRPC porque el paquete paraguas Firebase todavía instala Firestore de forma transitiva. Retíralo cuando se pueda aislar el SDK de Auth y los módulos realmente usados del frontend, con auditorías del árbol y del lockfile. El backend sigue sirviendo imágenes vía Firebase Storage.
