// El catálogo experimental solo se habilita con el servidor de desarrollo de Vite.
export const experimentalCatalog = import.meta.env.DEV && import.meta.env.VITE_CATALOG_SOURCE === "postgres";
