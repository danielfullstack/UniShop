# Contenido web · Fase 4D.4B

El panel **Administración → Contenido web** gestiona carrusel, banners promocionales e intermedio en un borrador. La interfaz permite abrir o crear un borrador, cargar fotos o reutilizar recursos, editar textos y accesibilidad, activar piezas, programar vigencia en America/Lima, reordenar y desvincular. La previsualización privada recupera la variante elegida desde Express y aplica los componentes de la portada. El inicio público conserva su fuente editorial actual.

## Contrato HTTP

Prefijo `/api/v1/admin/cms`. Express verifica Firebase Authentication y exige un administrador activo en PostgreSQL antes de resolver una ruta. El actor se toma de la sesión. Respuestas JSON con `{data}`, salvo el archivo privado. Las representaciones de borrador devuelven `ETag` y `version`. Los identificadores y versiones son cadenas decimales.

| Operación | Método y ruta | Contrato |
| --- | --- | --- |
| Borradores | GET /borradores, POST /borradores, GET /borradores/:id | Listar hasta 30, crear o leer un borrador y sus banners. |
| Crear y editar banner | POST /borradores/:id/banners, PATCH /borradores/:id/banners/:banner | `If-Match: "<version>"`. Recibe tipo, ID de recurso de escritorio y móvil, título, rótulo, subtítulo, textos alternativos, CTA y destino, activación y ventana. |
| Reordenar | PATCH /borradores/:id/orden | `If-Match`. Recibe `{tipo,ids}` con la lista completa del bloque, una vez cada ID. |
| Desvincular | DELETE /borradores/:id/banners/:banner | `If-Match`. El vínculo editorial se retira conservando el recurso. |
| Recursos | GET /recursos, POST /recursos | Lista las 100 cargas recientes. POST recibe bytes, Content-Type e Idempotency-Key UUID v4. Devuelve solo estado, identificador, formato y dimensiones. |
| Reconciliar | POST /recursos/:id/reconciliacion | Verifica un objeto ya reservado. Si todavía no existe, conserva el estado RESERVADO para reintento con el mismo archivo y clave. |
| Previsualizar archivo | GET /recursos/:id/archivo | Valida generación, HMAC, metadatos y hash de bytes. Retorna el archivo privado con no-store. |

Los destinos de esta entrega admiten `/catalogo` y la ruta canónica de una ficha. El formulario exige que CTA y destino aparezcan juntos. La API devuelve 401/403 por identidad o rol, 428 ante falta de precondición, 412 por versión obsoleta, 409 por conflicto de medios, 422 por composición inválida y 503 por indisponibilidad o módulo cerrado. Los errores de formato HTTP se manejan antes del servicio.

## Seguridad e integridad

- Se reutilizan el Adapter y el validador de 4B. Los archivos se sanitizan como JPEG, PNG o WebP estáticos, con 5 MiB y 4096 px por eje como máximos. El servidor recomienda formatos visuales distintos para escritorio y móvil, sin imponer una relación de aspecto.
- 4D.4B usa `cms/banners/<uuid>`. La clave idempotente queda ligada al operador, el hash de entrada y el bucket. La generación se registra como decimal y viaja como cadena dentro del backend. Las respuestas HTTP omiten bucket, objeto, generación, HMAC y hashes.
- Una carga reserva primero su fila y usa creación condicional en Storage. Si la respuesta es ambigua, el servicio comprueba el objeto esperado y converge a LISTO cuando concuerdan la atestación y la generación. La reconciliación en esta fase se limita a filas registradas. El inventario de objetos huérfanos queda pendiente.
- La clave idempotente evita duplicar un reintento de la misma operación. Dos claves independientes pueden representar dos cargas del mismo contenido. Para compartir imágenes, el editor puede seleccionar un único recurso en varios banners y variantes. La desvinculación conserva el archivo y el registro. Esta fase carece de una operación de eliminación de objetos.
- El servicio de edición reutiliza operaciones SQL, bloquea y valida versión en la misma transacción y conserva la auditoría y la inmutabilidad de revisiones selladas. La publicación y los cambios de precio siguen fuera del contrato HTTP.

