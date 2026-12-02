import assert from "node:assert/strict";
import test from "node:test";
import { bannerTarget, catalogBrands, catalogLink, priceDisplay } from "../src/store/storeData.js";

test("el carrusel solo acepta rutas internas del catálogo", () => {
  const link = catalogLink({ q: "lápiz & mouse", categoria: 4 });
  assert.equal(bannerTarget(link), "/catalogo?q=l%C3%A1piz+%26+mouse&categoria=4");
  assert.equal(bannerTarget("/catalogo/24"), "/catalogo/24");
  for (const target of ["//example.invalid", "https://example.invalid/catalogo", "/catalogo/../admin",
    "/catalogo/0", "/catalogo\\@example.invalid", "/carrito", "/catalogo?x=1#fragment"]) {
    assert.equal(bannerTarget(target), null);
  }
});

test("los descuentos se derivan únicamente de precios válidos", () => {
  assert.deepEqual(priceDisplay(80, 100), { price: 80, previous: 100, percent: 20 });
  for (const previous of [null, "100", 80, 1, NaN, Infinity]) {
    assert.deepEqual(priceDisplay(80, previous), { price: 80, previous: null, percent: 0 });
  }
  assert.equal(priceDisplay(0, 100), null);
});

test("las marcas visibles se deduplican a partir de los productos", () => {
  assert.deepEqual(catalogBrands([{ marca: " Marca A " }, { marca: "marca a" }, {}, { marca: "Marca B" }]),
    ["Marca A", "Marca B"]);
});
