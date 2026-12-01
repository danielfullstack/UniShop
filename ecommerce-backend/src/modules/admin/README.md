# Administración del catálogo · Fase 4A

La interfaz principal de React es `/admin`. Abre Productos y ofrece Categorías desde el menú lateral. Dashboard, Inventario, Pedidos, Clientes, Pagos, Cupones, Alertas e Informes tienen pantallas de estado pendiente. `/admin-fb` redirige al panel unificado. Los componentes legados de administración quedan fuera de las rutas activas. El cambio es independiente de la fuente pública experimental y del checkout legado.

## Contrato HTTP

Todas las rutas usan el prefijo `/api/v1/admin` y `Authorization: Bearer <ID_TOKEN>`. Express verifica el token de Firebase con la política existente de revocación y cuenta deshabilitada. Consulta el perfil por UID en PostgreSQL y exige cuenta activa y rol `ADMINISTRADOR`. Las respuestas incluyen `Cache-Control: no-store`.

| Método y ruta | Entrada | Respuesta |
| --- | --- | --- |
| `GET /productos` | `q` por nombre, SKU o marca, `categoria` por ID, `estado`, `disponibilidad=disponible\|agotado`, `orden=recientes\|nombre\|precio_asc\|precio_desc`, `pagina` y `limite` | 200 con `data` y `meta`. Incluye todos los estados por defecto. Límite inicial 20, máximo 100. |
| `GET /productos/:id` | ID positivo | 200 con ficha, versión y requisitos de publicación pendientes. |
| `POST /productos` | `nombre`, `sku`, `precio` y `categoriaId`. Campos opcionales descritos abajo. | 201 con ficha en `EN_EDICION` y stock inicial 0. |
| `PATCH /productos/:id` | `version` y uno o más campos editables | 200 con ficha y versión vigente. |
| `PATCH /productos/:id/estado` | `version` y `estado=ACTIVO\|INACTIVO` | 200 con ficha actualizada. |
| `GET /categorias` | Sin filtros | 200 con `data`, ordenada por nombre. |
| `POST /categorias` | `nombre`, `descripcion` opcional | 201 con `id`, `nombre`, `descripcion` y `version`. |
| `PATCH /categorias/:id` | `version` y `nombre` o `descripcion` | 200 con categoría y versión vigente. |

El producto admite `marca`, `descripcion`, `caracteristicas`, `precioAnterior`, `stockMinimo` y `especificacionesTecnicas`. Los precios usan PEN, deben ser positivos y admiten dos decimales. El SKU admite hasta 50 caracteres alfanuméricos, puntos, guiones y guiones bajos, y comienza con una letra o un dígito. La comparación de SKU ignora mayúsculas. La categoría se normaliza al eliminar espacios sobrantes y se compara sin distinguir mayúsculas.

Un `PATCH` conserva los campos omitidos. `null` vacía los campos opcionales que lo admiten. Las especificaciones son un objeto JSON. Al enviarlo se reemplazan las claves editables y se conservan las claves internas cuyo nombre empieza con `_`. Stock, rol, estado e imágenes están excluidos del formulario y del `PATCH` genérico. Para cambiar el SKU o retirar una descripción de un producto activo, primero desactívalo. Los productos y categorías carecen de rutas de borrado.

| Estado HTTP | Cuándo aparece |
| --- | --- |
| 400 | Filtros, campos o identificadores inválidos. Incluye referencias a categorías inexistentes. |
| 401 | Token ausente, inválido, revocado o expirado. La interfaz aprovecha la renovación de token del SDK ante expiración. |
| 403 | Usuario sin perfil activo o sin rol administrativo. |
| 404 | Registro o ruta inexistente. |
| 409 | SKU o nombre ocupado, versión obsoleta, transición inválida o requisitos de publicación pendientes. |
| 503 | Dependencia temporalmente indisponible. |

## Publicación, concurrencia y patrones

