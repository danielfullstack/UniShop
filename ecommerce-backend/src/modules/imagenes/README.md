# Galería de productos · Fase 4B

## Configuración operativa e IAM

El entorno confirmado por el operador usa Blaze, una alerta de S/ 10 y el bucket `unishop-7be49.firebasestorage.app` en `US-CENTRAL1`. La alerta avisa del consumo. Las descargas, las operaciones y la retención pueden generar cargos adicionales.

Express usa ADC con `unishop-backend@unishop-7be49.iam.gserviceaccount.com`. El rol personalizado `unishopStorageOperator` está asignado únicamente al bucket, según la configuración confirmada por el operador. El sondeo de permisos efectivos con esa cuenta devolvió `storage.objects.create`, `storage.objects.get`, `storage.objects.list` y `storage.objects.delete`. Dentro del conjunto consultado también se verificó que carece de `storage.objects.update`, `storage.buckets.get` y `storage.buckets.setIamPolicy`. El permiso de enumerar se aplica al bucket. El backend lo utiliza con el prefijo del producto. El sondeo confirma permisos efectivos del conjunto consultado. La ubicación de la asignación se documenta según la configuración facilitada. [Permisos IAM de Storage](https://cloud.google.com/storage/docs/access-control/iam-permissions) · [Presupuestos de Google Cloud](https://cloud.google.com/billing/docs/how-to/budgets)

El entorno privado de Express configura `IMAGE_STORAGE_BUCKET`, `IMAGE_STORAGE_ATTESTATION_KEY`, `FIREBASE_PROJECT_ID` y ADC. El límite `IMAGE_STORAGE_MAX_PER_PRODUCT` tiene un valor predeterminado de 8. Conserva la clave HMAC privada fuera de Git. Una rotación requiere mantener la capacidad de validar o volver a atestar los objetos existentes.

El archivo [storage.rules](../../../../storage.rules) registra la política de denegación total declarada por el operador, incluidos los prefijos `productos/` y `retiros/`. Los clientes reciben archivos mediante Express. La lectura anónima del archivo real por el endpoint directo de Firebase devolvió 403. Las pruebas del archivo local en Firebase Storage Emulator cubrieron acceso anónimo y autenticado. La lectura del código desplegado por Firebase Rules API devolvió 403, durante la auditoría. El operador confirmó después la coincidencia mediante cotejo manual en Firebase Console. La política del repositorio se preparó sin desplegarla. [Sintaxis de reglas de Firebase Storage](https://firebase.google.com/docs/storage/security/core-syntax)

Para repetir una comprobación de solo lectura, confirma `unishop_dev` y abre una transacción `REPEATABLE READ READ ONLY`. Consulta el producto y las filas de `imagenes_producto` por ID y orden. Con la ADC del backend, enumera únicamente su prefijo y pide los metadatos y el binario de cada generación exacta. Contrasta pertenencia, generación, HMAC, tamaño y SHA-256. Cierra con `ROLLBACK`. Mantén los tokens, referencias completas, firmas y binarios fuera del informe.

## Contrato HTTP

Todas las rutas de admin heredan la autenticación, el perfil activo y el rol `ADMINISTRADOR`. Salvo el archivo de vista previa, las respuestas usan `data`. El prefijo siguiente es `/api/v1/admin/productos/:id/imagenes`.

| Operación | Entrada y resultado |
| --- | --- |
| `GET /` | Galería ordenada, principal, revisión y límite. Las referencias heredadas aparecen identificadas sin publicar su URL en la respuesta administrativa. |
| `POST /` | Cuerpo binario con un `Content-Type` permitido y cabecera `Idempotency-Key` UUID v4. Devuelve 201 al vincular o 200 al repetir la misma carga vinculada. |
| `GET /cargas/:uploadId` | Devuelve `VINCULADA`, `PENDIENTE`, `NO_DISPONIBLE`, `RETIRADA` o `SIN_REGISTRO`. |
| `PATCH /orden` | JSON `{ revision, ids }` con todos los IDs de esa galería en el orden deseado. |
| `PATCH /:imageId/principal` | JSON `{ revision }`. Mueve la imagen al primer lugar. |
| `GET /:imageId/archivo` | Vista previa binaria autorizada del objeto gestionado. |
| `DELETE /:imageId` | JSON `{ revision }`. Desvincula y devuelve la galería. `limpiezaPendiente` indica que la referencia ya se retiró y quedan pasos de limpieza. |
| `GET /reconciliacion` | Dry-run de objetos atestados de ese producto sin referencia, con una hora de margen. Admite el cursor devuelto para recorrer páginas. |
| `DELETE /reconciliacion/:uploadId` | Reintento explícito con JSON `{ generacion }`. Revalida la edad, atestación y referencias. Devuelve `ELIMINADO` o `SIN_ARCHIVO`. |

El catálogo público devuelve para imágenes gestionadas una ruta relativa a la base de API, p. ej. `/productos/25/imagenes/10/archivo`. Express la sirve si el producto sigue activo y la asociación corresponde a ese producto. React resuelve la ruta con `VITE_API_URL`. Las referencias públicas heredadas aptas conservan su formato. Se omiten URLs que contengan credenciales de descarga en su consulta.

Códigos relevantes: 401/403 para sesión o rol, 404 para producto o imagen ajena, 409 para duplicados, límite, estado o revisión obsoleta, 413 para tamaño, 415 para formato, 422 para decodificación o dimensiones y 503 ante indisponibilidad. La publicación falla si Storage no puede confirmar la imagen principal. Desactivar un producto sigue disponible durante esa interrupción.

## Diseño y consistencia

- **Recepción por Express.** Elegida para validar el binario antes de enviarlo al bucket y mantener una sola autorización. Una URL de carga temporal reduciría el tránsito por Express, pero necesitaría aislamiento de archivos provisionales, permisos de firma, una confirmación posterior y otra barrera antes de servirlos. Con archivos de hasta 5 MiB, la ruta binaria limita el cuerpo y conserva la política actual de Firebase Auth.
- **Validación.** Acepta JPEG, PNG y WebP estáticos. Verifica firma, formato declarado, dimensiones máximas de 4096 × 4096, decodificación completa y tamaño final. Sharp limita píxeles y concurrencia, orienta la imagen y vuelve a codificarla sin conservar metadatos de entrada. PNG permanece sin pérdida. JPEG y WebP usan calidad 90. Se deniegan SVG, HTML y otros formatos. El cliente muestra avance indeterminado mientras fetch procesa la carga.
- **Pertenencia.** El nombre canónico es `productos/<id>/<uuid>`. La extensión se omite deliberadamente y el tipo se sirve desde los metadatos verificados. Un único UUID por intento funciona con cualquier formato válido y ningún nombre del navegador se usa como ruta. PostgreSQL guarda `gs://bucket/productos/<id>/<uuid>#generacion`. Se verifica que el ID de la ruta, el bucket, la atestación HMAC emitida por el backend y el checksum nativo correspondan al objeto. La lectura de archivo verifica además SHA-256. [Precondiciones de Cloud Storage](https://cloud.google.com/storage/docs/request-preconditions)
- **Carga y reintento.** Se bloquea la fila del producto antes de confirmar una vinculación o modificar el orden. La creación del objeto exige que no exista esa clave. El mismo UUID con el mismo contenido recupera la asociación y uno nuevo con la misma imagen produce conflicto. Si se interrumpe la conexión durante la carga o la transacción, el intento conserva su UUID y se puede consultar. El endpoint solo registra generaciones cuya atestación coincide.
- **Compensación.** Si falla SQL tras guardar el binario, se inicia otra transacción y se comprueba si alguna fila todavía referencia esa clave. Esto también protege un COMMIT cuyo resultado no llegó al cliente. Con ausencia comprobada y una atestación válida, se elimina solo la generación exacta. En el borrado normal se reserva primero un marcador pequeño en `retiros/productos/<id>/<uuid>`, se confirma la desvinculación SQL y después se elimina el archivo. El marcador impide que una petición de carga atrasada vuelva a vincular la imagen. Si la desvinculación revierte, el vínculo existente sigue siendo válido. Los marcadores se conservan para mantener esa protección. La limpieza posterior revalida la propiedad y las referencias, y el dry-run permite detectar residuos si la operación remota falló.
- **Orden y productos activos.** Los cambios de orden, selección de principal y borrado comparan la revisión de la galería bajo bloqueo. El orden pasa por posiciones temporales dentro de la misma transacción para respetar la restricción única. Una operación sobre un activo conserva una principal aprobada. En un activo legado se puede añadir una imagen gestionada y seleccionarla como principal sin retirar sus referencias anteriores. Una referencia heredada puede desvincularse, pero el adaptador nunca elimina su archivo.
- **Lectura y despliegue.** Los archivos nuevos quedan privados y Express verifica el vínculo antes de servirlos. Usar PostgreSQL en Neon no cambia el contrato. Hay que dimensionar el pool y el servicio HTTP porque una escritura de galería mantiene el bloqueo mientras consulta Storage, y la entrega mediante Express genera lecturas y transferencia. Un futuro trabajo podrá evaluar cachés con invalidación tras desactivar un producto.

## Patrones y pruebas

`image.repository.js` encapsula consultas, bloqueo y orden. `firebaseImageStorage.js` adapta Cloud Storage a operaciones de objeto con generación y límites de tiempo. `image.adapter.js` transforma datos de galería y emite y verifica atestaciones. `image.service.js` coordina almacenamiento, PostgreSQL y compensación. Cumple la responsabilidad de una Facade para sus llamadores sin añadir otra capa. Controladores, validación, persistencia y proveedor tienen responsabilidades separadas. La inyección de dependencias permite usar el almacenamiento simulado y probar SQL real con privilegios de aplicación.

Para probar la API, usa PostgreSQL 16 aislado en loopback con un puerto distinto de 5432, la base `unishop_images_test` y los roles `unishop_images_test_owner` y `unishop_images_test_app`. Aplica migraciones 001/002, catálogos y permisos de aplicación. Inicia Firebase Auth Emulator con un proyecto `demo-*` y define `NODE_ENV=test`, `FIREBASE_PROJECT_ID`, `FIREBASE_AUTH_EMULATOR_HOST`, `UNISHOP_IMAGES_TEST_APP_URL` y `UNISHOP_IMAGES_TEST_OWNER_URL`. Desde `ecommerce-backend` ejecuta `node --test test/imagenes/*.test.js`. La suite inyecta Storage simulado y no requiere un bucket real.

Para probar la interfaz en una instalación aislada, usa Vite con `VITE_API_URL` apuntando al backend aislado, el Firebase Auth Emulator y un adaptador de imágenes inyectado. Abre `/admin/productos`, edita un producto sintético y usa la sección **Imágenes**. Selecciona o arrastra PNG, JPEG o WebP propios. Comprueba la vista previa, cambia la principal y mueve una imagen con los botones o el teclado. Quita una imagen tras confirmar. La página presenta el límite, los errores y la acción **Consultar carga** cuando el resultado de un intento es incierto. En `unishop_dev`, la comprobación de esta fase se limita a abrir las fichas y revisar el estado de la galería.

## Auditoría final de la Fase 4B.3

### Resultado en solo lectura

El producto 25, Laptop Gamer, estaba en `ACTIVO` durante la auditoría. La API pública local devolvió 200 para la ficha y su imagen principal. Este resultado difiere del estado `EN_EDICION` indicado para la prueba. PostgreSQL devolvió 32 productos, 13 categorías y 7 productos originales en edición. Las tres imágenes corresponden a la generación vigente de su objeto. HMAC, tamaño y SHA-256 coincidieron. La enumeración de objetos vivos bajo el prefijo del producto devolvió tres objetos, todos referenciados.

| Orden | ID de imagen | Tipo | Dimensiones |
| ---: | ---: | --- | --- |
| 1, principal | 2 | WebP | 700 × 700 |
| 2 | 1 | JPEG | 554 × 554 |
| 3 | 3 | JPEG | 554 × 554 |

### Hallazgos de la auditoría inicial

- **Integridad, prioridad alta.** La comprobación de referencias para la limpieza compara una lista finita de variantes de URL. En PostgreSQL aislado y Storage simulado, una URL HTTPS alternativa de Cloud Storage quedó vinculada a otro producto después de eliminar el objeto de su galería original. Antes de habilitar el borrado físico en operación, normaliza las referencias al mismo bucket y objeto y conserva el objeto ante referencias ambiguas. Cubre el borrado normal, la compensación y la reconciliación con una prueba de regresión.
- **Validación de formatos.** Un APNG sintético se aceptó y se reencodificó como PNG estático. Si el contrato exige rechazar todos los archivos animados, detecta APNG explícitamente y añade una prueba. Si se prefiere normalizar a una sola imagen, informa al operador de esa transformación.
- **Operación.** Las llamadas a Storage bajo bloqueo permiten preservar el orden y la asociación, pero prolongan la espera por producto. El tiempo límite HTTP del adaptador comienza después de obtener la credencial ADC. Evalúa un límite total que incluya la obtención del token, y métricas para compensaciones y bloqueos. Los marcadores de retiro protegen los reintentos tardíos. Define su retención junto con la ventana de reintento antes de configurar un ciclo de vida.
- **Visibilidad.** Confirma el estado esperado del producto 25 y verifica de nuevo el catálogo público antes de cerrar la fase. La auditoría no cambió su estado.

### Patrones y SOLID

El Repository concentra SQL, bloqueos y orden. El adaptador Firebase encapsula HTTP, ADC y precondiciones. El adaptador de respuestas transforma la galería y actualmente comparte módulo con la atestación. El servicio actúa como Facade de los casos de uso al coordinar ambos recursos y compensar fallos. Se puede sustituir Storage por una implementación simulada mediante inyección. Las rutas administrativas reutilizan autenticación, resolución de usuario activo y autorización por rol PostgreSQL.

La separación cumple el objetivo principal de **responsabilidad única** y **dependencias invertidas**. Hay dos acoplamientos concretos que conviene reducir si el módulo crece. El Repository importa el hash de revisión desde el validador que carga Sharp, y el DTO comparte archivo con la firma HMAC. Extraer utilidades de dominio pequeñas permitiría probar ambas piezas sin el decodificador. El contrato del adaptador se mantuvo intercambiable en pruebas. Una prueba de contrato adicional con el emulador de Storage ayudaría a verificar su sustitución más allá del doble en memoria.

### Propuesta para el editor de productos

Organiza el formulario en **Datos**, **Imágenes**, **Especificaciones** y **Publicación**. Conserva cambios sin guardar al cambiar de pestaña y muestra los errores por sección. En Imágenes, indica la principal, diferencia el estado local del confirmado y conserva el control de orden con teclado.

Sustituye el campo de JSON manual por atributos definidos por categoría. Cada definición puede indicar clave estable, etiqueta, tipo, unidad, opciones y obligatoriedad al publicar. Por ejemplo, una laptop puede usar campos numéricos para RAM en GB y almacenamiento en GB, y una selección para el tipo de disco. El frontend genera controles y Express valida el mismo contrato. El resultado se guarda en el JSONB actual, preservando los atributos existentes y las claves internas. La propuesta queda para una fase posterior.

## Correcciones de la Fase 4B.4

- La comprobación de referencias usa bucket, ruta decodificada una vez y generación decimal. Reconoce referencias `gs://` y las URLs HTTPS documentadas de Firebase Storage y Cloud Storage con hosts delimitados. Las referencias de Firebase y de la consola, y las generaciones ausentes, inválidas o contradictorias, se tratan como ambiguas. Una referencia ambigua protege el objeto si coincide el bucket y la ruta. Una generación inequívoca distinta no bloquea la eliminación. Ninguna URL de PostgreSQL se usa como destino HTTP. [Objetos de Cloud Storage](https://docs.cloud.google.com/storage/docs/json_api/v1/objects/get) · [Referencias de Firebase Storage](https://firebase.google.com/docs/storage/web/download-files)
- Borrado y compensación vuelven a leer las referencias bajo un bloqueo `SHARE` de `imagenes_producto`. La reconciliación aplica el mismo comparador en la vista de solo lectura y revalida bajo bloqueo antes de eliminar. Una transacción que ya está escribiendo referencias debe terminar antes de la comprobación final. El bloqueo se conserva hasta que responde Storage y tiene una espera máxima de 2 segundos para adquirirse. Las escrituras SQL externas que se ejecuten después deben comprobar la existencia del objeto por su cuenta. Se conservan HMAC, las precondiciones y el marcador de retiro. [Bloqueos de PostgreSQL](https://www.postgresql.org/docs/16/sql-lock.html)
- El validador rechaza APNG y WebP animados. La respuesta conserva el código `IMAGE_INVALID` y guía al operador a exportar un único cuadro. Sharp sigue validando dimensiones y contenido y eliminando metadatos.
- SHA-256 vive en `src/shared/hash.js`. El repositorio no carga Sharp. El adaptador envía CRC32C para validar la transferencia a Cloud Storage. Las cargas nuevas usan la atestación HMAC v2 sobre el tamaño y la huella SHA-256. Las imágenes existentes conservan la verificación de su firma HMAC v1 y su huella SHA-256, sin volver a cargar archivos.

### Estado del producto 25

La importación de 3B.6 dejó Laptop Gamer en `EN_EDICION`. La revisión actual en solo lectura encontró el producto en `ACTIVO`, con última actualización de fila el 1 de diciembre de 2026 a las 16:41:30 en Lima, imágenes en orden 2, 1 y 3 y respuestas públicas HTTP 200 para ficha e imagen principal. La fecha corresponde a la última actualización de la fila. No existe historial de estado de productos, PostgreSQL tiene el registro general de sentencias deshabilitado y los registros disponibles no identifican la solicitud ni su actor. El flujo administrativo permite publicar tras validar rol, datos, versión e imagen principal, pero el estado actual no demuestra que se usara esa ruta.

Si debe volver a `EN_EDICION`, solicita autorización para una operación puntual en una transacción que compruebe ID, SKU, estado y versión observados. Conserva la galería, verifica que se actualice exactamente una fila y confirma después HTTP 404 en la ficha y su imagen pública. La API actual solo permite desactivar un producto activo a `INACTIVO`. Esa opción también requiere autorización y produce un estado distinto.

### Cotejo manual de reglas

La lectura del código remoto por Firebase Rules API devolvió 403. Una persona con acceso de lectura puede abrir **Firebase Console → Storage → Reglas**, seleccionar el bucket y cotejar el texto publicado con `storage.rules`. Verifica que no exista ningún bloque coincidente que conceda acceso directo y registra la fecha o versión observada. Las reglas locales se comprobaron con Firebase Storage Emulator. Esta fase no desplegó reglas ni amplió IAM.

## Verificaciones de cierre de la Fase 4B.5

La transacción autorizada en `unishop_dev` devolvió el producto 25, SKU `UNISHOP-ORIG-001`, a `EN_EDICION`. La versión observada pasó de 1137 a 1139. Se conservaron sus atributos comerciales y las tres referencias y generaciones, en orden 2, 1 y 3. Cambió también la fecha de actualización automática. La ficha pública y el archivo de la principal devolvieron HTTP 404. Las rutas administrativas de ficha y galería devolvieron 200 en una instancia local con datos reales en solo lectura y el verificador de identidad simulado.

Se confirmaron 49 pruebas del backend y del catálogo, 4 pruebas del frontend, lint y build con Node.js 22.23.5 y npm 10.9.9. La compatibilidad histórica se probó en una base descartable. Las operaciones de escritura de la galería se probaron con Storage simulado, y la política del archivo local se probó antes en Firebase Storage Emulator. El 1 de diciembre de 2026, el operador confirmó que comparó las reglas publicadas del bucket `unishop-7be49.firebasestorage.app` en Firebase Console con `storage.rules` y que coinciden. La confirmación corresponde a la inspección manual del texto remoto.

La auditoría histórica de diciembre de 2026 reportó cuatro vulnerabilidades altas en el árbol del frontend, relacionadas con Firebase/Firestore/gRPC. En la verificación de Fase 9 del 3 de diciembre de 2026, `npm audit` y `npm audit --omit=dev` devolvieron cero vulnerabilidades en frontend y backend. El árbol frontend aún conserva Firestore como dependencia transitiva de `firebase`; no hay imports activos en el código fuente. Reevalúa la necesidad del paquete al aislar Firebase Auth, pero valida el SDK antes de retirarlo.
