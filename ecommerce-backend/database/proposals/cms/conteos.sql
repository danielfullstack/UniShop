WITH esquemas AS (SELECT oid,nspname FROM pg_namespace WHERE nspname IN ('public','cms'))
SELECT nspname esquema,
    (SELECT count(*) FROM pg_class WHERE relnamespace=e.oid AND relkind='r') tablas,
    (SELECT count(*) FROM pg_constraint WHERE connamespace=e.oid AND contype='p') pk,
    (SELECT count(*) FROM pg_constraint WHERE connamespace=e.oid AND contype='f') fk,
    (SELECT count(*) FROM pg_constraint WHERE connamespace=e.oid AND contype='c') checks,
    (SELECT count(*) FROM pg_class WHERE relnamespace=e.oid AND relkind='i') indices,
    (SELECT count(*) FROM pg_class WHERE relnamespace=e.oid AND relkind='v') vistas,
    (SELECT count(*) FROM pg_proc WHERE pronamespace=e.oid AND prokind='f') funciones,
    (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
     WHERE c.relnamespace=e.oid AND NOT t.tgisinternal) triggers,
    (SELECT count(*) FROM pg_class WHERE relnamespace=e.oid AND relkind='S') secuencias
FROM esquemas e ORDER BY nspname DESC;
