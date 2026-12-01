import { useState } from "react";

function productPayload(form) {
  let specs;
  try {
    specs = JSON.parse(form.get("especificaciones"));
    if (!specs || Array.isArray(specs) || typeof specs !== "object" ||
        Object.keys(specs).some((key) => key.startsWith("_"))) throw new Error();
  } catch {
    throw new Error("Las especificaciones deben ser un objeto JSON sin claves reservadas que comiencen por _.");
  }
  const nombre = form.get("nombre").trim();
  if (!nombre) throw new Error("Ingresa un nombre para el producto.");
  return {
    nombre, sku: form.get("sku").trim(), marca: form.get("marca").trim() || null,
    categoriaId: Number(form.get("categoria")), stockMinimo: Number(form.get("stockMinimo")),
    precio: form.get("precio"), precioAnterior: form.get("precioAnterior") || null,
    descripcion: form.get("descripcion").trim() || null, caracteristicas: form.get("caracteristicas").trim() || null,
    especificacionesTecnicas: specs,
  };
}

export default function ProductForm({ product, categories, saving, onSave, onClose }) {
  const [validation, setValidation] = useState("");
  const submit = (event) => {
    event.preventDefault();
    let input;
    try {
      input = productPayload(new FormData(event.currentTarget));
    } catch (error) {
      setValidation(error.message);
      return;
    }
    setValidation("");
    onSave(product?.id, product ? { ...input, version: product.version } : input);
  };
  return (
    <form onSubmit={submit} className="manage-form">
      <h2>{product ? `Editar ${product.nombre}` : "Nuevo producto"}</h2>
      <fieldset className="manage-fields" disabled={saving}>
        <label>Nombre<input name="nombre" maxLength={150} required defaultValue={product?.nombre} /></label>
        <label>SKU<input name="sku" maxLength={50} pattern={"[A-Za-z0-9][A-Za-z0-9._\\-]{0,49}"} required
          defaultValue={product?.sku} readOnly={product?.estado === "ACTIVO"} /></label>
        <label>Marca<input name="marca" maxLength={100} defaultValue={product?.marca ?? ""} /></label>
        <label><span id="admin-product-category">Categoría</span><select name="categoria" aria-labelledby="admin-product-category" required defaultValue={product?.categoriaId ?? ""}>
          <option value="">Selecciona una categoría</option>
          {categories.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
        </select></label>
        <label>Precio (PEN)<input name="precio" type="number" required min="0.01" max="99999999.99" step="0.01"
          defaultValue={product?.precio} /></label>
        <label>Precio anterior (PEN)<input name="precioAnterior" type="number" min="0.01" max="99999999.99" step="0.01"
          defaultValue={product?.precioAnterior ?? ""} /></label>
        <label>Stock mínimo<input name="stockMinimo" type="number" required min="1" max="2147483647" step="1"
          defaultValue={product?.stockMinimo ?? 5} /></label>
        <label>Stock disponible<input readOnly value={product?.stock ?? 0} /></label>
        <label className="manage-wide">Descripción<textarea name="descripcion" maxLength={6000}
          defaultValue={product?.descripcion ?? ""} /></label>
        <label className="manage-wide">Características<textarea name="caracteristicas" maxLength={6000}
          defaultValue={product?.caracteristicas ?? ""} /></label>
        <label className="manage-wide">Especificaciones técnicas (JSON)<textarea name="especificaciones" spellCheck={false}
          maxLength={12000} defaultValue={JSON.stringify(product?.especificacionesTecnicas ?? {}, null, 2)} /></label>
      </fieldset>
      {validation && <p role="alert" className="manage-error">{validation}</p>}
      <div className="manage-actions">
        <button className="manage-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar producto"}</button>
        <button type="button" onClick={onClose} disabled={saving}>Cancelar</button>
      </div>
    </form>
  );
}
