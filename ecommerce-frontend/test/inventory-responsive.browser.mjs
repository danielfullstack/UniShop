import assert from "node:assert/strict";

// Run against an isolated inventory page with a selected product, a movement and an active alert.
export async function verifyInventoryLayout(page, widths) {
  const regions = ["Productos de inventario", "Historial de movimientos", "Alertas de inventario"];
  const productTable = page.getByRole("region", { name: regions[0] });
  const manage = productTable.getByRole("button", { name: /^Gestionar / }).first();

  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await productTable.focus();
    await page.keyboard.press("Tab");
    assert.equal(await manage.evaluate((button) => document.activeElement === button), true);
    assert.equal(await manage.evaluate((button) => {
      const buttonBox = button.getBoundingClientRect();
      const tableBox = button.closest("[role=region]").getBoundingClientRect();
      return buttonBox.left >= tableBox.left && buttonBox.right <= tableBox.right;
    }), true, `Acción Gestionar fuera de alcance a ${width} px`);

    for (const name of regions) {
      const region = page.getByRole("region", { name, exact: true });
      await region.focus();
      const dimensions = await region.evaluate((element) => {
        const { left, right } = element.getBoundingClientRect();
        const viewport = document.documentElement.clientWidth;
        element.scrollLeft = element.scrollWidth;
        const actual = element.scrollLeft;
        element.scrollLeft = 0;
        return { left, right, viewport, actual, needed: element.scrollWidth - element.clientWidth };
      });
      assert.ok(dimensions.left >= 0 && dimensions.right <= dimensions.viewport + 1, `${name} a ${width} px`);
      if (dimensions.needed > 1) {
        assert.ok(dimensions.actual > 0, `Desplazamiento interno en ${name} a ${width} px`);
      }
    }

    const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.equal(documentWidth, width, `Desbordamiento del documento a ${width} px`);
  }
}
