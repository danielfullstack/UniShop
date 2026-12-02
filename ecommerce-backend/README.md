# UniShop V2 · Backend

Base HTTP de UniShop para Node.js 22 y PostgreSQL. Express construye la aplicación en `src/app.js`. `src/server.js` valida la configuración, abre el puerto y controla el cierre. Las rutas reciben el acceso a PostgreSQL por inyección de dependencias. Los errores públicos usan respuestas JSON y los registros emiten solo eventos controlados.

PostgreSQL será la fuente de verdad comercial. Firebase Authentication y Firebase Storage se conservan. Firebase Admin verifica la identidad y PostgreSQL aporta el perfil, el estado de cuenta y el rol. React ya consume los servicios de autenticación y perfil. Su catálogo PostgreSQL sigue siendo experimental y las escrituras comerciales legadas de Firestore siguen pendientes de sustitución. El arranque no ejecuta migraciones.

## Desarrollo local

Requiere Node.js 22.16 o posterior de la serie 22, npm y la base `unishop_dev`. Desde esta carpeta:

```sh
npm ci
test -e .env || (umask 077; cp .env.example .env)
chmod 600 .env
```

Abre `.env` en tu editor. Completa `DB_PASSWORD` con la contraseña de `unishop_dev_app` y guárdala localmente. El archivo de ejemplo deja ese campo vacío. Usa comillas en el archivo si la contraseña contiene caracteres como `#`. El frontend usa `http://localhost:5173`; cambia `CORS_ORIGIN` si lo abres desde otro origen, incluido `http://127.0.0.1:5173`. CORS limita qué orígenes pueden leer las respuestas desde un navegador. La futura autorización deberá comprobarse en el servidor.

```sh
npm start
curl -i http://127.0.0.1:3000/api/v1/health
curl -i http://127.0.0.1:3000/api/v1/health/ready
```

Para comprobar las credenciales en PostgreSQL con una consulta de solo lectura, ejecuta lo siguiente e introduce la contraseña en el diálogo local de `psql`.

```sh
psql -X -W -h 127.0.0.1 -p 5432 -U unishop_dev_app -d unishop_dev \
  -v ON_ERROR_STOP=1 -c 'SELECT 1;'
```

## Conexión de producción prevista

En producción, el servicio exige `NODE_ENV=production`, `DATABASE_URL` y un `CORS_ORIGIN` HTTPS. Inyecta `DATABASE_URL` mediante los secretos del alojamiento del backend. El frontend solo recibirá la URL pública de la API. Las variables `VITE_*` son visibles en el navegador.

- Para solicitudes del backend, usa la URL del endpoint agrupado de Neon, cuyo hostname incluye `-pooler`. La URL tiene prioridad sobre las variables `DB_*` de conexión. `DB_POOL_MAX` sigue configurando el máximo por proceso.
- Se aceptan las opciones de URL `sslmode=require` o `sslmode=verify-full` y `channel_binding=require`. El backend verifica el certificado y el hostname mediante TLS 1.2 o superior y habilita SCRAM con channel binding cuando el servidor lo ofrece. La opción de pg habilita la negociación, sin imponer por sí misma que el servidor ofrezca SCRAM-SHA-256-PLUS.
- Las conexiones remotas requieren TLS. La configuración por campos sin URL se limita a loopback y desarrollo o pruebas. El backend rechaza la base `unishop` y el usuario `postgres`.
- El pool inicia con un máximo de cinco conexiones por proceso, tres segundos de espera para adquirir o conectar, cinco segundos de espera del cliente para consultas y quince segundos de inactividad. Ajusta el presupuesto total según el número de réplicas en el despliegue.
- Mantén cada transacción en un único cliente mediante `withTransaction`. Pasa valores con parámetros `$1`, `$2`. Para tareas posteriores que necesiten estado de sesión o migraciones, usa el endpoint directo y credenciales de administración separadas del servicio.

