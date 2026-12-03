import { can } from "./modules.js";
import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { useAdminQuery } from "./useAdminQuery.js";

export default function AdminCategories() {
  const { api, onAccessError,grants } = useOutletContext();
  const query = useAdminQuery(api.categories, onAccessError);
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const open = (category) => { setEditor(category); setError(""); setMessage(""); };
  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nombre = form.get("nombre").trim().replace(/\s+/gu, " ");
    if (!nombre) { setError("Ingresa el nombre de la categoría."); return; }
    const body = { nombre, descripcion: form.get("descripcion").trim() || null };
    if (editor.id) body.version = editor.version;
    setError("");
    setSaving(true);
    try {
      const saved = await api.saveCategory(editor.id, body);
      setMessage(editor.id ? `Se actualizó ${saved.nombre}.` : `Se creó ${saved.nombre}.`);
      setEditor(null);
      query.refresh();
    } catch (failure) {
      onAccessError(failure);
      setError(adminErrorMessage(failure));
      if (failure?.code === "STALE_VERSION") query.refresh();
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="manage-card">
      <div className="manage-title">
        <div><h1>Categorías</h1>{query.data && <p>{query.data.length} categorías</p>}</div>
        {can(grants,"categorias.gestionar") && <button type="button" className="manage-primary" disabled={saving} onClick={() => open({})}>Nueva categoría</button>}
      </div>
      {message && <p role="status" className="manage-success">{message}</p>}
      {error && <p role="alert" className="manage-error">{error}</p>}
      {editor && (
        <form className="manage-editor manage-form" key={`${editor.id ?? "new"}:${editor.version ?? ""}`} onSubmit={submit}>
          <h2>{editor.id ? `Editar ${editor.nombre}` : "Nueva categoría"}</h2>
          <fieldset className="manage-fields" disabled={saving}>
            <label>Nombre<input name="nombre" required maxLength={100} defaultValue={editor.nombre} /></label>
            <label className="manage-wide">Descripción<textarea name="descripcion" maxLength={3000}
              defaultValue={editor.descripcion ?? ""} /></label>
          </fieldset>
          <div className="manage-actions">
            <button type="submit" className="manage-primary" disabled={saving}>{saving ? "Guardando…" : "Guardar categoría"}</button>
            <button type="button" disabled={saving} onClick={() => open(null)}>Cancelar</button>
          </div>
        </form>
      )}
      {query.loading && <p role="status">Cargando categorías…</p>}
      {query.error && <div className="manage-actions"><p role="alert" className="manage-error">{adminErrorMessage(query.error)}</p>
        <button type="button" onClick={query.refresh}>Reintentar</button></div>}
      {query.data && <div className="manage-table-scroll" tabIndex="0" aria-label="Tabla de categorías">
        <table className="manage-table manage-category-table">
          <thead><tr><th scope="col">Nombre</th><th scope="col">Descripción</th><th scope="col">Acción</th></tr></thead>
          <tbody>{query.data.map((category) => <tr key={category.id}>
            <th scope="row">{category.nombre}</th><td>{category.descripcion || "—"}</td>
            <td>{can(grants,"categorias.gestionar") && <button type="button" disabled={saving} onClick={() => open(category)} aria-label={`Editar ${category.nombre}`}>Editar</button>}</td>
          </tr>)}</tbody>
        </table>
        {query.data.length === 0 && <p>Aún no hay categorías.</p>}
      </div>}
    </section>
  );
}
