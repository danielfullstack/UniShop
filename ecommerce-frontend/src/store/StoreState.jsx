export default function StoreState({ request, label, empty, children }) {
  if (request.loading) return <p className="store-state" role="status">Cargando {label}…</p>;
  if (request.error) return <div className="store-state store-state--error">
    <p role="alert">No pudimos cargar {label}.</p><button type="button" onClick={request.retry}>Reintentar</button>
  </div>;
  return children || <p className="store-state">{empty}</p>;
}
