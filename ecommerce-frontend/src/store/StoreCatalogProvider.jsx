import { StoreCatalogContext, useStoreRequest } from "./storeContext.js";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";

export function StoreCatalogProvider({ children }) {
  const categories = useStoreRequest(apiProductRepository.categories);
  return <StoreCatalogContext.Provider value={categories}>{children}</StoreCatalogContext.Provider>;
}
