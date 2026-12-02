# Validación 4D.4B.1 · Permisos operativos de Contenido web

**Migración operativa para desarrollo local.** La versión operativa 007 agrega dos funciones y ACL a las 39 tablas instaladas. Comparte el núcleo SQL con la versión descartable. Los scripts 004–006 permanecen fuera de este procedimiento.

## Archivos y matriz de permisos

| Archivo | Alcance |
| --- | --- |
| [007 operativa](../database/migrations/007_contenido_web_permisos.sql) | Guarda PostgreSQL 16.15, socket local, usuario postgres, destino literal unishop_dev, 25 + 14 tablas, puntero vacío y ausencia de una instalación 007. Crea un rol nuevo dentro de la misma transacción. |
| [007 de pruebas](../database/proposals/cms/007_contenido_web_permisos.sql) | Guarda de bases descartables. Permite probar con un propietario y un rol de aplicación equivalentes. |
| [Núcleo compartido](../database/migrations/lib/007_contenido_web_core.sql) | Funciones, ACL explícitas y verificaciones antes de COMMIT. |
| [Revocación operativa](../database/proposals/cms/007_contenido_web_revocar.sql) | Revoca USAGE y EXECUTE al runtime, verifica la revocación y conserva los datos y el rol. |

| Permiso efectivo tras una instalación aprobada | `unishop_dev_app` | `unishop_dev_cms_web_exec` | PUBLIC |
| --- | --- | --- | --- |
| USAGE de `cms` | Sí | Sí | Sin concesión |
| CREATE en `cms` | Denegado | Revocado al terminar la transacción | Sin concesión |
| EXECUTE en `web_editor` y `web_recurso` | Sí | Propietario | Revocado |
| Acceso directo a tablas o secuencias CMS | Denegado | Solo ACL requeridas por las operaciones internas | Sin concesión |
| UPDATE de estado sellado o puntero público | Denegado | Denegado | Sin concesión |
| Auditoría | Sin acceso directo | INSERT. UPDATE, DELETE y TRUNCATE denegados | Sin concesión |
| EXECUTE de publicación | Denegado | Denegado | Sin concesión |
| Asumir el rol dedicado | Denegado | NOLOGIN, sin membresías | Sin concesión |

El rol `unishop_dev_cms_web_exec` es nuevo, NOLOGIN y NOINHERIT, sin atributos de administración ni membresías. PostgreSQL registra el rol en el clúster. La propuesta solo le concede permisos sobre objetos en `unishop_dev`. No modifica las ACL de `unishop`. Los permisos preexistentes de PUBLIC en otras bases son independientes de 007. La guarda rechaza un rol homónimo existente. PostgreSQL exige conceder temporalmente CREATE en `cms` al nuevo propietario para transferir las dos funciones. 007 revoca ese permiso antes de confirmar.

## Auditoría de funciones y recursos

- Los dos puntos de entrada de tipo SECURITY DEFINER tienen propietario dedicado, `search_path=pg_catalog`, referencias calificadas y ramas de acción cerradas. Las operaciones no construyen sentencias desde valores del cliente. El rol solo recibe la lectura de columnas de identidad que necesita para verificar el actor. Las funciones internas atienden a las ACL del propietario.
- El editor bloquea y coteja versión antes de modificar. Rechaza IDs o versiones ausentes, mal formados o fuera de rango. El orden exige el conjunto completo y sin duplicados. Las modificaciones de banners se limitan a su propio borrador y bloque. Los límites por bloque y la protección de las revisiones selladas se conservan.
- Firebase Authentication y el middleware administrativo de Express determinan el actor. La API rechaza campos adicionales en las mutaciones comprobadas. **El rol SQL compartido es una credencial de confianza del backend.** PostgreSQL comprueba que el ID recibido corresponda a un administrador activo, pero no autentica un ID Token de Firebase ni identifica por sí solo al operador de una conexión compartida. Una conexión directa con esa credencial puede invocar las funciones autorizadas. Mantenerla exclusiva del backend.
- El bucket y la clave gestionada se construyen en el servidor. Antes de marcar LISTO se verifica HMAC, generación, dimensiones y tamaño declarados. Se relee esa generación y se cotejan tamaño y SHA-256 de los bytes. El endpoint de reconciliación acepta el ID de la reserva y rechaza metadatos aportados por HTTP. El SQL comparte la confianza del servicio para esos metadatos. Los DTO omiten objeto, bucket, generación, firma y hashes.
- Las reservas se conservan ante respuestas ambiguas. Otro administrador activo puede reconciliar una reserva usando exclusivamente la evidencia de Storage. El recurso conserva su autor original y el evento de confirmación registra al administrador que la ejecutó. Reutilizar o desvincular banners no elimina el recurso. El inventario de objetos huérfanos y la evaluación de un retiro físico quedan para **4D.4F**.

## Ensayos

Desde `ecommerce-backend`, `bash database/proposals/cms/verificar_007_operativa.sh` crea un clúster privado de socket sin TCP, prepara la copia estructural de 39 tablas y un testigo desechable llamado `unishop`. Comprueba restauración custom del esquema cerrado, guarda del destino original, rollback de la creación de rol y funciones, matriz SQL, accesos efectivos con el LOGIN real equivalente y revocación. Requiere Bash, ripgrep y los binarios PostgreSQL 16.15. La suite HTTP usa un segundo clúster aislado y Storage simulado. Ninguno contacta el clúster operativo ni un bucket real.

## Instalación y activación local

Desde la terminal del propietario, con Node.js 22 y la configuración local apuntando a `unishop_dev`:

```bash
cd /home/daniel/Proyectos/UniShop/ecommerce-backend &&
bash database/proposals/cms/aplicar_007_unishop_dev.sh
```

El instalador exige el CMS desactivado, comprueba rama y revisiones de Git y solicita la autenticación local de `sudo`. Crea un respaldo custom en `~/UniShop_Backup` con modo 0600, muestra SHA-256 y restaura en un clúster descartable por socket. En una única transacción, bloquea escrituras en las 39 tablas y coteja con el respaldo restaurado las huellas anteriores y posteriores de datos y secuencias de ambos esquemas y la estructura de `public`. El SQL valida el rol y las concesiones antes de COMMIT. Ante cualquier discrepancia, conserva el respaldo y deja el CMS apagado.

Tras verificar los permisos efectivos en la base instalada, configura `CMS_WEB_ENABLED=true` en el archivo privado del backend y reinicia Express con Node.js 22. El valor distribuido sigue siendo `false`. Comprueba disponibilidad y catálogo, y abre `http://localhost:5173/admin/contenido-web` con la sesión de administrador. Los listados de borradores y recursos deben responder sin escrituras. Comprueba el rechazo con una sesión cliente y sin sesión. La primera carga real requiere una autorización independiente.

## Desactivación

Cambia `CMS_WEB_ENABLED=false` y reinicia Express. Para retirar también los permisos SQL, ejecuta de forma autorizada:

```bash
sudo -u postgres /usr/lib/postgresql/16/bin/psql -Xw -h /var/run/postgresql -p 5432 -U postgres \
  -d unishop_dev -v ON_ERROR_STOP=1 --single-transaction \
  -f - < database/proposals/cms/007_contenido_web_revocar.sql
```

Verifica la respuesta 503 para Contenido web con una sesión administrativa y HTTP 200 para disponibilidad y catálogo. La revocación conserva las funciones y sus propietarios, sus datos y los medios. Una futura reactivación debe restaurar exclusivamente las ACL revisadas. 007 rechaza una segunda instalación. La publicación seguirá pendiente de su fase.
