# CMS comercial · verificación aislada

Los scripts 004–006 se promovieron al directorio de migraciones. Este directorio conserva los verificadores y el procedimiento de actualización. Conservan las 25 tablas de `public` y añaden 14 en `cms`. La [arquitectura y el diagrama Mermaid](../../../docs/cms-comercial-4d4a.md) contienen el modelo objetivo.

| Archivo | Dependencia y alcance |
| --- | --- |
| [004_cms_editorial.sql](../../migrations/004_cms_editorial.sql) | Identidad de recursos, portada, revisiones, composición y asociaciones editoriales. Semilla de una portada con puntero vacío. |
| [005_cms_comercial.sql](../../migrations/005_cms_comercial.sql) | Campañas, participantes, promociones, auditoría y resolvedor por lote. Completa la FK de banner a campaña. |
| [006_cms_operaciones_permisos.sql](../../migrations/006_cms_operaciones_permisos.sql) | Edición acotada de secciones y banners, desvinculación, clonación, vista previa, publicación, proyección y permisos. Incluye triggers para proteger la revisión sellada, sus hijos y el puntero. |

La numeración mantiene 001 y 002 y reserva el 003 histórico de Firestore. Los archivos 004 a 006 se instalan juntos en una transacción. Reciben el nombre de la base mediante `cms_target`. El procedimiento de actualización de desarrollo añade la guarda de socket local y coteja el respaldo directamente antes de instalar.

## Reproducción aislada

Desde la raíz del backend, ejecutar `bash database/proposals/cms/verificar.sh`. Requiere Bash, PostgreSQL 16 y ripgrep (`rg`). La actualización local requiere también Git, sudo, awk y las utilidades mktemp, stat y sha256sum. `PG16_BIN` permite localizar otra instalación de PostgreSQL 16. El script crea un clúster efímero en un directorio privado sin escucha TCP. Prepara una instalación nueva y una actualización sobre respaldo restaurado de la base aprobada con una fila sintética. Ejecuta la prueba de fallo deliberado, compara la definición de `public`, prueba permisos, promociones, recursos simulados y dos carreras, y mide la proyección con `EXPLAIN ANALYZE`. Detiene y elimina el clúster al salir. La autorización local de confianza se limita a ese socket del directorio privado y no es una configuración de despliegue.

Las pruebas de operación se ejecutan con propietario o aplicación sin privilegios elevados. El usuario de arranque solo crea el clúster, las bases y los roles desechables, y facilita `SET ROLE` en las aserciones. Las carreras se ejecutan con conexiones reales del rol de aplicación. Los recursos de prueba consisten en filas con metadatos sintéticos. Esta ejecución no llama al SDK, al bucket ni al emulador de Storage.

## Resultados

- PostgreSQL **16.15**. Instalación nueva y actualización restaurada con **25 tablas originales y 14 del CMS**. Los tres volcados de definición de `public` coinciden. La restauración conserva precio y stock de la fila sintética. El fallo inyectado al final de 006 revierte el esquema `cms` completo y deja la base restaurada operable.
- El rol de aplicación carece de DML directo en tablas, uso de secuencias y DDL en `cms`. Los comandos permitidos requieren un actor activo con rol administrador. El cliente y el administrador inactivo se rechazan. El actor es un argumento que debe suministrar Express desde la identidad verificada. El SQL con un rol de aplicación compartido no autentica un ID Token.
- Pasaron edición de borrador, rechazo de composición incompleta, vista previa privada, recuperación por copia, inmutabilidad incluso ante edición ordinaria del propietario y protección del puntero. Dos publicadores compitieron por la misma base, con un único ganador. Una edición concurrente contra la revisión que se estaba sellando fue rechazada. La copia y la revisión pública compartieron un recurso, y quitar el vínculo en la copia no permitió eliminarlo.
- Pasaron solapamiento de campañas, menor precio, desempates por prioridad e ID, inicio incluido, fin excluido, desactivación, redondeo de 10,05 al 50 % a 5,03, candidatos inválidos, conservación del precio base y producto no publicado. La promoción vigente se calcula sin escrituras en `productos.precio`.
- Regresión independiente de la cadena aprobada, **51 pruebas de backend y catálogo**. No sustituye un ensayo posterior de la API con todas las operaciones CMS habilitadas.

### Rendimiento de la ejecución local

Con 5.000 productos sintéticos, 80 reglas activas de carga y 20.004 asociaciones totales, incluyendo cuatro de la prueba funcional:

