import { useEffect, useRef, useState } from "react";
import { ProductPhoto } from "./StoreProductCard.jsx";
import StoreIcon from "./StoreIcon.jsx";

export default function StoreProductGallery({ images, name }) {
  const [index, setIndex] = useState(0);
  const [enlarged, setEnlarged] = useState(false);
  const dialog = useRef(null);
  const opener = useRef(null);
  const count = images.length;
  const image = images[index];
  const alt = count > 1 ? `${name}, imagen ${index + 1} de ${count}` : name;
  const move = (step) => setIndex((current) => (current + step + count) % count);
  const onArrow = (event) => {
    if (count < 2 || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    move(event.key === "ArrowLeft" ? -1 : 1);
  };
  useEffect(() => {
    if (enlarged && !dialog.current.open) dialog.current.showModal();
  }, [enlarged]);

  return <section className="store-gallery" aria-label="Galería del producto" onKeyDown={onArrow}>
    <div className="store-gallery-stage">
      <ProductPhoto key={image} src={image} name={alt} eager priority={index === 0} />
      {count > 0 && <button ref={opener} className="store-zoom-button" type="button" onClick={() => setEnlarged(true)}>
        <StoreIcon name="search" size={18} /> Ampliar imagen
      </button>}
    </div>
    {count > 1 && <ul className="store-gallery-thumbs" aria-label="Miniaturas">
      {images.map((src, position) => <li key={src}>
        <button type="button" aria-label={`Ver imagen ${position + 1} de ${count}`} aria-pressed={index === position}
          onClick={() => setIndex(position)}>
          <ProductPhoto key={src} src={src} name="" />
        </button>
      </li>)}
    </ul>}
    {count > 0 && <dialog ref={dialog} className="store-gallery-dialog" aria-labelledby="store-gallery-dialog-title"
      onClose={() => { setEnlarged(false); opener.current?.focus(); }} onKeyDown={onArrow}>
      {enlarged && <>
        <div className="store-gallery-dialog-bar">
          <h2 id="store-gallery-dialog-title">{name}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>Cerrar</button>
        </div>
        <ProductPhoto key={image} src={image} name={alt} eager />
        {count > 1 && <nav className="store-gallery-dialog-bar" aria-label="Imágenes ampliadas">
          <button type="button" onClick={() => move(-1)}>Anterior</button>
          <span role="status">Imagen {index + 1} de {count}</span>
          <button type="button" onClick={() => move(1)}>Siguiente</button>
        </nav>}
      </>}
    </dialog>}
  </section>;
}
