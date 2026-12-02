# Base de datos de UniShop V2

Instalación inicial para PostgreSQL 16.15 a partir del esquema real y del respaldo archivado. El DDL conserva 25 tablas, 35 claves foráneas, 10 vistas, 8 triggers y 3 funciones en `public` y añade 14 tablas bajo `cms`.

## Scripts

| Orden | Archivo | Contenido |
| --- | --- | --- |
| 1 | `migrations/001_initial_schema.sql` | DDL original, incluidos índices, restricciones, vistas y funciones. El propietario es el usuario instalador. |
| 2 | `migrations/002_fix_search_path.sql` | Califica las tablas que usan los triggers de carrito y entrega. |
| 3 | `seeds/001_catalogos.sql` | Catálogos y estado original de las 25 secuencias de identidad. |
| 4 | `permissions/001_app_permissions.sql` | Permisos del rol de aplicación indicado con `app_role`. |
| 5 | `migrations/004_cms_editorial.sql` | Recursos, revisiones y composición del inicio. |
| 6 | `migrations/005_cms_comercial.sql` | Campañas, promociones, resolvedor y auditoría. |
| 7 | `migrations/006_cms_operaciones_permisos.sql` | Operaciones SQL, revisiones selladas e instalación con el CMS cerrado al runtime. |
| Opcional | `fixtures/001_datos_prueba.sql` | Escenario básico con un cliente, un producto y un pedido de recojo. |
| Opcional | `fixtures/002_datos_dashboard.sql` | Escenario completo que reproduce los indicadores del Dashboard. |

## Catálogos iniciales

| Tabla | Filas | IDs conservados |
| --- | ---: | --- |
| `categorias` | 8 | 1–8 |
| `estados_pago` | 3 | 1–3 |
| `estados_pedido` | 7 | 1–7 |
| `estados_producto` | 3 | 1–3 |
| `metodos_pago` | 3 | 1–3 |
| `roles` | 2 | 1–2 |
| `tipos_entrega` | 2 | 1–2 |
| `tipos_notificacion` | 7 | 1–7 |
| `tipos_relacion_producto` | 3 | 1–3 |

Los catálogos no tienen claves foráneas entre sí. El resto del esquema los referencia, por lo que se cargan antes de habilitar la aplicación o cargar los datos ficticios. `usuarios.id_rol` tiene valor predeterminado 1 para `CLIENTE`. El índice parcial `uq_pago_aprobado_pedido` utiliza `id_estado_pago = 2` para `APROBADO`. Las vistas también filtran por nombres de catálogo, y el trigger de entrega usa el nombre `DELIVERY`.

Se conservan `last_value` e `is_called` de las 25 secuencias. Por ejemplo, `imagenes_producto_id_imagen_seq` conserva `(1, false)`, por lo que su primer valor será 1. Las secuencias de tablas sin datos iniciales también preservan el punto alcanzado por la base respaldada. Se excluyen los cupones y los demás datos operativos. Los datos ficticios usan identidades generadas por PostgreSQL y un correo bajo `example.invalid`.

## Instalación desde cero

1. Usa PostgreSQL 16 y el cliente `psql` 16.15 o posterior compatible. Crea una base dedicada, vacía, UTF-8, a partir de `template0`. Usa un propietario distinto del rol de aplicación y con control sobre la base y su esquema `public`. Para las pruebas, usa `unishop_v2_verificacion` y roles exclusivos de esa base.
2. Con una cuenta administradora de PostgreSQL, prepara el propietario y el rol de aplicación. El rol de aplicación requiere `LOGIN`, carece de membresías y no posee la base ni objetos. Estos nombres son un ejemplo para la base descartable.

   ```sql
   CREATE ROLE unishop_v2_verif_owner LOGIN;
   CREATE ROLE unishop_v2_verif_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
   CREATE DATABASE unishop_v2_verificacion OWNER unishop_v2_verif_owner TEMPLATE template0 ENCODING 'UTF8';
   ```

   Si el método de autenticación requiere contraseñas, usa `\password unishop_v2_verif_owner` y `\password unishop_v2_verif_app` dentro de `psql`. Introduce los valores en el diálogo local.
3. Desde esta carpeta, ejecuta las migraciones, los catálogos y los permisos en la misma transacción con el propietario. 003 conserva su lugar como propuesta histórica de Firestore y queda fuera de esta cadena. Para otra instalación nueva, sustituye la base y los roles del ejemplo. Para instalaciones sin datos de prueba, termina con este paso.

   ```sh
   psql -X -h 127.0.0.1 -p 5432 -U unishop_v2_verif_owner \
     -d unishop_v2_verificacion -v ON_ERROR_STOP=1 -v app_role=unishop_v2_verif_app \
     -v cms_target=unishop_v2_verificacion --single-transaction \
     -f migrations/001_initial_schema.sql \
     -f migrations/002_fix_search_path.sql \
     -f seeds/001_catalogos.sql \
     -f permissions/001_app_permissions.sql \
     -f migrations/004_cms_editorial.sql \
     -f migrations/005_cms_comercial.sql \
     -f migrations/006_cms_operaciones_permisos.sql
   ```

