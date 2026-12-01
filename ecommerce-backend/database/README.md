# Base de datos de UniShop V2

Instalación inicial para PostgreSQL 16.15 a partir del esquema real y del respaldo archivado. El DDL conserva 25 tablas, 35 claves foráneas, 10 vistas, 8 triggers y 3 funciones en `public`.

## Scripts

| Orden | Archivo | Contenido |
| --- | --- | --- |
| 1 | `migrations/001_initial_schema.sql` | DDL original, incluidos índices, restricciones, vistas y funciones. El propietario es el usuario instalador. |
| 2 | `migrations/002_fix_search_path.sql` | Califica las tablas que usan los triggers de carrito y entrega. |
| 3 | `seeds/001_catalogos.sql` | Catálogos y estado original de las 25 secuencias de identidad. |
| 4 | `permissions/001_app_permissions.sql` | Permisos del rol de aplicación indicado con `app_role`. |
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
3. Desde esta carpeta, ejecuta las dos migraciones, los catálogos y los permisos en la misma transacción con el propietario. Para otra instalación nueva, sustituye la base y los roles del ejemplo. Para instalaciones sin datos de prueba, termina con este paso.

   ```sh
   psql -X -h 127.0.0.1 -p 5432 -U unishop_v2_verif_owner \
     -d unishop_v2_verificacion -v ON_ERROR_STOP=1 -v app_role=unishop_v2_verif_app \
     --single-transaction \
     -f migrations/001_initial_schema.sql \
     -f migrations/002_fix_search_path.sql \
     -f seeds/001_catalogos.sql \
     -f permissions/001_app_permissions.sql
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
