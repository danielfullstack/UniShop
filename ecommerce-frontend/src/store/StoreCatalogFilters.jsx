import { useState } from "react";
import { Link } from "react-router-dom";
import { availabilityLabels, priceRangeIssue } from "./catalogFilters.js";

export default function StoreCatalogFilters({ applied, categories, brands, onApply }) {
  const [error, setError] = useState("");
  const [category, setCategory] = useState(applied.categoria);
  const [brand, setBrand] = useState(applied.marca);

  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const issue = priceRangeIssue(values.precioMin, values.precioMax);
    setError(issue);
    if (issue) return;
    onApply({ ...values, oferta: values.oferta ?? "" });
  }

  const brandOptions = brands.data?.map(({ nombre }) => nombre) ?? [];
  const selectedBrand = brandOptions.find((name) => name.toLowerCase() === brand.toLowerCase()) ?? brand;
  const hasCategory = categories.data?.some(({ id }) => String(id) === category);
  return <form className="store-filter-form" onSubmit={submit}>
    <label>Categoría
      <select name="categoria" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Todas las categorías</option>
        {category && !hasCategory && <option value={category}>Categoría seleccionada</option>}
        {categories.data?.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
      </select>
    </label>
    {categories.error && <button type="button" className="store-filter-retry" onClick={categories.retry}>Reintentar categorías</button>}
    <label>Marca
      <select name="marca" value={selectedBrand} onChange={(event) => setBrand(event.target.value)}>
        <option value="">Todas las marcas</option>
        {selectedBrand && !brandOptions.includes(selectedBrand) && <option value={selectedBrand}>{selectedBrand}</option>}
        {brandOptions.map((name) => <option value={name} key={name}>{name}</option>)}
      </select>
    </label>
    {brands.error && <button type="button" className="store-filter-retry" onClick={brands.retry}>Reintentar marcas</button>}
    <fieldset className="store-filter-prices">
      <legend>Rango de precios</legend>
      <label>Desde (S/)<input name="precioMin" type="number" min="0" max="99999999.99" step="0.01" inputMode="decimal"
        defaultValue={applied.precioMin} placeholder="0" aria-describedby={error ? "store-price-issue" : undefined} /></label>
      <label>Hasta (S/)<input name="precioMax" type="number" min="0" max="99999999.99" step="0.01" inputMode="decimal"
        defaultValue={applied.precioMax} placeholder="Máximo" aria-describedby={error ? "store-price-issue" : undefined} /></label>
      {error && <p id="store-price-issue" role="alert">{error}</p>}
    </fieldset>
    <label>Disponibilidad
      <select name="disponibilidad" defaultValue={applied.disponibilidad}>
        <option value="">Todas</option>
        {Object.entries(availabilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="store-filter-check"><input type="checkbox" name="oferta" value="true" defaultChecked={Boolean(applied.oferta)} /> Solo ofertas</label>
    <button className="store-button" type="submit">Aplicar filtros</button>
    <Link className="store-filter-clear" to="/catalogo">Limpiar filtros</Link>
  </form>;
}
