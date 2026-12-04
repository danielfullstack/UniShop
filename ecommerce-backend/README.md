# UniShop V2 · Backend

Base HTTP de UniShop para Node.js 22 y PostgreSQL. Express construye la aplicación en `src/app.js`. `src/server.js` valida la configuración, abre el puerto y controla el cierre. Las rutas reciben el acceso a PostgreSQL por inyección de dependencias. Los errores públicos usan respuestas JSON y los registros emiten solo eventos controlados.

**Vigencia:** las secciones de fases anteriores al final de este archivo son notas históricas. La guía actual de operación y producción está en [`../docs/production/README.md`](../docs/production/README.md). PostgreSQL es la fuente comercial; Firebase Authentication y Firebase Storage se conservan. Firebase Admin verifica la identidad; PostgreSQL decide perfil, estado y rol. El código de aplicación no importa Firestore; el paquete Firebase conserva módulos Firestore como dependencias transitivas. El lector de Firestore se retiró del script histórico de importación. La cadena operativa termina en la migración 010; la 011 de recibos está en propuestas y no se aplicó. El arranque no ejecuta migraciones.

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

### Archivo histórico de Firestore

La consola confirmó que la base `(default)` estaba vacía y el propietario retiró los permisos temporales de Google Cloud y el ADC. No se vuelve a consultar Firestore. El código de producción no importa Firestore; el lector directo también se retiró de `scripts/catalogo/migrate.js`, que ahora sólo procesa snapshots JSON previamente guardados. Los scripts de inventario de catálogo y la propuesta 003 se conservan únicamente como archivo histórico, fuera de la cadena de instalación. No uses estos datos como fuente comercial ni repitas la configuración IAM anterior.

La importación actual de productos se realiza desde **Administración → Productos → Importar**, mediante CSV o XLSX. Acepta hasta 50 filas, valida en el backend, muestra los rechazos por fila y crea productos en `EN_EDICION`; las imágenes se cargan después mediante la galería segura. Consulta la [guía de importación](../docs/production/importacion-productos.md).

### Propuesta 003 archivada

[`database/proposals/003_productos_firestore_id.sql`](database/proposals/003_productos_firestore_id.sql) conserva el DDL histórico. Su estado es **no aprobada para despliegue**. Se conserva fuera del directorio de migraciones. La propuesta documenta una columna y restricción única de identificador, con `COLLATE "C"` para distinguir mayúsculas. UniShop continúa instalándose con 001 y 002. La Fase 3B.6 recuperó el catálogo original sin este campo.

### Separación de datos comerciales para el futuro despliegue

No se borra ni se altera `unishop_dev`. La consulta de Fase 9 encontró 16 pedidos: 6 marcados explícitamente como simulados y 10 que requieren clasificación manual. Los 14 pagos usan métodos simulados, con 12 aprobados, uno pendiente y uno rechazado. Siete de 15 movimientos tienen motivos que parecen sintéticos; deben vincularse a pedidos/productos antes de cualquier conciliación. No se clasifican productos por SKU solamente. El corte futuro debe partir de un respaldo restaurado, usar una lista de IDs aprobada por el propietario y preservar el producto, imágenes, inventario, cliente administrador y contenido comercial que confirme como real.

### Arquitectura actual

La fuente comercial actual es PostgreSQL. React consume los servicios Express; Firebase Authentication verifica identidad y Firebase Storage conserva las imágenes. La autorización administrativa confirma el perfil activo y el rol `ADMINISTRADOR` en PostgreSQL. No hay fallback comercial a Firestore. La evidencia de patrones y SOLID está en [`../docs/production/patrones-solid.md`](../docs/production/patrones-solid.md); el despliegue y la separación para Neon están en [`../docs/production/README.md`](../docs/production/README.md).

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

### Registro histórico de migración comercial desde Firestore

Este procedimiento correspondió a las fases 3B y 3C y quedó supersedido. La base `(default)` de Firestore se verificó vacía y los permisos temporales se retiraron; no vuelvas a configurar acceso ni ejecutes los pasos archivados. No hay escritura ni lectura comercial de Firestore en el frontend/backend activo. Los snapshots JSON legacy se procesan sólo mediante un archivo local; la migración 003 sigue fuera de la cadena de despliegue. La importación vigente está en Productos y acepta CSV/XLSX.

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
