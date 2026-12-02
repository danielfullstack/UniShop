import { Link } from "react-router-dom";
import { bannerTarget } from "./storeData.js";
import StoreIcon from "./StoreIcon.jsx";

export function BannerImage({ image, priority }) {
  if (!image?.desktop) return null;
  return <picture>
    {image.mobile && <source media="(max-width: 600px)" srcSet={image.mobile} />}
    <img src={image.desktop} alt={image.alt ?? ""} width={image.width ?? 1080} height={image.height ?? 720}
      loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />
  </picture>;
}

export default function EditorialBanner({ banner, className = "" }) {
  const target = bannerTarget(banner.target);
  if (!target) return null;
  return <Link to={target} className={`store-banner ${className}`}>
    <BannerImage image={banner.image} />
    <div className="store-banner-copy">
      <h2>{banner.title}</h2>
      {banner.subtitle && <p>{banner.subtitle}</p>}
      <span>{banner.action} <StoreIcon name="chevron" size={15} /></span>
    </div>
  </Link>;
}
