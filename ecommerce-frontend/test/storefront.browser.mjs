import assert from "node:assert/strict";

export async function verifyContainedPhoto(photo) {
  await photo.evaluate(async (image) => image.decode());
  const layout = await photo.evaluate((image) => {
    const frame = image.parentElement.getBoundingClientRect();
    const box = image.getBoundingClientRect();
    return { fit:getComputedStyle(image).objectFit, position:getComputedStyle(image).objectPosition,
      sameFrame:frame.width === box.width && frame.height === box.height && frame.top === box.top && frame.left === box.left,
      naturalWidth:image.naturalWidth, naturalHeight:image.naturalHeight };
  });
  assert.equal(layout.fit,"contain");
  assert.equal(layout.position,"50% 50%");
  assert.equal(layout.sameFrame,true);
  assert.ok(layout.naturalWidth && layout.naturalHeight);
  return layout;
}

// The caller supplies a Chromium page and a published synthetic product with two managed photos.
export async function verifyStorefrontLayout(page, { origin, productId, name, width }) {
  await page.setViewportSize({ width, height: 960 });
  const checkWidth = async () =>
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

  await page.goto(`${origin}/catalogo`);
  await page.getByRole("heading", { name: "Catálogo de tecnología" }).waitFor();
  await checkWidth();
  if (width <= 760) {
    const filters = page.getByRole("button", { name: "Filtros", exact: true });
    await filters.press("Enter");
    const panel = page.getByRole("complementary", { name: "Filtros" });
    await panel.getByLabel("Categoría").waitFor();
    await panel.getByLabel("Categoría").press("Escape");
    assert.equal(await filters.getAttribute("aria-expanded"), "false");
    assert.equal(await filters.evaluate((button) => document.activeElement === button), true);
  }

  await page.goto(`${origin}/catalogo/${productId}`);
  await page.getByRole("heading", { name, level: 1 }).waitFor();
  const mainPhoto = page.getByRole("img", { name: `${name}, imagen 1 de 2`, exact: true });
  assert.equal(await mainPhoto.getAttribute("fetchpriority"), "high");
  assert.match(await mainPhoto.getAttribute("src"), /\/api\/v1\/productos\/\d+\/imagenes\/\d+\/archivo$/);
  await verifyContainedPhoto(mainPhoto);
  await checkWidth();
  await page.getByRole("button", { name: "Ver imagen 2 de 2", exact: true }).press("Enter");
  const zoom = page.getByRole("button", { name: "Ampliar imagen" });
  await zoom.press("Enter");
  const dialog = page.getByRole("dialog", { name });
  await dialog.getByText("Imagen 2 de 2", { exact: true }).waitFor();
  await page.keyboard.press("ArrowLeft");
  await dialog.getByText("Imagen 1 de 2", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await zoom.evaluate((button) => document.activeElement === button), true);
  assert.equal(await page.getByRole("button", { name: /Comprar ahora/ }).count(), 0);
}