4. Si quieres cargar datos ficticios, elige uno de los dos escenarios de la sección siguiente.

La instalación inicial es de un solo uso. La migración 001, los catálogos y los permisos rechazan `unishop` y `unishop_dev`. La migración 002 admite una actualización posterior de `unishop_dev` y bloquea `unishop`. Mantén cerrada la aplicación durante la instalación y la carga ficticia. Si falla la instalación inicial, revisa el primer error y vuelve a probar sobre una base vacía. `setval` sobre secuencias que ya existían no se revierte, por lo que la carga inicial no se debe ejecutar por separado en bases con datos.

## Escenarios ficticios alternativos

Carga un solo escenario por instalación. Ambos exigen el nombre `unishop_v2_verificacion`, los catálogos ya instalados, las 16 tablas operativas vacías y una transacción. El bloqueo asesor de transacción evita que ambos archivos carguen datos a la vez. Para comparar los dos escenarios, usa dos instancias aisladas o una nueva instalación descartable con el mismo nombre.

Escenario básico. Cárgalo con el rol de aplicación para comprobar el alta con el rol CLIENTE predeterminado, el pedido de recojo y su detalle.

```sh
psql -X -h 127.0.0.1 -p 5432 -U unishop_v2_verif_app \
  -d unishop_v2_verificacion -v ON_ERROR_STOP=1 --single-transaction \
  -f fixtures/001_datos_prueba.sql
```

Escenario Dashboard. Cárgalo como propietario para que `COPY` pueda conservar los IDs y el historial relacionados. Contiene seis usuarios ficticios, cinco con rol CLIENTE, y preserva las referencias y cifras necesarias para reproducir los indicadores. Los nombres, correos, teléfonos, direcciones, identificadores externos y textos libres son sintéticos. Los identificadores de Firebase son marcadores locales y el escenario se usa sin autenticación contra Firebase. Las fechas de referencia se desplazaron. El trigger de carrito actualiza su marca de modificación al cargar los detalles.

```sh
psql -X -h 127.0.0.1 -p 5432 -U unishop_v2_verif_owner \
  -d unishop_v2_verificacion -v ON_ERROR_STOP=1 --single-transaction \
  -f fixtures/002_datos_dashboard.sql
```

## Permisos y límites

- Conserva los permisos de lectura sobre las 25 tablas y 10 vistas del respaldo. Los ocho catálogos de referencia son de solo lectura para la aplicación. `categorias` conserva alta y edición como parte de la gestión del catálogo.
- Conserva altas y cambios operativos del respaldo. El borrado se limita a `carrito`, `carrito_detalle`, `favoritos` e `imagenes_producto`. El rol no puede borrar ni truncar pedidos.
- El alta de usuarios admite `nombre_completo`, `email`, `telefono` y `firebase_uid`. La edición admite `nombre_completo`, `email`, `telefono` y `estado`. El rol no puede escribir `id_rol`, editar `firebase_uid` ni modificar el catálogo de roles. Las notificaciones solo permiten editar `leida` y `fecha_lectura`.
- El rol recibe `USAGE` solo en las secuencias de las 17 tablas en las que puede insertar. El script retira las concesiones globales de creación y tablas temporales que afectarían al rol en la base nueva, y verifica los privilegios efectivos.
- El esquema carece de políticas de seguridad por fila. Las vistas de informes y las tablas de usuarios, pedidos y pagos son accesibles al mismo rol del backend. La autorización por cliente y administrador debe aplicarse en el backend. El acceso directo con ese rol debe reservarse al backend y a las pruebas controladas.

## Verificación

El DDL coincide con los dos respaldos tras omitir las líneas de versión de herramienta y las marcas de control de `psql`. Los próximos valores de identidad superan los máximos respaldados. Los permisos originales otorgaban `USAGE` sobre ocho secuencias asociadas a catálogos de solo lectura y se omitieron aquí.

La migración 002 califica `public.carrito` y `public.tipos_entrega`. La tercera función solo asigna `NEW.fecha_actualizacion` con `clock_timestamp()` y se conserva. Los estados se interpretan tanto por ID como por nombre. Cambiarlos por separado puede desalinear permisos de registro, informes y reglas de pago. El esquema no garantiza que el monto de un pago coincida con el total del pedido, ni que el stock se ajuste cuando se registra un pedido. Los triggers existentes preservan sus funciones originales.

