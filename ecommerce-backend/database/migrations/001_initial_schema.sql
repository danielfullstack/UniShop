-- Esquema original de UniShop, PostgreSQL 16.15.
\set ON_ERROR_STOP on

DO $guard$
BEGIN
    IF current_database() IN ('unishop', 'unishop_dev') THEN
        RAISE EXCEPTION 'Use una base nueva y aislada para instalar UniShop';
    END IF;
END;
$guard$;

--
-- PostgreSQL database dump
--

\restrict 8DJZfJEsXB1eRoGYYKMye3IHAplgt1wcThgdUw561KbFLUaLYz8bniPrRixUsSC

-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: fn_actualizar_carrito(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_actualizar_carrito() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF TG_OP = 'DELETE' THEN

        UPDATE carrito
        SET fecha_actualizacion = clock_timestamp()
        WHERE id_carrito = OLD.id_carrito;

        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN

        UPDATE carrito
        SET fecha_actualizacion = clock_timestamp()
        WHERE id_carrito IN (
            OLD.id_carrito,
            NEW.id_carrito
        );

        RETURN NEW;

    ELSE

        UPDATE carrito
        SET fecha_actualizacion = clock_timestamp()
        WHERE id_carrito = NEW.id_carrito;

        RETURN NEW;

    END IF;

END;
$$;


--
-- Name: fn_actualizar_fecha(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_actualizar_fecha() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.fecha_actualizacion := clock_timestamp();
    RETURN NEW;
END;
$$;


--
-- Name: fn_validar_entrega(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_validar_entrega() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    tipo_entrega VARCHAR(50);
BEGIN

    SELECT nombre
    INTO tipo_entrega
    FROM tipos_entrega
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


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: alertas_stock; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alertas_stock (
    id_alerta integer NOT NULL,
    id_producto integer NOT NULL,
    stock_detectado integer NOT NULL,
    stock_minimo integer NOT NULL,
    mensaje text NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_resolucion timestamp with time zone,
    CONSTRAINT alertas_stock_check CHECK ((stock_detectado <= stock_minimo)),
    CONSTRAINT alertas_stock_check1 CHECK (((fecha_resolucion IS NULL) OR (fecha_resolucion >= fecha_creacion))),
    CONSTRAINT alertas_stock_stock_detectado_check CHECK ((stock_detectado >= 0)),
    CONSTRAINT alertas_stock_stock_minimo_check CHECK ((stock_minimo >= 1))
);


--
-- Name: alertas_stock_id_alerta_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.alertas_stock ALTER COLUMN id_alerta ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.alertas_stock_id_alerta_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: carrito; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carrito (
    id_carrito integer NOT NULL,
    id_usuario integer NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: carrito_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carrito_detalle (
    id_detalle integer NOT NULL,
    id_carrito integer NOT NULL,
    id_producto integer NOT NULL,
    cantidad integer DEFAULT 1 NOT NULL,
    fecha_agregado timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT carrito_detalle_cantidad_check CHECK ((cantidad > 0))
);


--
-- Name: carrito_detalle_id_detalle_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.carrito_detalle ALTER COLUMN id_detalle ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.carrito_detalle_id_detalle_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: carrito_id_carrito_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.carrito ALTER COLUMN id_carrito ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.carrito_id_carrito_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: categorias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categorias (
    id_categoria integer NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion text
);


--
-- Name: categorias_id_categoria_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.categorias ALTER COLUMN id_categoria ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.categorias_id_categoria_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cupones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cupones (
    id_cupon integer NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion text,
    tipo_descuento character varying(30) NOT NULL,
    valor numeric(12,2) DEFAULT 0 NOT NULL,
    compra_minima numeric(12,2) DEFAULT 0 NOT NULL,
    fecha_inicio timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_fin timestamp with time zone,
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT cupones_check CHECK (((fecha_fin IS NULL) OR (fecha_fin > fecha_inicio))),
    CONSTRAINT cupones_check1 CHECK (((((tipo_descuento)::text = 'PORCENTAJE'::text) AND (valor > (0)::numeric) AND (valor <= (100)::numeric)) OR (((tipo_descuento)::text = 'MONTO_FIJO'::text) AND (valor > (0)::numeric)) OR (((tipo_descuento)::text = 'ENVIO_GRATIS'::text) AND (valor = (0)::numeric)))),
    CONSTRAINT cupones_codigo_check CHECK ((((codigo)::text = upper(TRIM(BOTH FROM codigo))) AND (length(TRIM(BOTH FROM codigo)) > 0))),
    CONSTRAINT cupones_compra_minima_check CHECK ((compra_minima >= (0)::numeric)),
    CONSTRAINT cupones_tipo_descuento_check CHECK (((tipo_descuento)::text = ANY ((ARRAY['PORCENTAJE'::character varying, 'MONTO_FIJO'::character varying, 'ENVIO_GRATIS'::character varying])::text[])))
);


--
-- Name: cupones_id_cupon_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.cupones ALTER COLUMN id_cupon ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.cupones_id_cupon_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: estados_pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.estados_pago (
    id_estado_pago integer NOT NULL,
    nombre character varying(30) NOT NULL,
    descripcion text
);


--
-- Name: estados_pago_id_estado_pago_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.estados_pago ALTER COLUMN id_estado_pago ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.estados_pago_id_estado_pago_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: estados_pedido; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.estados_pedido (
    id_estado_pedido integer NOT NULL,
    nombre character varying(30) NOT NULL,
    descripcion text
);


--
-- Name: estados_pedido_id_estado_pedido_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.estados_pedido ALTER COLUMN id_estado_pedido ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.estados_pedido_id_estado_pedido_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: estados_producto; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.estados_producto (
    id_estado_producto integer NOT NULL,
    nombre character varying(30) NOT NULL,
    descripcion text
);


--
-- Name: estados_producto_id_estado_producto_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.estados_producto ALTER COLUMN id_estado_producto ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.estados_producto_id_estado_producto_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: favoritos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.favoritos (
    id_favorito integer NOT NULL,
    id_usuario integer NOT NULL,
    id_producto integer NOT NULL,
    fecha_agregado timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: favoritos_id_favorito_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.favoritos ALTER COLUMN id_favorito ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.favoritos_id_favorito_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historial_consultas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.historial_consultas (
    id_consulta bigint NOT NULL,
    id_usuario integer NOT NULL,
    id_producto integer NOT NULL,
    fecha_consulta timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: historial_consultas_id_consulta_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.historial_consultas ALTER COLUMN id_consulta ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.historial_consultas_id_consulta_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historial_estados_pedido; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.historial_estados_pedido (
    id_historial integer NOT NULL,
    id_pedido integer NOT NULL,
    id_estado_anterior integer,
    id_estado_nuevo integer NOT NULL,
    id_usuario_responsable integer,
    observacion text,
    fecha_cambio timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT historial_estados_pedido_check CHECK (((id_estado_anterior IS NULL) OR (id_estado_anterior <> id_estado_nuevo)))
);


--
-- Name: historial_estados_pedido_id_historial_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.historial_estados_pedido ALTER COLUMN id_historial ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.historial_estados_pedido_id_historial_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: imagenes_producto; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.imagenes_producto (
    id_imagen integer NOT NULL,
    id_producto integer NOT NULL,
    url text NOT NULL,
    orden integer DEFAULT 1 NOT NULL,
    CONSTRAINT imagenes_producto_orden_check CHECK ((orden >= 1))
);


--
-- Name: imagenes_producto_id_imagen_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.imagenes_producto ALTER COLUMN id_imagen ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.imagenes_producto_id_imagen_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: metodos_pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.metodos_pago (
    id_metodo_pago integer NOT NULL,
    nombre character varying(50) NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL
);


--
-- Name: metodos_pago_id_metodo_pago_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.metodos_pago ALTER COLUMN id_metodo_pago ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.metodos_pago_id_metodo_pago_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: movimientos_inventario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.movimientos_inventario (
    id_movimiento integer NOT NULL,
    id_producto integer NOT NULL,
    id_usuario integer,
    id_pedido integer,
    tipo_movimiento character varying(30) NOT NULL,
    stock_anterior integer NOT NULL,
    stock_nuevo integer NOT NULL,
    cantidad_movimiento integer GENERATED ALWAYS AS ((stock_nuevo - stock_anterior)) STORED,
    motivo text NOT NULL,
    fecha_movimiento timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT movimientos_inventario_check CHECK ((stock_anterior <> stock_nuevo)),
    CONSTRAINT movimientos_inventario_check1 CHECK (((((tipo_movimiento)::text = 'VENTA'::text) AND (stock_nuevo < stock_anterior) AND (id_pedido IS NOT NULL)) OR (((tipo_movimiento)::text = 'REPOSICION'::text) AND (stock_nuevo > stock_anterior)) OR (((tipo_movimiento)::text = 'DEVOLUCION'::text) AND (stock_nuevo > stock_anterior) AND (id_pedido IS NOT NULL)) OR ((tipo_movimiento)::text = 'AJUSTE'::text))),
    CONSTRAINT movimientos_inventario_check2 CHECK ((((tipo_movimiento)::text <> ALL ((ARRAY['AJUSTE'::character varying, 'REPOSICION'::character varying])::text[])) OR (id_usuario IS NOT NULL))),
    CONSTRAINT movimientos_inventario_motivo_check CHECK ((length(TRIM(BOTH FROM motivo)) > 0)),
    CONSTRAINT movimientos_inventario_stock_anterior_check CHECK ((stock_anterior >= 0)),
    CONSTRAINT movimientos_inventario_stock_nuevo_check CHECK ((stock_nuevo >= 0)),
    CONSTRAINT movimientos_inventario_tipo_movimiento_check CHECK (((tipo_movimiento)::text = ANY ((ARRAY['VENTA'::character varying, 'REPOSICION'::character varying, 'AJUSTE'::character varying, 'DEVOLUCION'::character varying])::text[])))
);


--
-- Name: movimientos_inventario_id_movimiento_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.movimientos_inventario ALTER COLUMN id_movimiento ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.movimientos_inventario_id_movimiento_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notificaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notificaciones (
    id_notificacion integer NOT NULL,
    id_usuario integer NOT NULL,
    id_tipo_notificacion integer NOT NULL,
    id_pedido integer,
    id_alerta integer,
    titulo character varying(150) NOT NULL,
    mensaje text NOT NULL,
    leida boolean DEFAULT false NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_lectura timestamp with time zone,
    CONSTRAINT notificaciones_check CHECK ((((leida = false) AND (fecha_lectura IS NULL)) OR ((leida = true) AND (fecha_lectura IS NOT NULL)))),
    CONSTRAINT notificaciones_check1 CHECK (((fecha_lectura IS NULL) OR (fecha_lectura >= fecha_creacion))),
    CONSTRAINT notificaciones_check2 CHECK (((id_pedido IS NULL) OR (id_alerta IS NULL)))
);


--
-- Name: notificaciones_id_notificacion_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.notificaciones ALTER COLUMN id_notificacion ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.notificaciones_id_notificacion_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: pagos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagos (
    id_pago integer NOT NULL,
    id_pedido integer NOT NULL,
    id_metodo_pago integer NOT NULL,
    id_estado_pago integer NOT NULL,
    monto numeric(12,2) NOT NULL,
    referencia character varying(100),
    clave_idempotencia character varying(100) NOT NULL,
    motivo_rechazo text,
    fecha_pago timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT pagos_monto_check CHECK ((monto >= (0)::numeric))
);


--
-- Name: pagos_id_pago_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.pagos ALTER COLUMN id_pago ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.pagos_id_pago_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: pedido_detalle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pedido_detalle (
    id_detalle integer NOT NULL,
    id_pedido integer NOT NULL,
    id_producto integer NOT NULL,
    cantidad integer NOT NULL,
    precio_unitario numeric(10,2) NOT NULL,
    subtotal numeric(12,2) GENERATED ALWAYS AS (((cantidad)::numeric * precio_unitario)) STORED,
    nombre_producto character varying(150) NOT NULL,
    sku_producto character varying(50) NOT NULL,
    CONSTRAINT chk_detalle_nombre_producto CHECK ((length(TRIM(BOTH FROM nombre_producto)) > 0)),
    CONSTRAINT chk_detalle_sku_producto CHECK ((length(TRIM(BOTH FROM sku_producto)) > 0)),
    CONSTRAINT pedido_detalle_cantidad_check CHECK ((cantidad > 0)),
    CONSTRAINT pedido_detalle_precio_unitario_check CHECK ((precio_unitario >= (0)::numeric))
);


--
-- Name: pedido_detalle_id_detalle_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.pedido_detalle ALTER COLUMN id_detalle ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.pedido_detalle_id_detalle_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: pedidos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pedidos (
    id_pedido integer NOT NULL,
    codigo character varying(50) NOT NULL,
    id_usuario integer NOT NULL,
    id_estado_pedido integer NOT NULL,
    id_tipo_entrega integer NOT NULL,
    nombre_envio character varying(150) NOT NULL,
    correo_contacto character varying(255) NOT NULL,
    telefono_envio character varying(15) NOT NULL,
    direccion_envio text,
    referencia_envio text,
    subtotal numeric(12,2) NOT NULL,
    descuento numeric(12,2) DEFAULT 0 NOT NULL,
    costo_envio numeric(12,2) DEFAULT 0 NOT NULL,
    codigo_cupon character varying(50),
    total numeric(12,2) GENERATED ALWAYS AS (((subtotal - descuento) + costo_envio)) STORED,
    observaciones text,
    fecha_pedido timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_pedido_correo_contacto CHECK ((((correo_contacto)::text = lower(TRIM(BOTH FROM correo_contacto))) AND ((correo_contacto)::text ~ '^[^[:space:]@]+@[^[:space:]@]+$'::text))),
    CONSTRAINT chk_pedido_nombre_envio CHECK ((length(TRIM(BOTH FROM nombre_envio)) > 0)),
    CONSTRAINT chk_pedido_telefono CHECK ((length(TRIM(BOTH FROM telefono_envio)) > 0)),
    CONSTRAINT pedidos_check CHECK ((descuento <= subtotal)),
    CONSTRAINT pedidos_costo_envio_check CHECK ((costo_envio >= (0)::numeric)),
    CONSTRAINT pedidos_descuento_check CHECK ((descuento >= (0)::numeric)),
    CONSTRAINT pedidos_subtotal_check CHECK ((subtotal >= (0)::numeric))
);


--
-- Name: pedidos_id_pedido_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.pedidos ALTER COLUMN id_pedido ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.pedidos_id_pedido_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: productos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.productos (
    id_producto integer NOT NULL,
    id_categoria integer NOT NULL,
    id_estado_producto integer NOT NULL,
    sku character varying(50) NOT NULL,
    nombre character varying(150) NOT NULL,
    marca character varying(100),
    descripcion text,
    caracteristicas text,
    precio numeric(10,2) NOT NULL,
    precio_anterior numeric(10,2),
    stock integer DEFAULT 0 NOT NULL,
    stock_minimo integer DEFAULT 5 NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    especificaciones_tecnicas jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_especificaciones_json CHECK ((jsonb_typeof(especificaciones_tecnicas) = 'object'::text)),
    CONSTRAINT chk_producto_nombre CHECK ((length(TRIM(BOTH FROM nombre)) > 0)),
    CONSTRAINT chk_producto_sku CHECK ((length(TRIM(BOTH FROM sku)) > 0)),
    CONSTRAINT productos_precio_anterior_check CHECK ((precio_anterior > (0)::numeric)),
    CONSTRAINT productos_precio_check CHECK ((precio > (0)::numeric)),
    CONSTRAINT productos_stock_check CHECK ((stock >= 0)),
    CONSTRAINT productos_stock_minimo_check CHECK ((stock_minimo >= 1))
);


--
-- Name: productos_id_producto_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.productos ALTER COLUMN id_producto ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.productos_id_producto_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: productos_relacionados; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.productos_relacionados (
    id_relacion integer NOT NULL,
    id_producto integer NOT NULL,
    id_producto_relacionado integer NOT NULL,
    id_tipo_relacion integer NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT productos_relacionados_check CHECK ((id_producto <> id_producto_relacionado))
);


--
-- Name: productos_relacionados_id_relacion_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.productos_relacionados ALTER COLUMN id_relacion ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.productos_relacionados_id_relacion_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id_rol integer NOT NULL,
    nombre character varying(30) NOT NULL,
    descripcion text
);


--
-- Name: roles_id_rol_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.roles ALTER COLUMN id_rol ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.roles_id_rol_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tipos_entrega; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipos_entrega (
    id_tipo_entrega integer NOT NULL,
    nombre character varying(50) NOT NULL,
    descripcion text
);


--
-- Name: tipos_entrega_id_tipo_entrega_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tipos_entrega ALTER COLUMN id_tipo_entrega ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tipos_entrega_id_tipo_entrega_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tipos_notificacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipos_notificacion (
    id_tipo_notificacion integer NOT NULL,
    nombre character varying(50) NOT NULL,
    descripcion text
);


--
-- Name: tipos_notificacion_id_tipo_notificacion_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tipos_notificacion ALTER COLUMN id_tipo_notificacion ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tipos_notificacion_id_tipo_notificacion_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tipos_relacion_producto; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipos_relacion_producto (
    id_tipo_relacion integer NOT NULL,
    nombre character varying(50) NOT NULL,
    descripcion text
);


--
-- Name: tipos_relacion_producto_id_tipo_relacion_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tipos_relacion_producto ALTER COLUMN id_tipo_relacion ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tipos_relacion_producto_id_tipo_relacion_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuarios (
    id_usuario integer NOT NULL,
    nombre_completo character varying(150) NOT NULL,
    email character varying(255) NOT NULL,
    telefono character varying(15),
    id_rol integer DEFAULT 1 NOT NULL,
    estado boolean DEFAULT true NOT NULL,
    fecha_registro timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    firebase_uid character varying(128) NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_usuario_email CHECK ((((email)::text = lower(TRIM(BOTH FROM email))) AND ((email)::text ~ '^[^[:space:]@]+@[^[:space:]@]+$'::text))),
    CONSTRAINT chk_usuario_nombre CHECK ((length(TRIM(BOTH FROM nombre_completo)) > 0)),
    CONSTRAINT chk_usuario_telefono CHECK (((telefono IS NULL) OR (length(TRIM(BOTH FROM telefono)) > 0)))
);


--
-- Name: usuarios_id_usuario_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.usuarios ALTER COLUMN id_usuario ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.usuarios_id_usuario_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: vw_clientes_frecuentes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_clientes_frecuentes AS
 SELECT u.id_usuario,
    u.nombre_completo AS cliente,
    count(DISTINCT pe.id_pedido) AS compras,
    sum(pg.monto) AS total_comprado,
    max(pg.fecha_pago) AS ultima_compra
   FROM ((((public.usuarios u
     JOIN public.roles r ON ((r.id_rol = u.id_rol)))
     JOIN public.pedidos pe ON ((pe.id_usuario = u.id_usuario)))
     JOIN public.pagos pg ON ((pg.id_pedido = pe.id_pedido)))
     JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
  WHERE (((r.nombre)::text = 'CLIENTE'::text) AND ((ep.nombre)::text = 'APROBADO'::text))
  GROUP BY u.id_usuario, u.nombre_completo;


--
-- Name: vw_estado_inventario; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_estado_inventario AS
 SELECT p.id_producto,
    p.sku,
    p.nombre AS producto,
    p.marca,
    c.nombre AS categoria,
    e.nombre AS estado_producto,
    p.precio,
    p.stock,
    p.stock_minimo,
    ((p.stock)::numeric * p.precio) AS valor_stock_precio_venta,
        CASE
            WHEN (p.stock = 0) THEN 'AGOTADO'::text
            WHEN (p.stock <= p.stock_minimo) THEN 'STOCK_BAJO'::text
            ELSE 'DISPONIBLE'::text
        END AS disponibilidad,
    (EXISTS ( SELECT 1
           FROM public.alertas_stock a
          WHERE ((a.id_producto = p.id_producto) AND (a.fecha_resolucion IS NULL)))) AS tiene_alerta_activa
   FROM ((public.productos p
     JOIN public.categorias c ON ((c.id_categoria = p.id_categoria)))
     JOIN public.estados_producto e ON ((e.id_estado_producto = p.id_estado_producto)));


--
-- Name: vw_pedidos_por_estado; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_pedidos_por_estado AS
 SELECT ((p.fecha_pedido AT TIME ZONE 'America/Lima'::text))::date AS fecha,
    e.nombre AS estado,
    count(*) AS cantidad_pedidos,
    sum(p.total) AS importe_pedidos
   FROM (public.pedidos p
     JOIN public.estados_pedido e ON ((e.id_estado_pedido = p.id_estado_pedido)))
  GROUP BY (((p.fecha_pedido AT TIME ZONE 'America/Lima'::text))::date), e.nombre;


--
-- Name: vw_productos_mas_vendidos; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_productos_mas_vendidos AS
 SELECT pr.id_producto,
    pr.sku,
    pr.nombre AS producto,
    c.nombre AS categoria,
    sum(pd.cantidad) AS unidades_vendidas,
    sum(pd.subtotal) AS importe_bruto,
    count(DISTINCT pe.id_pedido) AS cantidad_pedidos
   FROM (((public.pedido_detalle pd
     JOIN public.productos pr ON ((pr.id_producto = pd.id_producto)))
     JOIN public.categorias c ON ((c.id_categoria = pr.id_categoria)))
     JOIN public.pedidos pe ON ((pe.id_pedido = pd.id_pedido)))
  WHERE (EXISTS ( SELECT 1
           FROM (public.pagos pg
             JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
          WHERE ((pg.id_pedido = pe.id_pedido) AND ((ep.nombre)::text = 'APROBADO'::text))))
  GROUP BY pr.id_producto, pr.sku, pr.nombre, c.nombre;


--
-- Name: vw_rendimiento_cupones; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_rendimiento_cupones AS
 SELECT ((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date AS fecha,
    c.codigo,
    c.nombre AS cupon,
    c.tipo_descuento,
    count(DISTINCT pe.id_pedido) AS veces_utilizado,
    sum(pe.descuento) AS descuentos_productos,
    sum(pg.monto) AS ingresos_generados
   FROM (((public.cupones c
     JOIN public.pedidos pe ON (((pe.codigo_cupon)::text = (c.codigo)::text)))
     JOIN public.pagos pg ON ((pg.id_pedido = pe.id_pedido)))
     JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
  WHERE ((ep.nombre)::text = 'APROBADO'::text)
  GROUP BY (((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date), c.codigo, c.nombre, c.tipo_descuento;


--
-- Name: vw_resumen_dashboard; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_resumen_dashboard AS
 SELECT ( SELECT COALESCE(sum(pg.monto), (0)::numeric) AS "coalesce"
           FROM (public.pagos pg
             JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
          WHERE ((ep.nombre)::text = 'APROBADO'::text)) AS ingresos_totales,
    ( SELECT count(*) AS count
           FROM public.pedidos) AS total_pedidos,
    ( SELECT count(DISTINCT pg.id_pedido) AS count
           FROM (public.pagos pg
             JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
          WHERE ((ep.nombre)::text = 'APROBADO'::text)) AS pedidos_pagados,
    ( SELECT count(*) AS count
           FROM public.productos) AS total_productos,
    ( SELECT count(*) AS count
           FROM (public.usuarios u
             JOIN public.roles r ON ((r.id_rol = u.id_rol)))
          WHERE ((r.nombre)::text = 'CLIENTE'::text)) AS total_clientes,
    ( SELECT count(*) AS count
           FROM public.productos
          WHERE (productos.stock = 0)) AS productos_agotados,
    ( SELECT count(*) AS count
           FROM public.productos
          WHERE ((productos.stock > 0) AND (productos.stock <= productos.stock_minimo))) AS productos_stock_bajo,
    ( SELECT COALESCE(sum(productos.stock), (0)::bigint) AS "coalesce"
           FROM public.productos) AS total_unidades_stock,
    ( SELECT count(*) AS count
           FROM public.alertas_stock
          WHERE (alertas_stock.fecha_resolucion IS NULL)) AS alertas_activas,
    ( SELECT (COALESCE(avg(pg.monto), (0)::numeric))::numeric(12,2) AS "coalesce"
           FROM (public.pagos pg
             JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
          WHERE ((ep.nombre)::text = 'APROBADO'::text)) AS ticket_promedio;


--
-- Name: vw_ventas_diarias; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_ventas_diarias AS
 SELECT ((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date AS fecha,
    count(DISTINCT pg.id_pedido) AS cantidad_ventas,
    sum(pg.monto) AS ingresos,
    sum(p.descuento) AS descuentos_productos,
    sum(p.costo_envio) AS ingresos_envio
   FROM ((public.pagos pg
     JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
     JOIN public.pedidos p ON ((p.id_pedido = pg.id_pedido)))
  WHERE ((ep.nombre)::text = 'APROBADO'::text)
  GROUP BY (((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date);


--
-- Name: vw_ventas_mensuales; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_ventas_mensuales AS
 SELECT (date_trunc('month'::text, (fecha)::timestamp with time zone))::date AS mes,
    (sum(cantidad_ventas))::bigint AS cantidad_ventas,
    sum(ingresos) AS ingresos,
    sum(descuentos_productos) AS descuentos_productos,
    sum(ingresos_envio) AS ingresos_envio
   FROM public.vw_ventas_diarias
  GROUP BY ((date_trunc('month'::text, (fecha)::timestamp with time zone))::date);


--
-- Name: vw_ventas_por_categoria; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_ventas_por_categoria AS
 SELECT ((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date AS fecha,
    c.id_categoria,
    c.nombre AS categoria,
    sum(pd.cantidad) AS unidades_vendidas,
    sum(pd.subtotal) AS importe_bruto,
    count(DISTINCT pe.id_pedido) AS cantidad_pedidos
   FROM (((((public.pedido_detalle pd
     JOIN public.productos pr ON ((pr.id_producto = pd.id_producto)))
     JOIN public.categorias c ON ((c.id_categoria = pr.id_categoria)))
     JOIN public.pedidos pe ON ((pe.id_pedido = pd.id_pedido)))
     JOIN public.pagos pg ON ((pg.id_pedido = pe.id_pedido)))
     JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
  WHERE ((ep.nombre)::text = 'APROBADO'::text)
  GROUP BY (((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date), c.id_categoria, c.nombre;


--
-- Name: vw_ventas_por_metodo_pago; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_ventas_por_metodo_pago AS
 SELECT ((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date AS fecha,
    mp.id_metodo_pago,
    mp.nombre AS metodo_pago,
    count(*) AS cantidad_pagos,
    sum(pg.monto) AS ingresos
   FROM ((public.pagos pg
     JOIN public.metodos_pago mp ON ((mp.id_metodo_pago = pg.id_metodo_pago)))
     JOIN public.estados_pago ep ON ((ep.id_estado_pago = pg.id_estado_pago)))
  WHERE ((ep.nombre)::text = 'APROBADO'::text)
  GROUP BY (((pg.fecha_pago AT TIME ZONE 'America/Lima'::text))::date), mp.id_metodo_pago, mp.nombre;


--
-- Name: alertas_stock alertas_stock_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alertas_stock
    ADD CONSTRAINT alertas_stock_pkey PRIMARY KEY (id_alerta);


--
-- Name: carrito_detalle carrito_detalle_id_carrito_id_producto_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito_detalle
    ADD CONSTRAINT carrito_detalle_id_carrito_id_producto_key UNIQUE (id_carrito, id_producto);


--
-- Name: carrito_detalle carrito_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito_detalle
    ADD CONSTRAINT carrito_detalle_pkey PRIMARY KEY (id_detalle);


--
-- Name: carrito carrito_id_usuario_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito
    ADD CONSTRAINT carrito_id_usuario_key UNIQUE (id_usuario);


--
-- Name: carrito carrito_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito
    ADD CONSTRAINT carrito_pkey PRIMARY KEY (id_carrito);


--
-- Name: categorias categorias_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_nombre_key UNIQUE (nombre);


--
-- Name: categorias categorias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_pkey PRIMARY KEY (id_categoria);


--
-- Name: cupones cupones_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cupones
    ADD CONSTRAINT cupones_codigo_key UNIQUE (codigo);


--
-- Name: cupones cupones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cupones
    ADD CONSTRAINT cupones_pkey PRIMARY KEY (id_cupon);


--
-- Name: estados_pago estados_pago_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estados_pago
    ADD CONSTRAINT estados_pago_nombre_key UNIQUE (nombre);


--
-- Name: estados_pago estados_pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estados_pago
    ADD CONSTRAINT estados_pago_pkey PRIMARY KEY (id_estado_pago);


--
-- Name: estados_pedido estados_pedido_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estados_pedido
    ADD CONSTRAINT estados_pedido_nombre_key UNIQUE (nombre);


--
-- Name: estados_pedido estados_pedido_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estados_pedido
    ADD CONSTRAINT estados_pedido_pkey PRIMARY KEY (id_estado_pedido);


--
-- Name: estados_producto estados_producto_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estados_producto
    ADD CONSTRAINT estados_producto_nombre_key UNIQUE (nombre);


--
-- Name: estados_producto estados_producto_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estados_producto
    ADD CONSTRAINT estados_producto_pkey PRIMARY KEY (id_estado_producto);


--
-- Name: favoritos favoritos_id_usuario_id_producto_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favoritos
    ADD CONSTRAINT favoritos_id_usuario_id_producto_key UNIQUE (id_usuario, id_producto);


--
-- Name: favoritos favoritos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favoritos
    ADD CONSTRAINT favoritos_pkey PRIMARY KEY (id_favorito);


--
-- Name: historial_consultas historial_consultas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_consultas
    ADD CONSTRAINT historial_consultas_pkey PRIMARY KEY (id_consulta);


--
-- Name: historial_estados_pedido historial_estados_pedido_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_estados_pedido
    ADD CONSTRAINT historial_estados_pedido_pkey PRIMARY KEY (id_historial);


--
-- Name: imagenes_producto imagenes_producto_id_producto_orden_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imagenes_producto
    ADD CONSTRAINT imagenes_producto_id_producto_orden_key UNIQUE (id_producto, orden);


--
-- Name: imagenes_producto imagenes_producto_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imagenes_producto
    ADD CONSTRAINT imagenes_producto_pkey PRIMARY KEY (id_imagen);


--
-- Name: metodos_pago metodos_pago_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodos_pago
    ADD CONSTRAINT metodos_pago_nombre_key UNIQUE (nombre);


--
-- Name: metodos_pago metodos_pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodos_pago
    ADD CONSTRAINT metodos_pago_pkey PRIMARY KEY (id_metodo_pago);


--
-- Name: movimientos_inventario movimientos_inventario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_pkey PRIMARY KEY (id_movimiento);


--
-- Name: notificaciones notificaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_pkey PRIMARY KEY (id_notificacion);


--
-- Name: pagos pagos_clave_idempotencia_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_clave_idempotencia_key UNIQUE (clave_idempotencia);


--
-- Name: pagos pagos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_pkey PRIMARY KEY (id_pago);


--
-- Name: pagos pagos_referencia_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_referencia_key UNIQUE (referencia);


--
-- Name: pedido_detalle pedido_detalle_id_pedido_id_producto_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedido_detalle
    ADD CONSTRAINT pedido_detalle_id_pedido_id_producto_key UNIQUE (id_pedido, id_producto);


--
-- Name: pedido_detalle pedido_detalle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedido_detalle
    ADD CONSTRAINT pedido_detalle_pkey PRIMARY KEY (id_detalle);


--
-- Name: pedidos pedidos_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_codigo_key UNIQUE (codigo);


--
-- Name: pedidos pedidos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_pkey PRIMARY KEY (id_pedido);


--
-- Name: productos productos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos
    ADD CONSTRAINT productos_pkey PRIMARY KEY (id_producto);


--
-- Name: productos_relacionados productos_relacionados_id_producto_id_producto_relacionado__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_relacionados
    ADD CONSTRAINT productos_relacionados_id_producto_id_producto_relacionado__key UNIQUE (id_producto, id_producto_relacionado, id_tipo_relacion);


--
-- Name: productos_relacionados productos_relacionados_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_relacionados
    ADD CONSTRAINT productos_relacionados_pkey PRIMARY KEY (id_relacion);


--
-- Name: productos productos_sku_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos
    ADD CONSTRAINT productos_sku_key UNIQUE (sku);


--
-- Name: roles roles_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_nombre_key UNIQUE (nombre);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id_rol);


--
-- Name: tipos_entrega tipos_entrega_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_entrega
    ADD CONSTRAINT tipos_entrega_nombre_key UNIQUE (nombre);


--
-- Name: tipos_entrega tipos_entrega_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_entrega
    ADD CONSTRAINT tipos_entrega_pkey PRIMARY KEY (id_tipo_entrega);


--
-- Name: tipos_notificacion tipos_notificacion_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_notificacion
    ADD CONSTRAINT tipos_notificacion_nombre_key UNIQUE (nombre);


--
-- Name: tipos_notificacion tipos_notificacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_notificacion
    ADD CONSTRAINT tipos_notificacion_pkey PRIMARY KEY (id_tipo_notificacion);


--
-- Name: tipos_relacion_producto tipos_relacion_producto_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_relacion_producto
    ADD CONSTRAINT tipos_relacion_producto_nombre_key UNIQUE (nombre);


--
-- Name: tipos_relacion_producto tipos_relacion_producto_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_relacion_producto
    ADD CONSTRAINT tipos_relacion_producto_pkey PRIMARY KEY (id_tipo_relacion);


--
-- Name: usuarios usuarios_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_email_key UNIQUE (email);


--
-- Name: usuarios usuarios_firebase_uid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_firebase_uid_key UNIQUE (firebase_uid);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id_usuario);


--
-- Name: idx_alertas_producto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_alertas_producto ON public.alertas_stock USING btree (id_producto);


--
-- Name: idx_carrito_detalle_producto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_carrito_detalle_producto ON public.carrito_detalle USING btree (id_producto);


--
-- Name: idx_consultas_producto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_consultas_producto ON public.historial_consultas USING btree (id_producto);


--
-- Name: idx_consultas_usuario_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_consultas_usuario_fecha ON public.historial_consultas USING btree (id_usuario, fecha_consulta DESC);


--
-- Name: idx_favoritos_producto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_favoritos_producto ON public.favoritos USING btree (id_producto);


--
-- Name: idx_historial_pedido_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_historial_pedido_fecha ON public.historial_estados_pedido USING btree (id_pedido, fecha_cambio);


--
-- Name: idx_movimientos_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_movimientos_pedido ON public.movimientos_inventario USING btree (id_pedido);


--
-- Name: idx_movimientos_producto_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_movimientos_producto_fecha ON public.movimientos_inventario USING btree (id_producto, fecha_movimiento);


--
-- Name: idx_movimientos_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_movimientos_usuario ON public.movimientos_inventario USING btree (id_usuario);


--
-- Name: idx_notificaciones_alerta; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notificaciones_alerta ON public.notificaciones USING btree (id_alerta);


--
-- Name: idx_notificaciones_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notificaciones_pedido ON public.notificaciones USING btree (id_pedido);


--
-- Name: idx_notificaciones_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notificaciones_usuario ON public.notificaciones USING btree (id_usuario, leida);


--
-- Name: idx_pagos_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pagos_estado ON public.pagos USING btree (id_estado_pago);


--
-- Name: idx_pagos_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pagos_fecha ON public.pagos USING btree (fecha_pago);


--
-- Name: idx_pagos_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pagos_pedido ON public.pagos USING btree (id_pedido);


--
-- Name: idx_pedido_detalle_producto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pedido_detalle_producto ON public.pedido_detalle USING btree (id_producto);


--
-- Name: idx_pedidos_cupon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pedidos_cupon ON public.pedidos USING btree (codigo_cupon);


--
-- Name: idx_pedidos_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pedidos_estado ON public.pedidos USING btree (id_estado_pedido);


--
-- Name: idx_pedidos_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pedidos_fecha ON public.pedidos USING btree (fecha_pedido);


--
-- Name: idx_pedidos_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pedidos_usuario ON public.pedidos USING btree (id_usuario);


--
-- Name: idx_productos_categoria; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_productos_categoria ON public.productos USING btree (id_categoria);


--
-- Name: idx_productos_especificaciones; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_productos_especificaciones ON public.productos USING gin (especificaciones_tecnicas);


--
-- Name: idx_productos_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_productos_estado ON public.productos USING btree (id_estado_producto);


--
-- Name: idx_productos_marca; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_productos_marca ON public.productos USING btree (marca);


--
-- Name: idx_productos_precio; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_productos_precio ON public.productos USING btree (precio);


--
-- Name: idx_relacion_producto_relacionado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_relacion_producto_relacionado ON public.productos_relacionados USING btree (id_producto_relacionado);


--
-- Name: idx_relacion_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_relacion_tipo ON public.productos_relacionados USING btree (id_tipo_relacion);


--
-- Name: uq_alerta_activa_producto; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_alerta_activa_producto ON public.alertas_stock USING btree (id_producto) WHERE (fecha_resolucion IS NULL);


--
-- Name: uq_pago_aprobado_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pago_aprobado_pedido ON public.pagos USING btree (id_pedido) WHERE (id_estado_pago = 2);


--
-- Name: carrito trg_carrito_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_carrito_actualizacion BEFORE UPDATE ON public.carrito FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_fecha();


--
-- Name: carrito_detalle trg_carrito_detalle_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_carrito_detalle_actualizacion AFTER INSERT OR DELETE OR UPDATE ON public.carrito_detalle FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_carrito();


--
-- Name: cupones trg_cupones_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cupones_actualizacion BEFORE UPDATE ON public.cupones FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_fecha();


--
-- Name: pagos trg_pagos_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_pagos_actualizacion BEFORE UPDATE ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_fecha();


--
-- Name: pedidos trg_pedidos_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_pedidos_actualizacion BEFORE UPDATE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_fecha();


--
-- Name: productos trg_productos_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_productos_actualizacion BEFORE UPDATE ON public.productos FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_fecha();


--
-- Name: usuarios trg_usuarios_actualizacion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_usuarios_actualizacion BEFORE UPDATE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.fn_actualizar_fecha();


--
-- Name: pedidos trg_validar_entrega; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validar_entrega BEFORE INSERT OR UPDATE ON public.pedidos FOR EACH ROW EXECUTE FUNCTION public.fn_validar_entrega();


--
-- Name: alertas_stock alertas_stock_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alertas_stock
    ADD CONSTRAINT alertas_stock_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE RESTRICT;


--
-- Name: carrito_detalle carrito_detalle_id_carrito_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito_detalle
    ADD CONSTRAINT carrito_detalle_id_carrito_fkey FOREIGN KEY (id_carrito) REFERENCES public.carrito(id_carrito) ON DELETE CASCADE;


--
-- Name: carrito_detalle carrito_detalle_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito_detalle
    ADD CONSTRAINT carrito_detalle_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE RESTRICT;


--
-- Name: carrito carrito_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrito
    ADD CONSTRAINT carrito_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE;


--
-- Name: favoritos favoritos_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favoritos
    ADD CONSTRAINT favoritos_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE CASCADE;


--
-- Name: favoritos favoritos_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favoritos
    ADD CONSTRAINT favoritos_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE;


--
-- Name: pedidos fk_pedidos_cupon; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT fk_pedidos_cupon FOREIGN KEY (codigo_cupon) REFERENCES public.cupones(codigo) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: historial_consultas historial_consultas_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_consultas
    ADD CONSTRAINT historial_consultas_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE CASCADE;


--
-- Name: historial_consultas historial_consultas_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_consultas
    ADD CONSTRAINT historial_consultas_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE;


--
-- Name: historial_estados_pedido historial_estados_pedido_id_estado_anterior_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_estados_pedido
    ADD CONSTRAINT historial_estados_pedido_id_estado_anterior_fkey FOREIGN KEY (id_estado_anterior) REFERENCES public.estados_pedido(id_estado_pedido);


--
-- Name: historial_estados_pedido historial_estados_pedido_id_estado_nuevo_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_estados_pedido
    ADD CONSTRAINT historial_estados_pedido_id_estado_nuevo_fkey FOREIGN KEY (id_estado_nuevo) REFERENCES public.estados_pedido(id_estado_pedido);


--
-- Name: historial_estados_pedido historial_estados_pedido_id_pedido_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_estados_pedido
    ADD CONSTRAINT historial_estados_pedido_id_pedido_fkey FOREIGN KEY (id_pedido) REFERENCES public.pedidos(id_pedido) ON DELETE RESTRICT;


--
-- Name: historial_estados_pedido historial_estados_pedido_id_usuario_responsable_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial_estados_pedido
    ADD CONSTRAINT historial_estados_pedido_id_usuario_responsable_fkey FOREIGN KEY (id_usuario_responsable) REFERENCES public.usuarios(id_usuario) ON DELETE RESTRICT;


--
-- Name: imagenes_producto imagenes_producto_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imagenes_producto
    ADD CONSTRAINT imagenes_producto_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE CASCADE;


--
-- Name: movimientos_inventario movimientos_inventario_id_pedido_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_id_pedido_fkey FOREIGN KEY (id_pedido) REFERENCES public.pedidos(id_pedido) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario movimientos_inventario_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE RESTRICT;


--
-- Name: movimientos_inventario movimientos_inventario_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.movimientos_inventario
    ADD CONSTRAINT movimientos_inventario_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE RESTRICT;


--
-- Name: notificaciones notificaciones_id_alerta_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_id_alerta_fkey FOREIGN KEY (id_alerta) REFERENCES public.alertas_stock(id_alerta) ON DELETE RESTRICT;


--
-- Name: notificaciones notificaciones_id_pedido_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_id_pedido_fkey FOREIGN KEY (id_pedido) REFERENCES public.pedidos(id_pedido) ON DELETE RESTRICT;


--
-- Name: notificaciones notificaciones_id_tipo_notificacion_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_id_tipo_notificacion_fkey FOREIGN KEY (id_tipo_notificacion) REFERENCES public.tipos_notificacion(id_tipo_notificacion);


--
-- Name: notificaciones notificaciones_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE;


--
-- Name: pagos pagos_id_estado_pago_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_id_estado_pago_fkey FOREIGN KEY (id_estado_pago) REFERENCES public.estados_pago(id_estado_pago);


--
-- Name: pagos pagos_id_metodo_pago_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_id_metodo_pago_fkey FOREIGN KEY (id_metodo_pago) REFERENCES public.metodos_pago(id_metodo_pago);


--
-- Name: pagos pagos_id_pedido_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_id_pedido_fkey FOREIGN KEY (id_pedido) REFERENCES public.pedidos(id_pedido) ON DELETE RESTRICT;


--
-- Name: pedido_detalle pedido_detalle_id_pedido_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedido_detalle
    ADD CONSTRAINT pedido_detalle_id_pedido_fkey FOREIGN KEY (id_pedido) REFERENCES public.pedidos(id_pedido) ON DELETE RESTRICT;


--
-- Name: pedido_detalle pedido_detalle_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedido_detalle
    ADD CONSTRAINT pedido_detalle_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE RESTRICT;


--
-- Name: pedidos pedidos_id_estado_pedido_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_id_estado_pedido_fkey FOREIGN KEY (id_estado_pedido) REFERENCES public.estados_pedido(id_estado_pedido);


--
-- Name: pedidos pedidos_id_tipo_entrega_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_id_tipo_entrega_fkey FOREIGN KEY (id_tipo_entrega) REFERENCES public.tipos_entrega(id_tipo_entrega);


--
-- Name: pedidos pedidos_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pedidos
    ADD CONSTRAINT pedidos_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE RESTRICT;


--
-- Name: productos productos_id_categoria_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos
    ADD CONSTRAINT productos_id_categoria_fkey FOREIGN KEY (id_categoria) REFERENCES public.categorias(id_categoria);


--
-- Name: productos productos_id_estado_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos
    ADD CONSTRAINT productos_id_estado_producto_fkey FOREIGN KEY (id_estado_producto) REFERENCES public.estados_producto(id_estado_producto);


--
-- Name: productos_relacionados productos_relacionados_id_producto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_relacionados
    ADD CONSTRAINT productos_relacionados_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES public.productos(id_producto) ON DELETE CASCADE;


--
-- Name: productos_relacionados productos_relacionados_id_producto_relacionado_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_relacionados
    ADD CONSTRAINT productos_relacionados_id_producto_relacionado_fkey FOREIGN KEY (id_producto_relacionado) REFERENCES public.productos(id_producto) ON DELETE CASCADE;


--
-- Name: productos_relacionados productos_relacionados_id_tipo_relacion_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.productos_relacionados
    ADD CONSTRAINT productos_relacionados_id_tipo_relacion_fkey FOREIGN KEY (id_tipo_relacion) REFERENCES public.tipos_relacion_producto(id_tipo_relacion);


--
-- Name: usuarios usuarios_id_rol_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_id_rol_fkey FOREIGN KEY (id_rol) REFERENCES public.roles(id_rol);


--
-- PostgreSQL database dump complete
--

\unrestrict 8DJZfJEsXB1eRoGYYKMye3IHAplgt1wcThgdUw561KbFLUaLYz8bniPrRixUsSC
