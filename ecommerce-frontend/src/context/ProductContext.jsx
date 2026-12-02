import React, { createContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { experimentalCatalog } from "../config/catalog";
import { apiProductRepository } from "../repositories/ApiProductRepository";
const loadLegacy = () => import("../repositories/FirebaseProductRepository.js").then((module) => module.productRepository);

// eslint-disable-next-line react-refresh/only-export-components -- The context and its provider belong together.
export const ProductContext = createContext();

const normalizeTags = (value) => {
  const tags = Array.isArray(value) ? value : value ? String(value).split(",") : [];
  return [...new Set(tags.map((tag) => String(tag).trim()).filter(Boolean))];
};

const initialFilters = {
  searchTerm: "",
  order: "recientes",
  category: "all",
  minPrice: "",
  maxPrice: "",
  tags: [],
  onlyAvailable: false,
};

const FILTERS_STORAGE_KEY = experimentalCatalog ? "productFiltersPEN-postgres-preview" : "productFiltersPEN";
const catalogWrite = (operation) => (...args) => {
  if (experimentalCatalog) return Promise.reject(new Error("El catálogo experimental es de solo lectura."));
  return operation(...args);
};

const readFilters = () => {
  try {
    const stored = sessionStorage.getItem(FILTERS_STORAGE_KEY);
    if (!stored) return { ...initialFilters };
    const parsed = JSON.parse(stored);
    return { ...initialFilters, ...parsed, tags: normalizeTags(parsed.tags) };
  } catch {
    return { ...initialFilters };
  }
};

export function ProductProvider({ children }) {
  const { pathname } = useLocation();
  const legacyRoute = ["/productos", "/favoritos", "/carrito", "/checkout"].includes(pathname.replace(/\/$/, ""));
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState(readFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [categories, setCategories] = useState(null);
  const [page, setPage] = useState(1);
  const [pageResult, setPageResult] = useState({ data: [], meta: null });

  useEffect(() => {
    if (!legacyRoute) return undefined;
    if (experimentalCatalog) {
      const controller = new AbortController();
      const { signal } = controller;
      Promise.all([apiProductRepository.categories(signal), apiProductRepository.list({ limite: 4 }, signal)])
        .then(([rows, featured]) => {
          if (signal.aborted) return;
          setCategories(rows);
          setProducts(featured.data);
        })
        .catch(() => {
          if (signal.aborted) return;
          setError("No se pudo cargar el catálogo PostgreSQL. Intenta actualizar la página.");
          setLoading(false);
        });
      return () => controller.abort();
    }

    let cancelled = false;
    let unsubscribe;
    const fail = () => {
      if (cancelled) return;
      setError("No se pudo cargar el catálogo. Intenta actualizar la página.");
      setLoading(false);
    };
    loadLegacy().then((repository) => {
      if (cancelled) return;
      unsubscribe = repository.subscribe((rows) => {
        if (cancelled) return;
        setProducts(rows);
        setError("");
        setLoading(false);
      }, fail);
    }).catch(fail);
    return () => { cancelled = true; unsubscribe?.(); };
  }, [legacyRoute]);

  useEffect(() => {
    try {
      sessionStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // Los filtros siguen disponibles durante la sesión actual aunque storage esté bloqueado.
    }
  }, [filters]);

  useEffect(() => {
    if (!legacyRoute || !experimentalCatalog || !categories) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const categoryId = categories.find((category) => category.nombre === filters.category)?.id;
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      apiProductRepository.list({ pagina: page, filters, categoryId }, signal)
        .then((result) => {
          if (!signal.aborted) setPageResult(result);
        })
        .catch((failure) => {
          if (!signal.aborted) {
            setError(failure.status === 400
              ? "Revisa el rango de precios y los filtros."
              : "No se pudo cargar el catálogo PostgreSQL. Intenta actualizar la página.");
          }
        })
        .finally(() => { if (!signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [categories, filters, page, legacyRoute]);

  const availableCategories = useMemo(() => {
    if (experimentalCatalog) return categories?.map(({ nombre }) => nombre) ?? [];
    const values = new Set(products.map((product) => product.categoria).filter(Boolean));
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [categories, products]);

  const availableTags = useMemo(() => {
    const rows = experimentalCatalog ? [...products, ...pageResult.data] : products;
    const values = new Set([...rows.flatMap((product) => product.etiquetas || []), ...filters.tags].filter(Boolean));
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [filters.tags, pageResult.data, products]);

  const filteredProducts = useMemo(() => {
    if (experimentalCatalog) return pageResult.data;
    const term = filters.searchTerm.trim().toLowerCase();
    const min = filters.minPrice === "" ? null : Number(filters.minPrice);
    const max = filters.maxPrice === "" ? null : Number(filters.maxPrice);
    const tags = filters.tags.map((tag) => tag.toLowerCase());

    return products.filter((product) => {
      const matchesTerm = !term || product.nombre.toLowerCase().includes(term) || product.categoria.toLowerCase().includes(term);
      if (!matchesTerm) return false;
      if (filters.category !== "all" && product.categoria !== filters.category) return false;
      if (min !== null && Number.isFinite(min) && product.precio < min) return false;
      if (max !== null && Number.isFinite(max) && product.precio > max) return false;
      if (filters.onlyAvailable && product.stock <= 0) return false;
      return tags.every((tag) => product.etiquetas.some((item) => item.toLowerCase() === tag));
    });
  }, [products, filters, pageResult.data]);

  const updateFilters = (updates) => {
    setPage(1);
    setFilters((previous) => ({
      ...previous,
      ...updates,
      tags: updates.tags === undefined ? previous.tags : normalizeTags(updates.tags),
    }));
  };

  const toggleTagFilter = (tag) => {
    const value = String(tag || "").trim();
    if (!value) return;
    setPage(1);
    setFilters((previous) => {
      const exists = previous.tags.some((item) => item.toLowerCase() === value.toLowerCase());
      return {
        ...previous,
        tags: exists
          ? previous.tags.filter((item) => item.toLowerCase() !== value.toLowerCase())
          : [...previous.tags, value],
      };
    });
  };

  const resetFilters = () => { setPage(1); setFilters({ ...initialFilters }); };
  const addProduct = catalogWrite(async (product) => (await loadLegacy()).add(product));
  const updateProduct = catalogWrite(async (id, product) => (await loadLegacy()).update(id, product));
  const removeProduct = catalogWrite(async (id) => (await loadLegacy()).remove(id));
  const setStock = catalogWrite(async (id, stock) => (await loadLegacy()).setStock(id, stock));
  const decrementStock = catalogWrite(async (id, quantity) => (await loadLegacy()).decrementStocks([{ id, cantidad: quantity }]));
  const decrementStocks = catalogWrite(async (items) => (await loadLegacy()).decrementStocks(items));

  const value = {
    products,
    filteredProducts,
    pagination: experimentalCatalog ? pageResult.meta : null,
    setPage,
    filters,
    updateFilters,
    resetFilters,
    toggleTagFilter,
    availableCategories,
    availableTags,
    addProduct,
    updateProduct,
    removeProduct,
    decrementStock,
    decrementStocks,
    setStock,
    loading,
    error,
  };

  return <ProductContext.Provider value={value}>{children}</ProductContext.Provider>;
}