Realiza estas pruebas en `unishop_v2_verificacion`:

1. Instala el esquema, compara los cinco conteos de objetos y las 38 filas de catálogos con el respaldo. Comprueba las 25 parejas `last_value` e `is_called` antes de cargar datos ficticios o consumir identidades.
2. Para el escenario básico, conéctate como la aplicación y carga el archivo 001. Comprueba el rol CLIENTE, el total generado, la lectura de vistas y la actualización de fechas al cambiar un detalle de carrito. Verifica que el pedido de recojo funcione y que un pedido DELIVERY sin dirección falle.
3. Prueba que se acepte un primer pago APROBADO y un intento RECHAZADO para el mismo pedido, y que se rechace un segundo pago APROBADO. Usa referencias y claves de idempotencia distintas para aislar la restricción probada.
4. Confirma que fallen el alta o actualización con `id_rol` explícito, la edición de roles, el borrado o truncado de pedidos, y la creación de tablas normales o temporales. Comprueba que `leida` y `fecha_lectura` sí puedan editarse. Ejecuta cada prueba negativa en su propia transacción o con un punto de restauración.

5. Comprueba los triggers con `SET LOCAL search_path = pg_catalog` y referencias a tablas calificadas. En el escenario Dashboard, verifica las 35 claves foráneas y los próximos IDs. Consulta `TABLE public.vw_resumen_dashboard;` como aplicación. En el orden de la vista, los valores esperados son `1263.51, 10, 7, 24, 5, 2, 4, 370, 6, 180.50`. Revierte las pruebas que alteren datos con `ROLLBACK`.

## Aislamiento entre bases

Los permisos sobre objetos se evalúan en cada base. Los roles son compartidos por todas las bases de la misma instancia. En la revisión de permisos de UniShop, `unishop_dev_app` tenía `CONNECT` a `unishop` mediante `PUBLIC`, sin lectura sobre tablas o vistas de `public`. El rol también tenía permiso de tablas temporales en ambas bases. La autenticación sigue sujeta a la configuración de PostgreSQL. Ninguna de estas migraciones modifica los permisos de las bases operativas. Para verificar el acceso entre bases, comprueba por separado la conexión y los permisos efectivos sobre el esquema y sus objetos.

## Aplicación posterior de 002 en unishop_dev

Tras recibir autorización, confirma en el servidor habitual que la base destino es `unishop_dev` y que ambas funciones son las originales de UniShop. Conserva sus definiciones actuales para una eventual reversión y ejecuta únicamente 002 como propietario de las funciones o administrador. El siguiente ejemplo usa la cuenta local `postgres`. Ejecuta los comandos desde esta carpeta.

```sh
sudo -u postgres psql -X -h /var/run/postgresql -p 5432 -d unishop_dev \
  -v ON_ERROR_STOP=1 -c "SELECT current_database(), p.oid::regprocedure, \
    pg_get_userbyid(p.proowner) AS propietario, p.prosecdef, pg_get_functiondef(p.oid) \
    FROM pg_proc p WHERE p.oid IN ('public.fn_actualizar_carrito()'::regprocedure, \
    'public.fn_validar_entrega()'::regprocedure);"

sudo -u postgres psql -X -h /var/run/postgresql -p 5432 -d unishop_dev \
  -v ON_ERROR_STOP=1 --single-transaction \
  -f - < migrations/002_fix_search_path.sql
```

Repite después la consulta de inspección. Comprueba las referencias calificadas, el propietario y que ambas sigan con `prosecdef = false`. Si la ejecución falla, la transacción se revierte. Cualquier reversión posterior a una instalación confirmada requiere aplicar las definiciones guardadas en otra transacción autorizada. Los catálogos, permisos y datos ficticios quedan fuera de esta actualización.


## Actualización controlada del CMS en unishop_dev

El propietario actual es el rol local `postgres`. El respaldo custom completo requiere leer las secuencias y la migración requiere privilegios de instalación. El procedimiento usa Bash, Git, sudo, ripgrep (`rg`), awk, mktemp, stat y sha256sum. Requiere también los binarios PostgreSQL 16 `psql`, `pg_dump`, `pg_restore`, `initdb` y `pg_ctl`. En Pop!_OS están en `/usr/lib/postgresql/16/bin`. Ejecuta la operación desde la terminal del equipo con la elevación local autorizada.