- Las transiciones permitidas son `EN_EDICION → ACTIVO`, `ACTIVO → INACTIVO` e `INACTIVO → ACTIVO`. La activación exige datos básicos completos, descripción, SKU válido, categoría referenciada, precio positivo, stock no negativo e imagen principal autorizada. El stock cero es válido y el producto se muestra agotado.
- El servicio compara la referencia exacta de la imagen principal en PostgreSQL con la lista del backend `ADMIN_APPROVED_IMAGE_OBJECTS`. La referencia debe seguir `gs://<bucket>/catalogo/<SKU>/<objeto>.<ext>` y corresponder al SKU del producto. Una lista vacía bloquea las activaciones. La lista representa referencias públicas revisadas por el operador y queda fuera del frontend. La aplicación todavía carece de un flujo para cargar, asociar o aprobar imágenes. Los ocho productos recuperados siguen en edición.
- Las operaciones de escritura comparten una transacción. Las ediciones bloquean la fila, comparan una versión opaca basada en el `xmin` de PostgreSQL y devuelven 409 si el formulario está obsoleto. La versión sirve para la edición interactiva dentro de una misma base. Después de una restauración se requiere recargar la ficha. Un bloqueo consultivo por nombre o SKU serializa las altas y cambios equivalentes a través de la API. Las restricciones PostgreSQL preservan la unicidad exacta y las referencias. Las escrituras SQL externas solo quedan sujetas a las restricciones actuales del esquema.
- **Repository.** `admin.repository.js` concentra las proyecciones y las consultas parametrizadas. La lista cerrada de ordenamientos determina los fragmentos SQL y la conexión se inyecta. La combinación de una transacción y el repositorio acota el acceso a datos.
- **Adapter.** `admin.adapter.js` transforma las filas a DTO de producto y categoría. Oculta referencias internas y metadatos de importación. El cliente React usa un adaptador HTTP sobre el cliente autenticado compartido.
- **SOLID.** Rutas y middleware controlan HTTP y acceso, el controlador traduce la petición, Zod valida y el servicio aplica reglas de dominio. El servicio recibe el repositorio y la conexión, lo que permite probarlo con un destino aislado. La tabla de transiciones expresa las reglas actuales de State. Incorporar clases por estado tendría sentido si los estados adquirieran acciones y responsabilidades propias.

## Integración posterior con Firebase Storage

Propuesta sujeta a aprobación, sin cambios de IAM ni de reglas en esta fase.

1. Express verifica al administrador activo y valida una solicitud de carga vinculada al ID y SKU. Genera en el servidor una ruta provisional `catalogo-staging/<idProducto>/<uuid>` y entrega una autorización de corta duración para cargar un único objeto. El bucket y la clave se calculan en el servidor. Si se usan URLs firmadas de Cloud Storage, limita el método y la duración, evita que se registren en trazas y trata la URL como credencial temporal.
2. Acepta JPEG, PNG y WebP con un máximo inicial de 5 MiB y hasta 4096 píxeles por lado. Verifica tamaño real, MIME declarado y firma del archivo. Decodifica y vuelve a generar la imagen para controlar contenido y metadatos. Conserva una autorización de uso identificable antes de aprobarla.
3. Una confirmación idempotente verifica que existe el objeto esperado, su generación, tamaño y contenido. Tras aprobarlo, copia la versión inmutable a `catalogo/<SKU>/<uuid>.<ext>` y vincula referencia y orden en PostgreSQL mediante una transacción autorizada. La publicación puede proceder después de que la referencia aprobada sea legible en el canal público acordado.
4. Reintenta confirmaciones sobre el mismo objeto. Caduca las cargas parciales. Si Storage confirma una copia pero PostgreSQL revierte, marca o limpia el objeto huérfano tras comprobar que otra transacción no lo vinculó. Si falla Storage, conserva la galería anterior. Usa identidades de servicio y permisos de bucket dedicados en esa fase.

[URLs firmadas de Cloud Storage](https://docs.cloud.google.com/storage/docs/access-control/signed-urls) · [Validación en reglas de Firebase Storage](https://firebase.google.com/docs/storage/security/rules-conditions)

## Verificación local

En el entorno habitual, reinicia Express con Node.js 22 desde `ecommerce-backend` con `npm start`. En `ecommerce-frontend` ejecuta `npm ci` y, si Express usa el puerto 3000, abre Vite con:

```sh
VITE_API_URL=http://127.0.0.1:3000/api/v1 npm run dev -- --host localhost --strictPort
```

Visita `http://localhost:5173/admin` y autentícate con la cuenta administradora ya habilitada. En `unishop_dev`, verifica solo el listado, los filtros y la consulta de fichas. En Estado → En edición deben aparecer los ocho productos recuperados. `/admin-fb` debe llevar al mismo panel. Las pruebas manuales de guardado y transiciones requieren una base descartable o una autorización posterior.

La suite `node --test test/admin/*.test.js` exige Firebase Auth Emulator local con un proyecto `demo-*`, PostgreSQL de loopback en un puerto distinto de 5432, la base descartable `unishop_admin_test` y los roles `unishop_admin_test_owner` y `unishop_admin_test_app`. Instala 001, 002, catálogos y permisos de aplicación. Proporciona las dos conexiones mediante `UNISHOP_ADMIN_TEST_OWNER_URL` y `UNISHOP_ADMIN_TEST_DATABASE_URL` sin guardar credenciales en Git. Las pruebas crean sus propias cuentas, categorías y productos sintéticos.