## Permisos y activación posterior

La [propuesta 007](../database/proposals/cms/007_contenido_web_permisos.sql) está limitada por guarda a bases descartables. El rol dedicado NOLOGIN es propietario de dos funciones de entrada con `search_path=pg_catalog`. Se conceden al rol de ejecución las referencias al catálogo de identidad y las operaciones imprescindibles sobre borradores, recursos y eventos. El rol de aplicación recibe únicamente USAGE del esquema y EXECUTE de esas dos funciones. Carece de privilegios directos sobre tablas y de ejecución de `cms.publicar`. El actor procede de Express y el rol compartido no debe exponerse fuera del backend.

Antes de habilitarlo en desarrollo, aprobar la versión operativa de 007 y el rol dedicado, respaldar y probar privilegios y rollback en una copia. Aplicar exclusivamente esos cambios aprobados, verificar que el runtime no puede publicar ni escribir directamente y habilitar `CMS_WEB_ENABLED=true` en el backend con Storage y HMAC ya configurados. Probar primero sesión y listado de borradores. La primera carga real requiere la autorización correspondiente. Conservar el módulo cerrado por defecto, las reglas e IAM vigentes y la eliminación física deshabilitada.

## Verificación

`test/cms/cms.test.js` requiere `NODE_ENV=test`, URLs al clúster descartable `unishop_cms_nueva_test` en 127.0.0.1:55461 y el esquema 001, 002, semillas, permisos, 004–006 y la propuesta 007. La instancia usa Storage simulado. Las pruebas cubren el contrato privado, permisos, carga, firma, generación, fallos, duplicados, reconciliación, edición concurrente y conservación de imágenes. La revisión visual en Chromium usa Firebase Auth Emulator y fotos sintéticas.

La [auditoría y el procedimiento operativo 4D.4B.1](cms-permisos-operativos-4d4b1.md) detallan la verificación de bytes, el límite de confianza del rol compartido y la revocación del acceso.

## Publicación de carrusel y banners

La migración candidata 008 mantiene las 39 tablas. El rol `unishop_dev_cms_publicador` es NOLOGIN, NOINHERIT y carece de membresías. El rol de aplicación puede invocar tres funciones acotadas, con `search_path=pg_catalog`. Sigue sin acceso directo a tablas CMS ni a `cms.publicar`. Express vincula el actor a la sesión administrativa. El rol SQL de aplicación sigue siendo una credencial privada del backend.

El editor pide confirmación y envía tanto la versión del borrador como la versión de la portada. Express comprueba las imágenes por generación, HMAC y SHA-256. PostgreSQL usa `cms.publicar` para bloquear la portada y la revisión, validar recursos y destinos, sellar el contenido, actualizar el puntero y registrar el evento en una transacción. Debe existir una diapositiva permanente del carrusel. Los banners con vigencia usan el intervalo desde el inicio inclusive hasta el fin exclusivo. Recuperar una revisión publicada crea un borrador nuevo basado en la portada vigente. Su publicación requiere otra confirmación.

La portada conserva su diseño y usa sus banners integrados cuando falta un manifiesto válido, falla la API o no pueden cargarse sus imágenes. La ruta de medios solo sirve objetos vinculados por la revisión pública vigente y devuelve su contenido verificado. El manifiesto nunca incluye el bucket, las generaciones o datos de atestación.

Para instalar en desarrollo tras la aprobación, ejecuta el instalador desde la terminal del propietario:

```bash
cd /home/daniel/Proyectos/UniShop/ecommerce-backend &&
bash database/proposals/cms/aplicar_008_unishop_dev.sh
```

El instalador crea un respaldo privado, verifica su restauración y compara las huellas de datos y secuencias en ambos esquemas antes y después de 008. Aborta si el borrador 1 y sus recursos 1 y 2 difieren del estado previsto o si alguna validación de permisos falla. La instalación deja la portada sin publicar.

Después de comprobar las ACL efectivas, `CMS_PUBLICATION_ENABLED=true` activa las rutas al reiniciar Express. Su valor predeterminado es `false`. Para volver a la portada integrada y bloquear la operación por HTTP, restablece `false` y reinicia Express.