1. Con `umask 077`, crea un archivo mediante `mktemp "$HOME/UniShop_Backup/unishop_dev-pre-cms.XXXXXXXX.backup"`. Usa `sudo -u postgres /usr/lib/postgresql/16/bin/pg_dump -w -h /var/run/postgresql -p 5432 -U postgres -Fc -d unishop_dev` y redirige el resultado a ese archivo.
2. Desde esta carpeta, ejecuta `bash proposals/cms/aplicar_unishop_dev.sh "$backup"`, donde `backup` es la ruta completa al archivo. El instalador verifica rama y hashes. Revisa el manifiesto, restaura el archivo en un clúster descartable por socket y calcula una huella de las filas, secuencias y definiciones originales. Muestra tamaño y SHA-256.
3. La sesión privilegiada coteja la huella del respaldo restaurado contra la base actual antes de instalar. Bloquea escrituras en tablas `public` durante la comparación. La transacción compara de nuevo la huella y verifica permisos, esquema, semilla y triggers antes de confirmar. Si la huella cambió, prepara un respaldo actualizado. Si hay un error o se corta la sesión antes de confirmar, PostgreSQL revierte la instalación.
4. Después de la confirmación, revisa los conteos y las dos rutas de salud y catálogo. El rol `unishop_dev_app` conserva acceso a las operaciones comerciales existentes. El esquema CMS queda cerrado al runtime y sin revisión pública. Se revoca `TEMPORARY` a PUBLIC y al rol de aplicación solo en la base destino.

Si más adelante se requiere revertir una actualización confirmada, crea primero un respaldo nuevo de la base completa. Verifica la restauración de ambos respaldos en instancias separadas y elige una recuperación autorizada que preserve las escrituras posteriores. Las reglas de puntero y los permisos se ensayaron localmente. La futura instalación en Neon deberá validar los roles de propietario y aplicación, la revocación de temporales y el manejo de transacciones con un único cliente del pool. La guarda y los comandos con socket local son específicos de este entorno.


### Registro de 4D.4A.2

El propietario confirmó COMMIT de 004, 005 y 006 en `unishop_dev` con PostgreSQL 16.15. El respaldo privado `unishop_dev-pre-cms.F0zQ0hJ7.backup` quedó fuera del repositorio. Verificación independiente del archivo: modo 0600, 243776 bytes y SHA-256 `d5ecec65d5162c8ffc22dd702af991e017fbda4fd64dff3d5275614da048ce1d`. La restauración descartable reprodujo la huella `958677670d3e777c6e98870de4d160dfa4cdfb5bcced6bdc161473cc71c465ff`, que el instalador registró antes y después de aplicar el CMS.

| Esquema | Tablas | PK | FK | CHECK | Índices | Vistas | Funciones | Triggers | Secuencias |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| public | 25 | 25 | 35 | 45 | 76 | 10 | 3 | 8 | 25 |
| cms | 14 | 14 | 33 | 55 | 43 | 0 | 14 | 9 | 8 |
| Total | 39 | 39 | 68 | 100 | 119 | 10 | 17 | 17 | 33 |

La conexión autenticada de `unishop_dev_app` confirmó los conteos, la revocación de CREATE y TEMP y la ausencia de TRUNCATE efectivo en `public`. El rol carece de USAGE en `cms` y de permisos sobre sus tablas, secuencias y funciones. Las 14 funciones son de invocador. El backend, el catálogo público y la ficha del producto 25 respondieron HTTP 200.

En las tablas originales se observaron 7 usuarios, 32 productos, 7 movimientos y 7 alertas. Laptop Gamer conservó el estado ACTIVO, stock 5 y las imágenes en orden 2, 1 y 3.

La comprobación posterior como propietario confirmó el puntero vacío, las demás tablas CMS vacías y la misma huella de public. La transacción de solo lectura terminó con ROLLBACK.


## Migración operativa 007

Después de 001, 002 y 004–006, [007](migrations/007_contenido_web_permisos.sql) habilita exclusivamente las operaciones privadas del editor en `unishop_dev`. Sigue el [procedimiento de respaldo, instalación y desactivación](../docs/cms-permisos-operativos-4d4b1.md). El recorrido general desde cero conserva el CMS cerrado y termina en 006. El ensayo descartable de 007 usa un punto de entrada separado con guardas de destino.


## Migración operativa 010

Después de 009, [010](migrations/010_recibos_sincronizacion.sql) habilita los recibos de sincronización del carrito sin aumentar las 39 tablas. En `unishop_dev`, el operador ejecuta `bash proposals/carrito/aplicar_010_unishop_dev.sh` desde esta carpeta. El instalador exige restaurar primero un respaldo privado. Comprueba las huellas de ambos esquemas y, para la comparación posterior de `public`, excluye exactamente la columna y su CHECK recién añadidos. Verifica además que los recibos iniciales estén vacíos, que el CHECK esté validado y que permanezcan los permisos del aplicativo. La base original queda fuera del destino permitido.

Consulta el [contrato y la política de retención](../src/modules/compra/README.md). Vaciar un carrito conserva sus recibos. No se concede acceso nuevo a usuarios ni se habilitan pedidos.
