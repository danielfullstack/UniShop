# Administración del catálogo · Fase 4A

La interfaz principal es `/admin`. Incluye productos, importación masiva, categorías, inventario, pedidos/pagos, clientes, cupones, CMS comercial, notificaciones, roles de consulta, dashboard e informes. `/admin-fb` redirige al panel unificado. Todas las rutas administrativas vuelven a verificar Firebase, cuenta activa y rol `ADMINISTRADOR` en PostgreSQL.

La importación Excel/CSV crea productos en `EN_EDICION`, no sobrescribe SKU y registra stock inicial como movimiento de inventario. Formato, límites y flujo: [`docs/production/importacion-productos.md`](../../../../docs/production/importacion-productos.md).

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
- La publicación exige una imagen principal gestionada, ligada al ID del producto, que exista en la generación registrada de Storage y tenga una atestación válida del backend. El flujo de la Fase 4B reemplaza la lista manual de referencias. Los ocho productos originales conservan su estado en edición.
- Las operaciones de escritura comparten una transacción. Las ediciones bloquean la fila, comparan una versión opaca basada en el `xmin` de PostgreSQL y devuelven 409 si el formulario está obsoleto. La versión sirve para la edición interactiva dentro de una misma base. Después de una restauración se requiere recargar la ficha. Un bloqueo consultivo por nombre o SKU serializa las altas y cambios equivalentes a través de la API. Las restricciones PostgreSQL preservan la unicidad exacta y las referencias. Las escrituras SQL externas solo quedan sujetas a las restricciones actuales del esquema.
- **Repository.** `admin.repository.js` concentra las proyecciones y las consultas parametrizadas. La lista cerrada de ordenamientos determina los fragmentos SQL y la conexión se inyecta. La combinación de una transacción y el repositorio acota el acceso a datos.
- **Adapter.** `admin.adapter.js` transforma las filas a DTO de producto y categoría. Oculta referencias internas y metadatos de importación. El cliente React usa un adaptador HTTP sobre el cliente autenticado compartido.
- **SOLID.** Rutas y middleware controlan HTTP y acceso, el controlador traduce la petición, Zod valida y el servicio aplica reglas de dominio. El servicio recibe el repositorio y la conexión, lo que permite probarlo con un destino aislado. La tabla de transiciones expresa las reglas actuales de State. Incorporar clases por estado tendría sentido si los estados adquirieran acciones y responsabilidades propias.

## Galería de productos

Consulta [la arquitectura, el contrato y las instrucciones de Storage](../imagenes/README.md). Esta integración está deshabilitada hasta configurar el bucket y su clave de validación.

## Verificación local

En el entorno habitual, reinicia Express con Node.js 22 desde `ecommerce-backend` con `npm start`. En `ecommerce-frontend` ejecuta `npm ci` y, si Express usa el puerto 3000, abre Vite con:

```sh
VITE_API_URL=http://127.0.0.1:3000/api/v1 npm run dev -- --host localhost --strictPort
```

Visita `http://localhost:5173/admin` y autentícate con la cuenta administradora ya habilitada. En `unishop_dev`, verifica solo el listado, los filtros y la consulta de fichas. En Estado → En edición deben aparecer los ocho productos recuperados. `/admin-fb` debe llevar al mismo panel. Las pruebas manuales de guardado y transiciones requieren una base descartable o una autorización posterior.

La suite `node --test test/admin/*.test.js` exige Firebase Auth Emulator local con un proyecto `demo-*`, PostgreSQL de loopback en un puerto distinto de 5432, la base descartable `unishop_admin_test` y los roles `unishop_admin_test_owner` y `unishop_admin_test_app`. Instala 001, 002, catálogos y permisos de aplicación. Proporciona las dos conexiones mediante `UNISHOP_ADMIN_TEST_OWNER_URL` y `UNISHOP_ADMIN_TEST_DATABASE_URL` sin guardar credenciales en Git. Las pruebas crean sus propias cuentas, categorías y productos sintéticos.