Referencias de conexión [Neon y seguridad de PostgreSQL](https://neon.com/blog/postgres-needs-better-connection-security-defaults) y [TLS en node-postgres](https://node-postgres.com/features/ssl).

## API inicial

| Método y ruta | Devuelve |
| --- | --- |
| `GET /api/v1/health` | HTTP 200 y `{"data":{"status":"ok"}}` cuando Express responde. |
| `GET /api/v1/health/ready` | HTTP 200 y `{"data":{"status":"ready"}}` si funciona `SELECT 1`. HTTP 503 y un mensaje genérico si PostgreSQL falla. |

El cuerpo JSON admite hasta 32 KiB. Rutas desconocidas devuelven 404. Los errores de formato y tamaño devuelven 400 o 413. Las respuestas públicas omiten diagnósticos del driver. El proceso atiende SIGINT y SIGTERM, deja de aceptar conexiones HTTP y drena el pool.

## Autenticación y perfiles

Las tres rutas reciben un ID token de Firebase mediante `Authorization: Bearer <ID_TOKEN>`. Firebase Admin verifica su firma, expiración y proyecto en ejecución real. Cada solicitud protegida también consulta a Firebase para comprobar revocación y cuentas deshabilitadas mediante `verifyIdToken(token, true)`. Una caída o una configuración insuficiente de Firebase cierra el acceso con HTTP 503. PostgreSQL decide el estado y el rol comercial en cada solicitud que resuelve el perfil. Los roles de autorización no se toman de Firebase, React ni del cuerpo de la solicitud.

| Método y ruta | Entrada JSON | Respuesta |
| --- | --- | --- |
| `POST /api/v1/auth/sync` | Opcional, `{"nombre_completo":"Nombre Apellido"}`. Si falta, el alta usa el nombre del token. | HTTP 201 en el primer alta, 200 para un perfil existente del mismo UID. |
| `GET /api/v1/auth/me` | Ninguna. | HTTP 200 con el perfil activo identificado por el UID del token. |
| `PATCH /api/v1/users/me` | `{"nombre_completo":"Nombre nuevo","telefono":"+511234567"}`. Incluye al menos un campo. Usa `null` para borrar el teléfono. | HTTP 200 con el perfil actualizado. |

Ejemplo de respuesta de perfil:

```json
{
  "data": {
    "id_usuario": 42,
    "nombre_completo": "Nombre Apellido",
    "email": "cliente@example.invalid",
    "telefono": null,
    "estado": true,
    "rol": "CLIENTE",
    "fecha_registro": "2026-11-30T15:00:00.000Z",
    "fecha_actualizacion": "2026-11-30T15:00:00.000Z"
  }
}
```

El alta usa UID y correo verificado del token. Normaliza el correo y toma el rol CLIENTE del valor predeterminado de PostgreSQL. Las sincronizaciones repetidas conservan el perfil existente. Un correo ya asociado a otro UID nunca vincula las cuentas. El cambio de correo se gestionará por separado incluso cuando Firebase ya haya validado el correo nuevo. PATCH admite únicamente nombre y teléfono. Los otros campos, incluidos UID, correo, rol y estado, se rechazan.

| HTTP | Código y situación |
| --- | --- |
| 400 | `INVALID_PROFILE` para campos desconocidos, protegidos o inválidos. |
| 401 | `AUTH_REQUIRED`, `INVALID_TOKEN`, `TOKEN_EXPIRED` o `TOKEN_REVOKED`. |
| 403 | `ACCOUNT_DISABLED`, `PROFILE_REQUIRED`, `VERIFIED_EMAIL_REQUIRED` o `FORBIDDEN`. |
| 409 | `EMAIL_CONFLICT` para otro UID con el mismo correo, o `EMAIL_CHANGE_REQUIRED` si el correo cambió. |
| 422 | `NAME_REQUIRED` cuando el alta no dispone de un nombre válido. |
| 503 | `AUTH_UNAVAILABLE` cuando falta la configuración o no se puede verificar la identidad. |

Los errores usan el formato `{"error":{"code":"TOKEN_EXPIRED","message":"Token de autenticación no válido."}}`. Los cuerpos y registros del backend omiten tokens y diagnósticos del SDK. El middleware permite exigir un rol o validar titularidad en rutas futuras. Esta fase solo publica las tres rutas del cuadro.

### Firebase real y ADC

1. En **Firebase Console → Configuración del proyecto → General**, copia el **ID del proyecto** donde ya funciona Authentication. Añádelo al `.env` privado del backend como `FIREBASE_PROJECT_ID`.
2. En un alojamiento con identidad de servicio, vincula una cuenta dedicada al backend y usa Application Default Credentials (ADC). En **Google Cloud Console → IAM y administración → IAM**, concédele acceso de lectura a Firebase Authentication en el proyecto. **Firebase Authentication Viewer** es el rol predefinido de lectura que incluye `firebaseauth.users.get`.
3. Para una prueba local fuera de Google Cloud, si la política de la organización permite claves, ve a **Google Cloud Console → IAM y administración → Cuentas de servicio**, selecciona esa cuenta dedicada y abre **Claves → Agregar clave → Crear clave nueva → JSON**. Guarda el archivo fuera del repositorio, con permisos 600. Configura `GOOGLE_APPLICATION_CREDENTIALS` con la **ruta absoluta** a ese archivo en el entorno privado del backend. Mantén también `FIREBASE_PROJECT_ID`.
4. Deja `FIREBASE_AUTH_EMULATOR_HOST` sin definir para Firebase real. Solo se admite en `NODE_ENV=test`, con un proyecto `demo-*` y una dirección de loopback. En desarrollo sin proyecto configurado, los endpoints de salud siguen disponibles y las peticiones protegidas con un token devuelven 503.

[Configuración de ADC](https://firebase.google.com/docs/admin/setup) · [Permisos de Firebase Authentication](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaseauth) · [Revocación de sesiones](https://firebase.google.com/docs/auth/admin/manage-sessions)

### Primer administrador

Tras recibir autorización para la promoción, identifica la cuenta auténtica y activa en **Firebase Console → Authentication → Usuarios**. Comprueba su correo verificado con la persona responsable y copia su **UID**. La cuenta debe tener antes un perfil sincronizado en `unishop_dev`. Un operador con permisos administrativos en PostgreSQL debe ejecutar esta operación conectándose explícitamente a `unishop_dev`, nunca con `unishop_dev_app`. Revisa que la primera consulta muestre el único perfil esperado. Si el `UPDATE` no devuelve exactamente una fila, ejecuta `ROLLBACK;`. Si devuelve la fila esperada, confirma con `COMMIT;`.

```sql
\prompt 'UID de Firebase comprobado: ' target_uid
BEGIN;
SELECT u.id_usuario, u.nombre_completo, u.estado, r.nombre AS rol
FROM public.usuarios AS u JOIN public.roles AS r USING (id_rol)
WHERE current_database() = 'unishop_dev' AND u.firebase_uid = :'target_uid'
FOR UPDATE OF u;

UPDATE public.usuarios AS u
SET id_rol = (SELECT id_rol FROM public.roles WHERE nombre = 'ADMINISTRADOR')
WHERE current_database() = 'unishop_dev' AND u.firebase_uid = :'target_uid' AND u.estado
  AND u.id_rol = (SELECT id_rol FROM public.roles WHERE nombre = 'CLIENTE')
RETURNING u.id_usuario;
```

Esta fase conserva los permisos de `unishop_dev_app`. La comprobación del rol en la próxima petición usa PostgreSQL y refleja el cambio de inmediato.

### Comprobación manual e integración posterior con React

Una vez configuradas las credenciales, ejecuta `npm start` desde el backend. Usa una cuenta de pruebas ya existente de Firebase con correo verificado. El SDK cliente obtiene el token con `await auth.currentUser.getIdToken()`. En la futura integración de React, envíalo en la cabecera `Authorization`; deja al SDK renovar el token y mantén las credenciales del servidor fuera del bundle.

Para una prueba local, pega el token únicamente en la entrada silenciosa de tu terminal. Primero prueba la lectura. Si devuelve `PROFILE_REQUIRED`, ejecuta la línea de sincronización únicamente si quieres crear el perfil de esa cuenta de pruebas en `unishop_dev`.

```bash
read -rsp 'ID token de Firebase: ' ID_TOKEN
printf '\n'
printf 'header = "Authorization: Bearer %s"\n' "$ID_TOKEN" |
  curl -sS -i --config - http://127.0.0.1:3000/api/v1/auth/me
# Alta opcional de la cuenta de pruebas:
# printf 'header = "Authorization: Bearer %s"\n' "$ID_TOKEN" |
#   curl -sS -i --config - -H 'Content-Type: application/json' \
#     --data '{"nombre_completo":"Cuenta de prueba"}' http://127.0.0.1:3000/api/v1/auth/sync
unset ID_TOKEN
```

## Pruebas

```sh
npm test
npm audit
npm audit --omit=dev
```

La prueba de integración requiere una instancia local aislada con una base descartable nombrada `unishop_backend_test` y un usuario de pruebas sin privilegios administrativos. Proporciona su URL mediante `UNISHOP_TEST_DATABASE_URL` y ejecuta `npm run test:integration`. Para cargar la variable desde un archivo local privado, puedes usar `node --env-file=.env.test --test test/integration/*.test.js`. Las pruebas comprueban `COMMIT` y `ROLLBACK` mediante notificaciones transaccionales de PostgreSQL, sin crear tablas. Usa una conexión directa para esta prueba de sesión.

La suite de autenticación usa un Firebase Auth Emulator local con `NODE_ENV=test`, `FIREBASE_PROJECT_ID=demo-unishop-auth` y `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` (o el puerto configurado para el emulador). Prepara la base descartable local `unishop_auth_test` con los roles `unishop_auth_test_owner` y `unishop_auth_test_app`. Instala ahí las migraciones 001 y 002, los catálogos y los permisos para ese rol, con el orden descrito en `database/README.md`. Proporciona las URLs de ambos roles como `UNISHOP_AUTH_TEST_OWNER_URL` y `UNISHOP_AUTH_TEST_DATABASE_URL`, respectivamente, y ejecuta `npm run test:auth`. El rol administrativo de pruebas opera únicamente sobre usuarios sintéticos. El emulador emite JWT sin firma, por lo que estas pruebas no acreditan la validación criptográfica de tokens reales.

## Organización y patrones

- `config/` valida las variables y traduce la URL a opciones de node-postgres.
- `db/` crea el pool y encapsula el ciclo de vida de una transacción.
- `routes/` y `middleware/` definen HTTP, autenticación, resolución del usuario, roles, titularidad y manejo de errores.
- `integrations/` adapta Firebase Admin al contrato de identidad del backend.
- `modules/usuarios/` separa rutas, controlador, servicio, validación y Repository de PostgreSQL.
- `test/` separa las pruebas unitarias y HTTP de la integración con PostgreSQL.

Esta fase aplica separación por responsabilidades, funciones de construcción e inyección de dependencias. El adaptador de configuración traduce variables de entorno al formato del driver. El módulo de usuarios implementa Repository, Adapter de Firebase y separación entre transporte, reglas y almacenamiento. Facade, Factory Method, Strategy, State y Observer se reservan para casos de uso que los necesiten.

## Catálogo público PostgreSQL

El catálogo usa el esquema PostgreSQL existente. Las consultas públicas incluyen solo productos cuyo estado es `ACTIVO`. También devuelven productos activos agotados si no se aplica un filtro de disponibilidad. Los productos en edición o inactivos reciben 404 en el detalle. Las respuestas no incluyen el ID legado, el estado interno ni el umbral de inventario.

| Ruta | Consulta | Respuesta |
| --- | --- | --- |
| `GET /api/v1/productos` | `q` por nombre, marca, SKU o categoría, `categoria` por ID, `precioMin`, `precioMax`, `disponibilidad=disponible\|agotado`, `orden=recientes\|precio_asc\|precio_desc\|nombre`, `pagina`, `limite` y `etiqueta` repetible. | HTTP 200 con `data` y `meta`. Límite predeterminado 24, máximo 100. |
| `GET /api/v1/productos/:id` | ID entero de PostgreSQL. | HTTP 200 con `data`, o 404 si no está publicado o no existe. |
| `GET /api/v1/categorias` | Ninguna. | HTTP 200 con `{"data":[{"id":1,"nombre":"Teclados"}]}`. |

Ejemplo de consulta pública:

```sh
curl 'http://127.0.0.1:3000/api/v1/productos?q=teclado&categoria=1&precioMax=120.50&disponibilidad=disponible&orden=precio_asc&pagina=1&limite=24'
```

Ejemplo de respuesta paginada:

```json
{
  "data": [{
    "id": "25",
    "nombre": "Teclado de prueba",
    "sku": "DEMO-01",
    "marca": "UniShop",
    "descripcion": "Cable USB",
    "caracteristicas": "",
    "precio": 19.9,
    "stock": 7,
    "categoria": "Teclados",
    "categoriaId": 1,
    "imagen": "https://catalogo.example.invalid/p1.svg",
    "imagenes": ["https://catalogo.example.invalid/p1.svg"],
    "etiquetas": ["Oferta"],
    "especificacionesTecnicas": {"cable": "USB", "etiquetas": ["Oferta"]},
    "fechaCreacion": "2026-12-01T10:00:00.000Z"
  }],
  "meta": {"pagina": 1, "limite": 24, "total": 1, "paginas": 1}
}
```

Los parámetros inválidos producen HTTP 400 con `INVALID_CATALOG_QUERY`. Una caída de PostgreSQL produce HTTP 503 con `CATALOG_UNAVAILABLE` y sin detalles internos. La galería se ordena por `imagenes_producto.orden`; el listado usa una sola consulta SQL para calcular el total y devolver la página con su categoría e imágenes. El Repository usa parámetros para los valores y una lista cerrada de cláusulas para el ordenamiento.

### Archivo del inventario de Firestore

El inventario de la fase anterior se conserva como referencia histórica. La base de Firestore estaba vacía y los permisos temporales se retiraron. El procedimiento archivado de esta sección y la propuesta 003 quedan fuera del despliegue. El catálogo original se recuperó desde Git según el procedimiento de la sección correspondiente.

- `productos` ya tiene SKU único, identidad PostgreSQL, categoría, estado, inventario, descripción y JSONB para especificaciones. El flujo Firestore existente no siempre captura SKU o marca. El inventario rechaza SKU faltantes y detecta duplicados después de normalizar espacios y mayúsculas. Identifica precios y stock ausentes o inválidos. Las categorías se resuelven contra `categorias`, con normalización de tildes, espacios y mayúsculas. Un nombre desconocido o ambiguo queda pendiente de corrección. La marca es opcional.
- La migración 003 agrega `productos.firestore_id text COLLATE "C" UNIQUE`. Admite NULL en los 24 productos ficticios y cualquier otro producto nativo. Un ID persistido en la fila permite conservar la correspondencia dentro de la misma transacción que el producto y su galería. Un mapa externo serviría como informe de migración, pero requiere coordinar copias, recuperación y escrituras con PostgreSQL. Se reserva la columna para la colección `productos` de un solo proyecto fuente. Cualquier origen adicional requeriría revisar esa clave.
- El importador compara por `firestore_id` y detecta colisiones de SKU, incluso contra una fila sin ID legado. Nunca vincula por nombre. Las primeras altas entran como `EN_EDICION`; las repeticiones idénticas devuelven la misma clave. Si cambian precio, stock, texto o galería de una fila vinculada, se informa `requiere_revision` y se conserva la fila. La herramienta no modifica el inventario ni publica productos vinculados en una segunda ejecución.
- Los precios de dos decimales se conservan sin redondeo implícito; se aceptan decimal con punto o coma y prefijo `S/`. Admite imágenes HTTPS y referencias `gs://` sin copiar archivos. Coloca primero la imagen principal y elimina duplicados conservando el orden. El adaptador web convierte `gs://` en una URL de descarga sin fabricar un token. Una imagen privada seguirá necesitando una URL autorizada. Revisa las especificaciones y las imágenes antes de publicar.
- `productos_relacionados` y `tipos_relacion_producto` ya representan relaciones tipadas entre IDs PostgreSQL. El importador no inventa relaciones ni tipos; si el inventario real revela recomendaciones explícitas, se revisarán una vez aprobado el mapa de ambos extremos.
- Los índices B-tree existentes cubren categoría, estado y precio. La clave única `(id_producto, orden)` ya sirve para la galería. El índice GIN existente cubre especificaciones, aunque el filtro de etiquetas por expansión de JSON no lo aprovecha directamente. La búsqueda por subcadena no usa un B-tree convencional. Revisa planes y volúmenes después del inventario antes de proponer índices de texto o compuestos.

### Preparar el inventario sin escritura

El modo predeterminado es solo lectura. Con archivo se acepta `{"projectId":"demo-unishop-catalog","documents":[{"id":"doc-01","data":{"sku":"DEMO-01","nombre":"Ejemplo","categoria":"Teclados","precio":"19,90","stock":7}}]}`.

```sh
node scripts/catalogo/migrate.js --input /ruta/privada/productos.json --dry-run
```

Sin conexión PostgreSQL, valida los datos de origen y marca candidatos como `pendiente_destino`. Con `CATALOG_MIGRATION_DATABASE_URL` compara el catálogo de categorías y los SKU en una transacción de solo lectura. La columna 003 es opcional para el dry-run. El informe incluye el ID origen, estado, motivos y, cuando existe vínculo, el ID PostgreSQL. Excluye los datos del documento y las URLs de imágenes.

Para leer Firestore en `unishop-7be49` sin emitir una clave privada permanente:

1. En **Google Cloud Console → IAM y administración → Cuentas de servicio**, crea una identidad dedicada, por ejemplo `unishop-catalog-inventory`, dentro de `unishop-7be49`. Omite los roles amplios del asistente y la creación de claves. Deja intacta la cuenta `unishop-backend`.
2. En **IAM y administración → Roles → Crear rol**, crea el rol personalizado de inventario con `datastore.entities.get` y `datastore.entities.list`. Son los permisos documentados para `RunQuery`. En **IAM → Conceder acceso**, asigna ese rol a la cuenta temporal. Agrega una condición de caducidad y, en el editor de condiciones, limita el recurso con `resource.name == "projects/unishop-7be49/databases/(default)"`. Combina ambas expresiones con `&&`. El alcance IAM es la base de datos; el importador consulta exclusivamente la colección `productos`.
3. En **Cuentas de servicio → unishop-catalog-inventory → Permisos**, concede **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`) a tu identidad de operador solo sobre esa cuenta de servicio, con caducidad. Si **IAM Service Account Credentials API** está deshabilitada, solicita a un administrador que la habilite para este uso.
4. Con Google Cloud CLI disponible, usa una configuración efímera fuera del repositorio. Ejecuta esto desde `ecommerce-backend`, ajustando el correo si elegiste otro nombre de cuenta.

```sh
umask 077
adc_dir=$(mktemp -d)
snapshot_dir=$(mktemp -d)
CLOUDSDK_CONFIG="$adc_dir" gcloud auth application-default login \
  --impersonate-service-account=unishop-catalog-inventory@unishop-7be49.iam.gserviceaccount.com
env -u FIRESTORE_EMULATOR_HOST CATALOG_FIRESTORE_PROJECT=unishop-7be49 \
  GOOGLE_APPLICATION_CREDENTIALS="$adc_dir/application_default_credentials.json" \
  node scripts/catalogo/migrate.js --firestore --dry-run --snapshot-out "$snapshot_dir/productos.json"
env -u CATALOG_MIGRATION_DATABASE_URL node --env-file=.env scripts/catalogo/migrate.js \
  --input "$snapshot_dir/productos.json" --dry-run --use-local-dev
```

El segundo comando de inventario usa el `.env` existente, exige `unishop_dev` local con `unishop_dev_app` y ejecuta la comparación en una transacción de solo lectura. Los informes resumen estados explícitos o desconocidos, categorías, marcas, SKU faltantes, rangos de precios y stock, presencia de descripciones, especificaciones, etiquetas e imágenes. Cada documento indica motivos de rechazo, normalizaciones previstas, orden y huellas de imagen, categoría normalizada y, cuando corresponda, el ID PostgreSQL y el estado inicial `EN_EDICION`. El informe no imprime URLs de imágenes. Identifica referencias inválidas por formato; la accesibilidad efectiva se comprueba posteriormente desde el navegador o mediante peticiones de lectura limitadas al bucket aprobado.

Al terminar, elimina en IAM la concesión del rol de inventario y la de Token Creator, aunque ya hayan vencido. Deshabilita la cuenta temporal si ya no se necesita. En la misma configuración efímera ejecuta `CLOUDSDK_CONFIG="$adc_dir" gcloud auth application-default revoke` y retira ese directorio local una vez revocadas las credenciales. Conserva solo el snapshot si todavía es necesario. Se guarda fuera de Git con permisos 0600, sin sobrescribir otro archivo y puede contener URLs de descarga privadas.

[Permisos IAM de Firestore](https://docs.cloud.google.com/firestore/native/docs/security/iam) · [Condiciones por base](https://docs.cloud.google.com/firestore/native/docs/manage-databases) · [Suplantación mediante ADC](https://docs.cloud.google.com/docs/authentication/use-service-account-impersonation)

El modo histórico `--apply-test` y la prueba combinada «catálogo e importación en PostgreSQL aislado» se escribieron para un proyecto sintético y una base descartable con 003. Para revisar los casos de inventario, la respuesta 503 y el reporte sin usar la propuesta, ejecuta:

```sh
node --test --test-name-pattern='inventario marca|caída de PostgreSQL|resume el inventario' test/catalogo/*.test.js
```

La suite `node --test test/original/*.test.js` valida además la lectura del catálogo público contra las migraciones operativas 001 y 002.

### Propuesta 003 archivada

[`database/proposals/003_productos_firestore_id.sql`](database/proposals/003_productos_firestore_id.sql) conserva el DDL histórico. Su estado es **no aprobada para despliegue**. Se conserva fuera del directorio de migraciones. La propuesta documenta una columna y restricción única de identificador, con `COLLATE "C"` para distinguir mayúsculas. UniShop continúa instalándose con 001 y 002. La Fase 3B.6 recuperó el catálogo original sin este campo.

### Separación y corte de datos comerciales

- Conserva en `unishop_dev` los 24 productos ficticios y sus pedidos, pagos, usuarios, carritos y alertas asociados durante el desarrollo. Para una futura base limpia de staging o Neon, instala el esquema y catálogos iniciales y omite ambos fixtures. El administrador auténtico deberá sincronizarse por su UID de Firebase en la base nueva y recibir el rol mediante una operación administrativa aprobada. Evita copiar la tabla de usuarios o pedidos completa.
- Antes del corte, revisa colisiones de SKU y la correspondencia entre ID legado, SKU e ID PostgreSQL. Pausa las escrituras comerciales legadas antes del cambio y valida IDs, precios, stock y referencias de Storage autorizadas antes de publicar. Habilita una sola fuente de escritura por operación.
- Traduce IDs de favoritos y carritos solo cuando exista una correspondencia confirmada. Los artículos sin correspondencia quedan a la vista para revisión. Para invitados, pide confirmación al combinar su carrito local con el de la cuenta. Para carritos autenticados, comprueba titularidad en Express, fusiona una sola vez de forma idempotente y vuelve a calcular precio y cantidades con PostgreSQL. Los favoritos pueden importarse como un conjunto de IDs únicos y conservar un aviso por los que falten.
- Mantén los pedidos de `localStorage` como historial simulado de consulta. Si en el futuro se necesita conservarlos centralmente, diseña un archivo histórico claramente separado de los pedidos operativos. No los conviertas automáticamente en pagos aprobados, ingresos ni movimientos de stock.
- Al publicar productos toma el stock base del snapshot aprobado una sola vez. Los movimientos posteriores deberán pasar por servicios de PostgreSQL con transacciones y auditoría. El checkout seguirá sin escrituras PostgreSQL hasta validar concurrencia, idempotencia y consistencia de pedido, pago e inventario.

### Patrones y transición administrativa

`catalogo.routes` expone la interfaz, el controlador valida la consulta y el servicio resuelve publicación y errores. El **Repository** concentra SQL y recibe la conexión mediante inyección. El **Adapter** transforma filas y galerías al DTO usado por tarjetas y detalle de React. Esto aplica separación de responsabilidades e inversión de dependencias; la API pública solo expone lectura. React selecciona su repositorio por configuración de desarrollo.

Para consolidar los paneles existentes, primero valida el inventario, resuelve los rechazos y aprueba la correspondencia. Después, incorpora endpoints administrativos de PostgreSQL protegidos por el rol confirmado. Centraliza edición, publicación y movimientos de stock, preservando Firebase Storage como proveedor de archivos. Migra los IDs de favoritos, carritos y checkout antes de habilitar sus escrituras con PostgreSQL. Sustituye las escrituras Firestore por etapas y retira el panel duplicado tras comprobar paridad y un plan de reversión. Mantén una sola fuente de escritura en cada etapa.

### Diseño del panel administrativo unificado

Este apartado conserva la propuesta de la Fase 3C. Para las operaciones que ya implementa la Fase 4A, consulta el contrato al final de este README.

El panel se plantea como una sola ruta de React que reutiliza pantallas de los paneles actuales. Las operaciones comerciales pasarán por Express y PostgreSQL. Firebase Authentication seguirá verificando la identidad y Firebase Storage almacenará las imágenes. La navegación de React se seguirá basando en el perfil obtenido de la API.

| Entrega propuesta | Operación y controles |
| --- | --- |
| Lectura administrativa | Exponer una API administrativa separada de la pública, con filtros, paginación y estados incluidos `EN_EDICION` e inactivos. Encadenar `authenticate`, `resolveActiveUser` y `requireRole('ADMINISTRADOR')` antes de acceder al repositorio. |
| Edición y publicación | Usar esquemas de entrada con campos permitidos y operaciones separadas para editar y publicar. Validar SKU único, categoría, precio, stock y galería autorizada en el servidor. Usar una versión de fila o fecha de última modificación para detectar cambios concurrentes y responder 409 cuando corresponda. |
| Imágenes | Diseñar una carga autorizada por el backend con ruta por SKU, límites de tamaño y tipos permitidos. Confirmar la existencia del objeto antes de guardar sus metadatos y orden en PostgreSQL. La carga en Storage y la transacción PostgreSQL tienen ciclos separados. Definir limpieza de archivos huérfanos y reintentos antes de activar el flujo. |
| Inventario y pedidos | Registrar el movimiento y actualizar stock en la misma transacción. Validar transiciones de pedidos y separar las operaciones de pagos. Aplicar roles y titularidad a clientes, cupones, alertas y notificaciones según cada operación. |
| Indicadores y exportaciones | Usar las vistas y consultas autorizadas de PostgreSQL. Aplicar el mismo filtro por periodo y la misma autorización a gráficos y archivos PDF, Excel y CSV. Excluir datos ficticios y pedidos locales del entorno de producción. |

Antes de retirar `AdminDashboardFB`, verifica paridad de trabajo, prueba al menos el acceso 401/403/200, la separación entre catálogo público y administrativo, conflictos concurrentes, publicación de un borrador sintético y recuperación tras una carga incompleta. El cambio de ruta y la sustitución de escrituras legadas requieren una aprobación separada.

## Recuperación del catálogo original desde Git

La fuente aprobada es `defaultProducts` de `ecommerce-frontend/src/context/ProductContext.jsx` en `918b605`. El manifiesto versionado `database/catalogo-original/productos-918b605.json` conserva los ocho nombres, los precios en PEN, el stock histórico, las etiquetas, las descripciones con las características, la categoría original, la referencia de imagen y el ID legado. `node scripts/catalogo/recover-original.js` regenera la misma salida. Los SKU propuestos siguen la serie `UNISHOP-ORIG-001` a `UNISHOP-ORIG-008`, independiente de los IDs PostgreSQL. Las marcas, los modelos y las especificaciones ausentes quedan sin asignar.

| SKU propuesto | Categoría destino |
| --- | --- |
| `UNISHOP-ORIG-001` | Computadoras |
| `UNISHOP-ORIG-002` | Audífonos, existente |
| `UNISHOP-ORIG-003` | Celulares |
| `UNISHOP-ORIG-004` | Mouse, existente |
| `UNISHOP-ORIG-005` | Teclados, existente |
| `UNISHOP-ORIG-006` | Monitores |
| `UNISHOP-ORIG-007` | Muebles |
| `UNISHOP-ORIG-008` | Almacenamiento |

`database/catalogo-original/001_categorias_originales.sql` contiene las cinco altas propuestas, separado de los scripts aprobados. Usa una transacción al aplicarlo, mediante `psql -v ON_ERROR_STOP=1 --single-transaction`. Detecta nombres equivalentes por espacios y mayúsculas y no agrega duplicados al repetirse. La herramienta verifica correspondencia inequívoca por categoría. Esta fase conserva las 25 tablas y omite 003.

Ejecuta el dry-run con el archivo local de configuración del backend:

```sh
env -u CATALOG_ORIGINAL_TEST_URL node --env-file=.env scripts/catalogo/migrate-original.js --dry-run
```

El dry-run solo consulta la base local `unishop_dev` con su rol de aplicación, o la base descartable indicada mediante `CATALOG_ORIGINAL_TEST_URL`. `--apply-test` solo permite escritura en `unishop_original_test` con `unishop_original_test_owner`. El modo `--apply-dev` queda reservado a `unishop_dev` local con `unishop_dev_app` después de validar un respaldo completo mediante restauración aislada. El alta de categorías y la carga de productos se ejecutan en una sola transacción; cualquier conflicto o categoría sin resolver impide confirmar el lote. La marca interna de origen en JSONB y el SKU permiten comprobar la pertenencia de una fila sin asociarla por nombre. La API pública omite esa marca. PostgreSQL genera los IDs y el resultado devuelve ID legado, SKU e ID PostgreSQL para las altas confirmadas o repetidas. El importador deja intactas las filas previamente importadas, incluso si un administrador cambió sus precios o stock. Un SKU ocupado por otro origen o un SKU legado movido requiere revisión.

Las URLs originales están en el manifiesto como evidencia histórica. Solo la lista `imagenesAprobadas` se usa para la galería PostgreSQL. Por ahora está vacía. Mantén el producto en `EN_EDICION` hasta verificar la imagen y confirmar precio, stock y datos. Para los enlaces rotos o sin permiso, usa fotografías propias o archivos suministrados por el fabricante con una autorización explícita. Carga únicamente archivos autorizados a Firebase Storage bajo una ruta por SKU y conserva en PostgreSQL su referencia y orden. La disponibilidad HTTP es independiente de la licencia y de la correspondencia con el producto.

### Importación definitiva y retirada comercial de Firestore

1. Con autorización, respalda `unishop_dev` y prueba la restauración en una base aislada. Confirma las 24 filas ficticias, el perfil administrador por UID y los ocho SKU y categorías. Ejecuta el alta de categorías y repite el dry-run antes de cambiar el mecanismo de escritura para habilitar `unishop_dev`.
2. Importa en una transacción autorizada, conserva el mapa generado y comprueba que se preservaron precios, stock, descripción, etiquetas y referencias aprobadas. Repite el dry-run para comprobar que todos quedan reconocidos y que los datos ficticios y el administrador se conservaron. Publica por separado, después de completar las revisiones de producto.
3. Cambia la lectura de `ProductContext` a Express/PostgreSQL y sustituye el observador `onSnapshot` de `FirebaseProductRepository` por recargas controladas de la API. Elimina el adaptador Firestore solo cuando no queden consumidores del formato ni de sus IDs. Revisa carrito, favoritos y cualquier historial local antes de activar el catálogo definitivo.
4. Sustituye las escrituras de `AdminDashboard` y `AdminDashboardFB` por el futuro panel único con autorización PostgreSQL. En el panel principal, reemplaza la importación desde `localStorage["products"]` y la carga manual por un flujo de revisión de SKU que no copie documentos a Firestore. Conserva Firebase Storage para la carga autorizada de imágenes.
5. Mantén el checkout PostgreSQL deshabilitado hasta validar un servicio transaccional de pedidos e inventario. El flujo actual llama a `decrementStocks`, que ejecuta una transacción Firestore. Sustituye también `setStock`, `decrementStock` y las altas, ediciones y bajas del repositorio. Retira `getFirestore` de la inicialización del frontend tras eliminar esas llamadas. Conserva `getAuth` y `getStorage`. El inventario Firestore de la fase anterior queda como herramienta de archivo.
6. Tras el corte, revisa el árbol npm en una rama de pruebas. Los cuatro avisos altos auditados corresponden a gRPC y a la cadena de Firestore de `firebase@12.19.0`. Quitar imports y suscripciones no los elimina del lockfile mientras el paquete `firebase` siga declarando dependencias de Firestore. Evalúa un SDK compatible que deje de traer esa cadena o una versión con el parche de gRPC aceptado por el padre. Valida build, Auth, Storage y `npm audit --omit=dev` antes de sustituir la dependencia.

Las pruebas aisladas de esta recuperación se ejecutan con `node --test test/original/*.test.js`. Exigen una `CATALOG_ORIGINAL_TEST_URL` hacia una instancia local descartable con 001, 002, catálogos, permisos y las cinco categorías del archivo independiente, además de las filas sintéticas de control de la suite. La migración 003 queda fuera.

### Verificación de la Fase 3B.6

Se restauró el respaldo completo en una instancia PostgreSQL 16.15 aislada. Coincidieron el contenido de las 25 tablas, el esquema, los permisos de los objetos y los valores de las 25 secuencias. La carga ensayada con el rol de aplicación fue idempotente. En `unishop_dev` se confirmó una sola transacción con cinco categorías nuevas y ocho productos en `EN_EDICION`.

| Verificación | Resultado |
| --- | --- |
| Recuento | 13 categorías, 32 productos y 24 productos ficticios activos conservados. |
| Integridad | 35 claves foráneas, 10 vistas, 8 triggers y 3 funciones. El administrador activo y las filas de las otras 23 tablas se conservaron. Avanzaron solo las secuencias de categorías y productos. |
| Correspondencia | IDs legados 1 a 8, SKU `UNISHOP-ORIG-001` a `UNISHOP-ORIG-008` e IDs PostgreSQL 25 a 32, respectivamente. |
| Comprobación posterior | Los ocho registros devolvieron `sin_cambios` en el dry-run. `/health/ready` devolvió HTTP 200, el listado público mostró 24 productos y el detalle de cada borrador devolvió HTTP 404. |
| Galería y publicación | Los ocho productos quedaron en edición con la galería vacía, a la espera de referencias autorizadas. |

## Panel administrativo · Fase 4A

El panel unificado gestiona productos y categorías mediante la API de PostgreSQL. Para los contratos, controles de acceso, pruebas locales y el diseño de imágenes, consulta [Administración del catálogo](src/modules/admin/README.md).

## Galería de imágenes · Fase 4B

El panel administrativo carga, previsualiza, ordena y desvincula imágenes mediante Express. Consulta el [diagnóstico de Storage, contrato de la API y procedimiento de prueba](src/modules/imagenes/README.md).

## Inventario administrativo

Consulta el [contrato y las pruebas del módulo](src/modules/inventario/README.md).
