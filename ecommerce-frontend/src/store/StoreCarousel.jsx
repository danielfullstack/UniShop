import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BannerImage } from "./EditorialBanner.jsx";
import StoreIcon from "./StoreIcon.jsx";
import { bannerTarget } from "./storeData.js";

export default function StoreCarousel({ slides, autoplay = true }) {
  const items = slides.filter((slide) => !slide.target || bannerTarget(slide.target)).sort((a, b) => a.order - b.order);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const count = items.length;
  const active = count ? index % count : 0;
  const playing = autoplay && count > 1 && !paused && !hover && !focus && !reduced;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const synchronize = () => setReduced(preference.matches);
    preference.addEventListener("change", synchronize);
    return () => preference.removeEventListener("change", synchronize);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((current) => (current + 1) % count);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [playing, count]);

  const move = (step) => {
    setPaused(true);
    setIndex((active + step + count) % count);
  };
  if (!count) return null;
  const slide = items[active];
  return <section className={`store-carousel store-carousel--${active === 0 ? "dark" : "light"}`}
    aria-label="Selecciones de UniShop" aria-roledescription="carrusel"
    onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
    onFocusCapture={() => setFocus(true)}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false); }}
    onKeyDown={(event) => {
      if (count > 1 && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        move(event.key === "ArrowRight" ? 1 : -1);
      }
    }}>
    {count > 1 && autoplay && !reduced && <button className="store-carousel-pause" type="button"
      onClick={() => setPaused((current) => !current)}>{paused ? "Reanudar carrusel" : "Pausar carrusel"}</button>}
    <div className="store-slide" role="group" aria-roledescription="diapositiva"
      aria-label={`${active + 1} de ${count}`} aria-live={playing ? "off" : "polite"}>
      <BannerImage image={slide.image} priority={active === 0} />
      <div className="store-slide-copy">
        {slide.kicker && <span className="store-hero-label">{slide.kicker}</span>}
        <h1>{slide.title}</h1>
        {slide.subtitle && <p>{slide.subtitle}</p>}
        {slide.action && bannerTarget(slide.target) && <Link className="store-button" to={bannerTarget(slide.target)}>{slide.action} <StoreIcon name="chevron" size={18} /></Link>}
      </div>
    </div>
    {count > 1 && <>
      <button className="store-carousel-arrow is-prev" type="button" aria-label="Diapositiva anterior" onClick={() => move(-1)}>‹</button>
      <button className="store-carousel-arrow is-next" type="button" aria-label="Diapositiva siguiente" onClick={() => move(1)}>›</button>
      <div className="store-carousel-dots">
        {items.map((item, position) => <button key={item.id} type="button" aria-label={`Ir a diapositiva ${position + 1}`}
          aria-current={active === position ? "true" : undefined}
          onClick={() => { setPaused(true); setIndex(position); }}><span /></button>)}
      </div>
    </>}
  </section>;
}
