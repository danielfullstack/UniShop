import { catalogLink } from "./storeData.js";

export const studio = {
  gaming: { desktop: "/comercial/gaming.webp", mobile: "/comercial/gaming-movil.webp",
    alt: "Portátil, teclado y audífonos con iluminación azul y violeta" },
  desk: { desktop: "/comercial/escritorio.webp", mobile: "/comercial/escritorio-movil.webp",
    alt: "Teclado compacto y audífonos claros sobre un fondo azul" },
};

// Editorial artwork illustrates product categories without advertising specific SKUs or promotions.
export const slides = [
  { id: "gaming", order: 10, kicker: "Tecnología y gaming", title: "Arma tu próximo setup",
    subtitle: "Explora laptops, periféricos y accesorios para jugar, crear y trabajar.",
    action: "Explorar catálogo", target: catalogLink(), image: studio.gaming },
  { id: "desk", order: 20, kicker: "Escritorio y accesorios", title: "Dale espacio a tus ideas",
    subtitle: "Encuentra tecnología para tu escritorio y tu día a día.",
    action: "Ver productos", target: catalogLink(), image: studio.desk },
];

export const tiles = [
  { id: "audio", title: "Audio y accesorios", action: "Explorar", target: catalogLink({ q: "audio" }),
    image: studio.desk, theme: "ice" },
  { id: "portable", title: "Tecnología portátil", action: "Ver laptops", target: catalogLink({ q: "laptop" }),
    image: studio.gaming, theme: "lilac" },
  { id: "all", title: "Encuentra tu equipo", subtitle: "Descubre el catálogo UniShop.",
    action: "Ver catálogo", target: catalogLink(), image: studio.gaming, theme: "mint" },
];

export const gamingBanner = {
  title: "Arma tu setup gamer", subtitle: "Explora equipos y periféricos para tu espacio de juego.",
  action: "Explorar gaming", target: catalogLink({ q: "gamer" }),
  image: { desktop: "/comercial/setup.webp", mobile: "/comercial/setup-movil.webp", width: 1440, height: 480,
    alt: "Monitor curvo, torre y periféricos con iluminación azul y violeta" },
};
