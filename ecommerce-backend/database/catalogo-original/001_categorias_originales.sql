-- Ejecutar como rol autorizado con psql -v ON_ERROR_STOP=1 --single-transaction.
DO $guard$
BEGIN
    IF current_database() = 'unishop' THEN
        RAISE EXCEPTION 'El catálogo original no se instala en la base original unishop';
    END IF;
END
$guard$;

LOCK TABLE public.categorias IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO public.categorias (nombre)
SELECT nueva.nombre
FROM (VALUES ('Computadoras'), ('Celulares'), ('Monitores'), ('Muebles'), ('Almacenamiento')) AS nueva(nombre)
WHERE NOT EXISTS (
    SELECT FROM public.categorias c
    WHERE lower(regexp_replace(btrim(c.nombre), '[[:space:]]+', ' ', 'g')) = lower(nueva.nombre)
);
