-- Propuesta historica de Firestore. No aprobada para despliegue.
-- Excluida de las migraciones operativas de UniShop.
-- Ejecutar con ON_ERROR_STOP y --single-transaction en un destino autorizado.
DO $guard$
BEGIN
    IF current_database() = 'unishop' THEN
        RAISE EXCEPTION 'La migración 003 está bloqueada en la base original unishop';
    END IF;
END;
$guard$;

ALTER TABLE public.productos
    ADD COLUMN firestore_id text COLLATE "C",
    ADD CONSTRAINT productos_firestore_id_key UNIQUE (firestore_id);
