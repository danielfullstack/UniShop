-- Califica las relaciones utilizadas por los triggers sin cambiar su lógica.
\set ON_ERROR_STOP on

DO $guard$
BEGIN
    IF current_database() = 'unishop' THEN
        RAISE EXCEPTION 'La migración 002 está bloqueada en la base original unishop';
    END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.fn_actualizar_carrito() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF TG_OP = 'DELETE' THEN

        UPDATE public.carrito
        SET fecha_actualizacion = clock_timestamp()
        WHERE id_carrito = OLD.id_carrito;

        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN

        UPDATE public.carrito
        SET fecha_actualizacion = clock_timestamp()
        WHERE id_carrito IN (
            OLD.id_carrito,
            NEW.id_carrito
        );

        RETURN NEW;

    ELSE

        UPDATE public.carrito
        SET fecha_actualizacion = clock_timestamp()
        WHERE id_carrito = NEW.id_carrito;

        RETURN NEW;

    END IF;

END;
$$;

CREATE OR REPLACE FUNCTION public.fn_validar_entrega() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    tipo_entrega VARCHAR(50);
BEGIN

    SELECT nombre
    INTO tipo_entrega
    FROM public.tipos_entrega
    WHERE id_tipo_entrega = NEW.id_tipo_entrega;

    IF tipo_entrega = 'DELIVERY' THEN

        IF NEW.direccion_envio IS NULL
            OR LENGTH(TRIM(NEW.direccion_envio)) = 0
        THEN
            RAISE EXCEPTION
                'Los pedidos delivery requieren una direccion';
        END IF;

    END IF;

    RETURN NEW;

END;
$$;
