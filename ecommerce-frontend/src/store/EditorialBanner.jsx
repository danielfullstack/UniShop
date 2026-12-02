import { useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { bannerTarget } from "./storeData.js";
import StoreIcon from "./StoreIcon.jsx";

const narrowScreen = () => window.matchMedia("(max-width: 600px)");
function subscribeScreen(callback) {
  const media = narrowScreen();
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function BannerImage({ image, priority }) {
  const mobile = useSyncExternalStore(subscribeScreen, () => narrowScreen().matches, () => false);
  if (!image?.desktop) return null;
  return <picture>
    {image.mobile && <source media="(max-width: 600px)" srcSet={image.mobile} />}
    <img src={image.desktop} alt={(mobile && image.mobile ? image.mobileAlt : null) ?? image.alt ?? ""} width={image.width ?? 1080} height={image.height ?? 720}
      onError={image.onError} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />
  </picture>;
}

export default function EditorialBanner({ banner, className = "" }) {
  const target = bannerTarget(banner.target);
  const contents = <>
    <BannerImage image={banner.image} />
    <div className="store-banner-copy">
      <h2>{banner.title}</h2>
      {banner.subtitle && <p>{banner.subtitle}</p>}
      {target && banner.action && <span>{banner.action} <StoreIcon name="chevron" size={15} /></span>}
    </div>
  </>;
  return target && banner.action ? <Link to={target} className={`store-banner ${className}`}>{contents}</Link>
    : <article className={`store-banner ${className}`}>{contents}</article>;
}
