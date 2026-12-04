import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { formatPEN } from "../utils/formatPEN";
import { useAdminQuery } from "./useAdminQuery.js";
import { can } from "./modules.js";
import AdminRelations from "./AdminRelations.jsx";
import ProductForm from "./ProductForm.jsx";
import AdminImages from "./AdminImages.jsx";
import ProductImport from "./ProductImport.jsx";

const stateNames = { EN_EDICION: "En edición", ACTIVO: "Activo", INACTIVO: "Inactivo" };
const defaultFilters = { q: "", categoria: "", estado: "", disponibilidad: "", orden: "recientes" };

export default function AdminProducts() {
  const { api, onAccessError,grants } = useOutletContext();
  const [filters, setFilters] = useState(defaultFilters);
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(null);
  const [showImport,setShowImport]=useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const detailRequest = useRef(null);
  const load = useCallback((signal) => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    query.set("pagina", page);
    return api.products(query, signal);
  }, [api, filters, page]);
  const query = useAdminQuery(load, onAccessError);
  const categoryQuery = useAdminQuery(can(grants,"categorias.leer") ? api.categories : apiProductRepository.categories, onAccessError);
  const categories = categoryQuery.data ?? [];

  useEffect(() => () => detailRequest.current?.abort(), []);
  const close = () => {
    detailRequest.current?.abort();
    setEditor(null);
    setError("");
  };
  const open = async (id) => {
    detailRequest.current?.abort();
    setError("");
    setMessage("");
    if (!id) {
      setEditor({ creating: true });
      return;
    }
    const controller = new AbortController();
    detailRequest.current = controller;
    setEditor({ loading: true, id });
    try {
      const product = await api.product(id, controller.signal);
      if (!controller.signal.aborted) setEditor({ product });
    } catch (failure) {
      if (controller.signal.aborted) return;
      onAccessError(failure);
      setError(adminErrorMessage(failure));
      setEditor(null);
    }
  };
  const write = async (action, success) => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const product = await action();
      success(product);
      query.refresh();
    } catch (failure) {
      onAccessError(failure);
      setError(adminErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  };
  const save = (id, body) => write(() => api.saveProduct(id, body), (product) => {
    setEditor(null);
    setMessage(id ? `${product.nombre} se actualizó.` : `${product.nombre} se creó en edición.`);
  });
  const changeState = (product) => {
    const next = product.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    const action = next === "ACTIVO" ? "Publicar" : "Desactivar";
    if (!window.confirm(`¿${action} «${product.nombre}»?`)) return;
    void write(() => api.changeState(product.id, next, product.version), (updated) => {
      setEditor({ product: updated });
      setMessage(`Estado actualizado a ${stateNames[updated.estado].toLowerCase()}.`);
    });
  };
  const meta = query.data?.meta;
  const details = editor?.product;
  const draft=!details || details.estado==="EN_EDICION";
  const rights={
    create:can(grants,"productos.crear") && can(grants,"precios.borrador"),
    fields:can(grants,draft ? "productos.editar_borrador" : "productos.editar"),
    prices:can(grants,draft ? "precios.borrador" : "precios.editar"),
    stock:can(grants,"inventario.ajustar"),
    photoUpload:can(grants,"imagenes.subir") && (draft || can(grants,"imagenes.publicados")),
    photoManage:can(grants,"imagenes.gestionar") && (draft || can(grants,"imagenes.publicados")),
    relationRead:can(grants,"relaciones.leer"),
    relationWrite:can(grants,"relaciones.gestionar"),
    change:can(grants,details?.estado==="ACTIVO" ? "productos.desactivar" : "productos.publicar"),
  };
  const blockers = details?.requisitosPublicacionPendientes ?? [];
  const refreshPublication = async (id) => {
    try {
      const updated = await api.product(id);
      setEditor((current) => current?.product?.id === updated.id && current.product.version === updated.version
        ? { product: updated } : current);
    } catch (failure) {
      onAccessError(failure);
      setError(adminErrorMessage(failure));
    }
  };
  const listError = query.error || categoryQuery.error;
  return (
    <section className="manage-card">
      <div className="manage-title">
        <div><h1>Productos</h1><p>{meta ? `${meta.total} productos` : "Catálogo administrativo"}</p></div>
        {rights.create && <div className="manage-product-actions">
          <button type="button" disabled={saving||showImport} onClick={()=>{setShowImport(false);void open();}}>Nuevo producto</button>
          <button type="button" className="manage-primary" disabled={saving||Boolean(editor)} onClick={()=>setShowImport((current)=>!current)}>
            {showImport?"Importación abierta":"Importar Excel o CSV"}</button>
        </div>}
      </div>
      {showImport&&<ProductImport api={api} onAccessError={onAccessError} onClose={()=>setShowImport(false)}
        onImported={(result)=>{query.refresh();setMessage(`${result.importados} productos quedaron en edición.`);}}/>}
      {message && <p role="status" className="manage-success">{message}</p>}
      {error && <p role="alert" className="manage-error">{error}</p>}
      {editor && (
        <div className="manage-editor">
          {editor.loading ? <p role="status">Cargando producto…</p> : (
            <>
              <ProductForm key={details ? `${details.id}:${details.version}` : "new"} product={details}
                categories={categories} rights={rights} saving={saving} onSave={save} onClose={close}
                publication={details && <div className="manage-state">
                  <span className="manage-badge" data-state={details.estado}>{stateNames[details.estado]}</span>
                  <button type="button" disabled={saving} onClick={() => open(details.id)}>Recargar ficha</button>
                  {rights.change && <button type="button" disabled={saving || (details.estado !== "ACTIVO" && blockers.length > 0)}
                    onClick={() => changeState(details)}>{details.estado === "ACTIVO" ? "Desactivar" : "Publicar"}</button>}
                  {details.estado !== "ACTIVO" && blockers.length > 0 &&
                    <ul>{blockers.map((item) => <li key={item}>{item}</li>)}</ul>}
                </div>}
                relations={details && rights.relationRead && <AdminRelations writable={rights.relationWrite} productId={details.id} api={api} onAccessError={onAccessError} />}
                images={details && <AdminImages canUpload={rights.photoUpload} canManage={rights.photoManage} key={details.id} productId={details.id} api={api}
                  onAccessError={onAccessError} onChanged={() => refreshPublication(details.id)} />} />
            </>
          )}
        </div>
      )}
      <form className="manage-filters" onReset={() => { setFilters(defaultFilters); setPage(1); }} onSubmit={(event) => {
        event.preventDefault();
        setPage(1);
        setFilters(Object.fromEntries(new FormData(event.currentTarget)));
      }}>
        <label>Buscar<input type="search" name="q" maxLength={150} placeholder="Nombre, SKU o marca" /></label>
        <label>Categoría<select name="categoria"><option value="">Todas</option>
          {categories.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
        </select></label>
        <label>Estado<select name="estado"><option value="">Todos</option>
          {Object.entries(stateNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Disponibilidad<select name="disponibilidad"><option value="">Todas</option>
          <option value="disponible">Disponible</option><option value="agotado">Agotado</option>
        </select></label>
        <label>Orden<select name="orden"><option value="recientes">Más recientes</option>
          <option value="nombre">Nombre</option><option value="precio_asc">Menor precio</option>
          <option value="precio_desc">Mayor precio</option>
        </select></label>
        <div className="manage-actions">
          <button type="submit">Aplicar filtros</button><button type="reset">Limpiar</button>
        </div>
      </form>
      {listError && <div className="manage-actions"><p role="alert" className="manage-error">{adminErrorMessage(listError)}</p>
        <button type="button" onClick={() => { query.refresh(); categoryQuery.refresh(); }}>Reintentar</button></div>}
      {query.loading && <p role="status" className="manage-skeleton">Cargando productos…</p>}
      {query.data && (
        <>
          <div className="manage-table-scroll" tabIndex="0" aria-label="Tabla de productos">
            <table className="manage-table">
              <thead><tr><th scope="col">Producto</th><th scope="col">Categoría</th><th scope="col">Precio</th>
                <th scope="col">Stock</th><th scope="col">Estado</th><th scope="col">Acción</th></tr></thead>
              <tbody>{query.data.data.map((product) => (
                <tr key={product.id}>
                  <th scope="row">{product.nombre}<small>{product.sku}</small></th>
                  <td>{product.categoria}</td><td>{formatPEN(product.precio)}</td>
                  <td>{product.stock}</td><td><span className="manage-badge" data-state={product.estado}>{stateNames[product.estado]}</span></td>
                  <td><button type="button" disabled={saving} onClick={() => open(product.id)} aria-label={`Editar ${product.nombre}`}>Editar</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {query.data.data.length === 0 && <p>No hay productos para estos filtros.</p>}
          {meta && (page > 1 || meta.paginas > 1) && <div className="manage-actions manage-pagination">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
            <span>Página {page} de {Math.max(page, meta.paginas)}</span>
            <button type="button" disabled={page >= meta.paginas} onClick={() => setPage(page + 1)}>Siguiente</button>
          </div>}
        </>
      )}
    </section>
  );
}
