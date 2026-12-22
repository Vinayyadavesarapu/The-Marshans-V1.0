import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadModule, installBrowser, ROOT } from './helpers/load.mjs';

test('product-placeholder.svg exists on disk so DEFAULT_PRODUCT_PLACEHOLDER never 404s', () => {
  const placeholderPath = path.join(ROOT, 'public/assets/placeholders/product-placeholder.svg');
  assert.ok(fs.existsSync(placeholderPath), 'Expected public/assets/placeholders/product-placeholder.svg to exist');
  const svg = fs.readFileSync(placeholderPath, 'utf8');
  assert.ok(svg.includes('<svg') && svg.includes('THE MARSHANS'));
});

test('orderMapper resolves Lady Justice Custom Forge images for historical & new orders with null or placeholder backend img', async () => {
  installBrowser();
  const { normalizeOrderItem, resolveOrderItemImageUrl } = await loadModule('src/lib/api/orderMapper.ts');

  const lj1ftPlaceholder = normalizeOrderItem({
    id: 1,
    product_id: 1,
    product_name: 'Lady Justice',
    sku: 'MRSH-CF-LJ-1FT',
    finishing: '1 foot',
    unit_price: 399900,
    total_price: 399900,
    img: '/assets/placeholders/product-placeholder.svg'
  }, 2);
  assert.equal(lj1ftPlaceholder.image_url, '/assets/products/custom-forge/name plate front.png');

  const lj15ftNull = normalizeOrderItem({
    id: 2,
    product_id: 1,
    product_name: 'Lady Justice Statue',
    sku: 'MRSH-CF-LJ-1.5FT',
    size_label: '1.5 feet',
    unit_price: 499900,
    total_price: 499900,
    img: null
  }, 2);
  assert.equal(lj15ftNull.image_url, '/assets/products/custom-forge/name plate front.png');

  const lj6inEmpty = normalizeOrderItem({
    id: 3,
    product_id: 1,
    product_name: 'Lady Justice',
    sku: 'MRSH-CF-LJ-6IN',
    finishing: '6 inches',
    unit_price: 219900,
    total_price: 219900,
    img: ''
  }, 2);
  assert.equal(lj6inEmpty.image_url, '/assets/products/custom-forge/6 inches front.png');

  // Preserve retail /uploads/... untouched in orderMapper for API contract compatibility
  const retailItem = normalizeOrderItem({
    id: 4,
    product_id: 99,
    product_name: 'Lumo Orb',
    unit_price: 129900,
    total_price: 129900,
    img: '/uploads/lumo.png'
  }, 2);
  assert.equal(retailItem.image_url, '/uploads/lumo.png');
  assert.equal(resolveOrderItemImageUrl({ name: 'Lady Justice', finishing: '2 feet', image_url: '/assets/placeholders/product-placeholder.svg' }), '/assets/products/custom-forge/name plate front.png');
});

test('OrdersList.jsx and OrderSuccess.jsx resolve item image URLs consistently with media.ts and include safe fallback guards', () => {
  const ordersList = fs.readFileSync(path.join(ROOT, 'src/components/react/OrdersList.jsx'), 'utf8');
  const orderSuccess = fs.readFileSync(path.join(ROOT, 'src/components/react/OrderSuccess.jsx'), 'utf8');

  assert.match(ordersList, /import\s*\{[^}]*resolveImageUrl[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/utils\/media'/);
  assert.match(ordersList, /src=\{resolveImageUrl\(item\.image_url \|\| resolveOrderItemImageUrl\(item\)\)\}/);
  assert.match(ordersList, /dataset\.fallbackApplied/);

  assert.match(orderSuccess, /import\s*\{[^}]*resolveImageUrl[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/utils\/media'/);
  assert.match(orderSuccess, /src=\{resolveImageUrl\(it\.image_url \|\| resolveOrderItemImageUrl\(it\)\)\}/);
  assert.match(orderSuccess, /dataset\.fallbackApplied/);
});