| Medición con EXPLAIN ANALYZE, TIMING OFF | Tiempo |
| --- | ---: |
| Precios de todo el lote | 42,91 ms |
| Precios de 24 productos | 5,56 ms |
| Proyección de portada con carrusel y ofertas | 65,40 ms |
| Plan interno de la misma proyección | 62,24 ms |

La proyección obtiene precios en una sola rama materializada y solo la activa si hay una sección de ofertas. No consulta el resolvedor por tarjeta. El plan de catálogo completo usa una unión hash sobre participantes. El índice inverso por producto está disponible para lotes selectivos. El catálogo de 80 reglas admite escaneo secuencial en esta escala. Las cifras son una muestra local de laboratorio y no estiman rendimiento en Neon.

Al copiar 100 borradores con dos secciones y un banner, las revisiones subieron de 4 a 104 y los eventos de 13 a 113. El total ocupado por revisiones, eventos, secciones y banners, incluidos índices y bloques asignados, pasó de 368 a 496 KiB. No se duplicaron objetos de Storage. Mantener retención completa y medir tamaños reales antes de definir una política de purga.

## Alcance de los candidatos y aprobación siguiente

- `oferta=true` en catálogo mantiene el contrato anterior: existencia en stock y `precio_anterior > precio`. La proyección SQL de ofertas programadas se valida con una promoción efectiva elegida. En la futura integración se propone un parámetro independiente para promociones programadas y distinguir en la representación el precio de referencia histórico y el ahorro programado. Cualquier unificación de ambos filtros requiere aprobación y pruebas de compatibilidad.
- El candidato acepta para el banner `/catalogo` o la ruta canónica de un producto publicado. El carrusel necesita una pieza permanente sin campaña y con destino general o sin CTA para conservar una portada utilizable. Las consultas editables de catálogo, identidad completa y gestión administrativa de campañas y promociones se incorporarán como comandos tipados en fases posteriores. El SQL verifica los metadatos persistidos del recurso. La comprobación de bytes, atestación HMAC y generación real antes de publicar se hará en el servicio con Storage simulado durante las pruebas.
- En la instalación operativa el rol de aplicación carece de acceso al CMS. Solo el verificador aislado concede ejecución de operaciones enumeradas para probar el contrato futuro. En las pruebas, las funciones que se elevan fijan `search_path` en `pg_catalog` y califican relaciones. En la instalación operativa se ejecutan como invocador y carecen de concesiones a PUBLIC. Antes de desplegar, revisar el propietario de funciones y sus permisos mínimos. El orden de publicación es portada, revisión, campañas y recursos por ID. Un conflicto o interbloqueo obliga a reiniciar la operación y comprobar su versión. Con un pooler futuro, cada transacción mantiene el mismo cliente y evita dependencias de sesión.
- Las operaciones de la galería de 4B continúan separadas. El CMS puede desvincular en un borrador sin retirar ningún objeto. La eliminación física seguirá deshabilitada hasta probar una barrera contra referencias concurrentes de `imagenes_producto`, aliases heredados y nuevas asociaciones de campañas y revisiones. Tampoco hay incremento de IAM.
- Para cualquier nueva aplicación aprobada, identificar el rol propietario y respaldar `unishop_dev` a un archivo privado. Restaurarlo en una instancia aislada y contrastar estructura, datos, permisos y secuencias. Solo entonces preparar la versión operativa de 004–006 con guardas explícitas de destino, ejecutar juntas con `ON_ERROR_STOP` y verificar las 39 tablas, el puntero vacío y las comprobaciones del rol. Un fallo SQL revierte la instalación completa. Si hubiera que regresar después del commit, conservar un respaldo del CMS además del respaldo inicial para evitar perder trabajo editorial. A la fecha no se ha realizado ninguna prueba en Neon.
- Orden de entrega propuesto: recursos promocionales, revisiones con carrusel y banners, edición de secciones, campañas y promociones, integración con el catálogo y auditoría final. Mantener las 14 tablas como objetivo de arquitectura.


El despliegue inicial se registró en el [README de base de datos](../../README.md#registro-de-4d4a2). `aplicar_unishop_dev.sh` conserva las guardas de rama, commits y esquema ausente del despliegue inicial. Para comprobar una instalación confirmada, utiliza consultas de solo lectura y un respaldo restaurado en una instancia aislada.
