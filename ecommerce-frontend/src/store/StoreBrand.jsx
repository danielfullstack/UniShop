import { useState } from "react";
import { apiAssetUrl } from "../services/api/client.js";
import { useStoreEditorial } from "./storeContext.js";
import { Link } from "react-router-dom";

export default function StoreBrand({ onClick }) {
  const identity=useStoreEditorial()?.data?.identidad;
  const [failed,setFailed]=useState(null);
  const name=identity?.nombre ?? "UniShop";
  const logo=identity?.logoId;
  return <Link className="store-brand" to="/" aria-label={`${name}, inicio`} onClick={onClick}>
    {logo && failed!==logo ? <img className="store-cms-logo" src={apiAssetUrl(`/inicio/logo/${logo}`)}
      onError={()=>setFailed(logo)} alt="" width="44" height="44" />
      : <span className="store-brand-mark" aria-hidden="true">U</span>}
    {name==="UniShop" ? <span><b>Uni</b>Shop</span> : <span>{name}</span>}
  </Link>;
}
