import { Link } from "react-router-dom";
import StoreIcon from "./StoreIcon.jsx";

export default function StoreBreadcrumb({ items }) {
  return <nav className="store-breadcrumb" aria-label="Ruta de navegación">
    <ol>
      {items.map(({ name, to }, index) => <li key={`${index}-${name}`}>
        {index > 0 && <StoreIcon name="chevron" size={15} />}
        {to ? <Link to={to}>{name}</Link> : <span aria-current="page">{name}</span>}
      </li>)}
    </ol>
  </nav>;
}
