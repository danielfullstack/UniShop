import { useLocation } from "react-router-dom";
import { apiRequest } from "../services/api/client.js";
import { StoreEditorialContext, useStoreRequest } from "./storeContext.js";

const load = (signal) => apiRequest("/inicio/secciones",{signal});
const noEditorial = () => Promise.resolve(null);

export function StoreEditorialProvider({ children }) {
  const { pathname } = useLocation();
  const request = useStoreRequest(pathname === "/" ? load : noEditorial);
  return <StoreEditorialContext.Provider value={request}>{children}</StoreEditorialContext.Provider>;
}
