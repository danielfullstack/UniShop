import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const source = execFileSync('git', ['-C', repo, 'show', '918b605:ecommerce-frontend/src/context/ProductContext.jsx'], {
    encoding: 'utf8',
});
const literal = source.match(/const defaultProducts = (\[[\s\S]*?\n\]);/)?.[1];
if (!literal) throw new Error('Catálogo histórico no encontrado.');
const products = JSON.parse(literal
    .replace(/^(\s*)(id|nombre|precio|stock|categoria|etiquetas|descripcion|imagen):/gm, '$1"$2":')
    .replace(/,(\s*[}\]])/g, '$1'));

const existingCategories = { 2: 'Audífonos', 4: 'Mouse', 5: 'Teclados' };
const output = {
    origen: 'unishop-default-products-918b605',
    moneda: 'PEN',
    productos: products.map(({ id, categoria, ...fields }) => ({
        idLegado: id,
        sku: `UNISHOP-ORIG-${String(id).padStart(3, '0')}`,
        ...fields,
        categoriaOriginal: categoria,
        categoriaDestino: existingCategories[id] ?? categoria,
        imagenesAprobadas: [],
    })),
};
if (output.productos.length !== 8 || new Set(products.map(({ id }) => id)).size !== 8) {
    throw new Error('Inventario histórico inesperado.');
}
console.log(JSON.stringify(output, null, 2));
