import { Link } from "react-router-dom";

export default function StoreBrand({ onClick }) {
  return <Link className="store-brand" to="/" aria-label="UniShop, inicio" onClick={onClick}>
    <span className="store-brand-mark" aria-hidden="true">U</span><span><b>Uni</b>Shop</span>
  </Link>;
}
