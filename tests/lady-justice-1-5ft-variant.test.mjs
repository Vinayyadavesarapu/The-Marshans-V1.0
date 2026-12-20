import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadModule, installBrowser, installFetch } from './helpers/load.mjs';

test('1.5 FT Lady Justice Edition (MRSH-CF-LJ-1.5FT) Suite', async (t) => {
  const {
    LADY_JUSTICE_VARIANTS,
    ALL_LADY_JUSTICE_VARIANTS,
    HISTORICAL_6IN_VARIANT,
    VARIANT_ID_MAP,
    VARIANT_KEY_MAP,
    resolveVariantNumericId,
    resolveVariantKey,
    mergeBackendVariantsWithDefaults,
    calculateLadyJusticePrice,
    validateCustomForgeCustomization
  } = await loadModule('src/lib/api/customForge.ts');

  await t.test('1. Catalog definition: all 4 sizes exist with exact SKU MRSH-CF-LJ-1.5FT', () => {
    assert.equal(LADY_JUSTICE_VARIANTS.length, 4, 'Must display exactly 4 size options on storefront');

    const v6in = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-6in');
    assert.ok(v6in, '6 inches edition must be present and selectable');
    assert.equal(v6in.backendVariantId, 1);
    assert.equal(v6in.sku, 'MRSH-CF-LJ-6IN');
    assert.equal(v6in.heightMm, 152);
    assert.equal(v6in.customModeAllowed, false);

    const v1ft = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-1ft');
    assert.ok(v1ft, '1 FT edition must be present');
    assert.equal(v1ft.backendVariantId, 2);
    assert.equal(v1ft.sku, 'MRSH-CF-LJ-1FT');
    assert.equal(v1ft.heightMm, 305);
    assert.equal(v1ft.customModeAllowed, true);

    const v15ft = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-1.5ft');
    assert.ok(v15ft, '1.5 FT edition must be present');
    assert.equal(v15ft.backendVariantId, 4, '1.5 FT backend ID must be 4');
    assert.equal(v15ft.sku, 'MRSH-CF-LJ-1.5FT', 'Exact SKU code must be MRSH-CF-LJ-1.5FT');
    assert.equal(v15ft.sizeLabel, '1.5 feet');
    assert.equal(v15ft.heightMm, 457, '1.5 FT height must be 457mm');
    assert.equal(v15ft.weightLabel, '1.5 kg');
    assert.equal(v15ft.price, 4999, '1.5 FT price must default to ₹4,999');
    assert.equal(v15ft.customModeAllowed, true, '1.5 FT must allow Custom Mode');

    const v2ft = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-2ft');
    assert.ok(v2ft, '2 FT edition must be present');
    assert.equal(v2ft.backendVariantId, 3);
    assert.equal(v2ft.sku, 'MRSH-CF-LJ-2FT');
    assert.equal(v2ft.heightMm, 610);
    assert.equal(v2ft.customModeAllowed, true);
  });

  await t.test('2. Variant ID and Key mapping preserves 1.5 FT and historical orders', () => {
    // 1.5 FT mappings
    assert.equal(resolveVariantNumericId('cf-lj-1.5ft'), 4);
    assert.equal(resolveVariantNumericId('mrsh-cf-lj-1.5ft'), 4);
    assert.equal(resolveVariantNumericId('4'), 4);
    assert.equal(resolveVariantNumericId(4), 4);
    assert.equal(resolveVariantKey('4'), 'cf-lj-1.5ft');
    assert.equal(resolveVariantKey(4), 'cf-lj-1.5ft');
    assert.equal(resolveVariantKey('cf-lj-1.5ft'), 'cf-lj-1.5ft');
    assert.equal(resolveVariantKey('mrsh-cf-lj-1.5ft'), 'cf-lj-1.5ft');

    // Historical 6-inch preservation
    assert.equal(resolveVariantNumericId('cf-lj-6in'), 1);
    assert.equal(resolveVariantNumericId(1), 1);
    assert.equal(resolveVariantKey(1), 'cf-lj-6in');
    assert.equal(resolveVariantKey('cf-lj-6in'), 'cf-lj-6in');

    // Historical variant presence
    const hist6 = ALL_LADY_JUSTICE_VARIANTS.find(v => v.backendVariantId === 1);
    assert.ok(hist6, 'Historical 6-inch variant must remain in ALL_LADY_JUSTICE_VARIANTS');
  });

  await t.test('3. Dynamic pricing synchronization: retrieves live backend price and responds to Admin price edits', () => {
    // Live backend simulation matching GET /api/custom-forge/products/lady-justice
    const mockBackendCatalog = [
      { id: 2, variant_sku: 'MRSH-CF-LJ-1FT', size_label: '1 foot', height_mm: 305, price: 399900, price_rupees: 3999, custom_mode_allowed: 1 },
      { id: 4, variant_sku: 'MRSH-CF-LJ-1.5FT', size_label: '1.5 feet', height_mm: 457, price: 499900, price_rupees: 4999, custom_mode_allowed: 1 },
      { id: 3, variant_sku: 'MRSH-CF-LJ-2FT', size_label: '2 feet', height_mm: 610, price: 599900, price_rupees: 5999, custom_mode_allowed: 1 }
    ];

    const merged = mergeBackendVariantsWithDefaults(mockBackendCatalog);
    const v15 = merged.find(v => v.id === 'cf-lj-1.5ft');
    assert.equal(v15.price, 4999, 'Dynamic price for 1.5 FT must be ₹4,999 from backend');

    // Admin updates price in backend to ₹5,499
    const updatedBackendCatalog = [
      { id: 2, variant_sku: 'MRSH-CF-LJ-1FT', size_label: '1 foot', height_mm: 305, price: 399900, price_rupees: 3999, custom_mode_allowed: 1 },
      { id: 4, variant_sku: 'MRSH-CF-LJ-1.5FT', size_label: '1.5 feet', height_mm: 457, price: 549900, price_rupees: 5499, custom_mode_allowed: 1 },
      { id: 3, variant_sku: 'MRSH-CF-LJ-2FT', size_label: '2 feet', height_mm: 610, price: 599900, price_rupees: 5999, custom_mode_allowed: 1 }
    ];

    const updatedMerged = mergeBackendVariantsWithDefaults(updatedBackendCatalog);
    const updatedV15 = updatedMerged.find(v => v.id === 'cf-lj-1.5ft');
    assert.equal(updatedV15.price, 5499, 'Storefront must dynamically reflect updated ₹5,499 without code changes');
  });

  await t.test('4. Custom Mode validation and pricing calculation for 1.5 FT', () => {
    const v15 = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-1.5ft');

    // Standard edition (no customization)
    const basePrice = calculateLadyJusticePrice(v15.price, false, 'Vinyl', 1);
    assert.equal(basePrice.unitPrice, 4999);
    assert.equal(basePrice.totalPrice, 4999);

    // Custom Mode: Vinyl (FREE)
    const vinylPrice = calculateLadyJusticePrice(v15.price, true, 'Vinyl', 1);
    assert.equal(vinylPrice.unitPrice, 4999);
    assert.equal(vinylPrice.materialCharge, 0);

    // Custom Mode: Plastic (+₹29)
    const plasticPrice = calculateLadyJusticePrice(v15.price, true, 'Plastic', 1);
    assert.equal(plasticPrice.unitPrice, 5028); // 4999 + 29
    assert.equal(plasticPrice.materialCharge, 29);

    // Custom Mode: MDF (+₹49)
    const mdfPrice = calculateLadyJusticePrice(v15.price, true, 'MDF', 2);
    assert.equal(mdfPrice.unitPrice, 5048); // 4999 + 49
    assert.equal(mdfPrice.totalPrice, 10096); // 5048 * 2

    // Validation rules for 1.5 FT
    const validRes = validateCustomForgeCustomization(v15, true, {
      name: 'Hon. Justice Verma',
      designation: 'Supreme Court of India',
      material: 'MDF'
    });
    assert.equal(validRes.valid, true);

    const invalidRes = validateCustomForgeCustomization(v15, true, {
      name: '',
      designation: 'Judge',
      material: 'MDF'
    });
    assert.equal(invalidRes.valid, false);
    assert.ok(invalidRes.errors.name);
  });

  await t.test('5. Cart integration: 1.5 FT item contains exact SKU MRSH-CF-LJ-1.5FT, variant_numeric_id 4, and correct image', async () => {
    installBrowser();
    installFetch(async () => ({ status: 200, body: { success: true, data: { items: [] } } }));

    const { addCustomForgeToCart, getLocalCart, clearCart } = await loadModule('src/lib/api/cart.ts');
    await clearCart();

    const v15 = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-1.5ft');

    const cartItem = {
      id: `cf-lady-justice-${v15.id}-${Date.now()}`,
      productId: v15.backendVariantId,
      name: `Lady Justice Statue (${v15.sizeLabel})`,
      slug: 'lady-justice',
      sku: v15.sku,
      price: v15.price + 49, // MDF
      quantity: 1,
      imageUrl: '/assets/products/custom-forge/name plate front.png',
      categoryName: 'Statues',
      material: 'MFD Engraving (Wooden Board)',
      options: {
        is_custom_forge: true,
        variant_id: v15.id,
        variant_key: v15.id,
        variant_numeric_id: v15.backendVariantId,
        size_label: v15.sizeLabel,
        size_inches: v15.sizeInches,
        height_mm: v15.heightMm,
        custom_mode_enabled: true,
        custom_name: 'Adv. S. K. Nariman',
        custom_designation: 'Senior Advocate',
        nameplate_material: 'MDF',
        nameplate_material_label: 'MFD Engraving (Wooden Board)',
        nameplate_charge: 0,
        material_charge: 49,
        customization_charge: 49
      }
    };

    await addCustomForgeToCart(cartItem);
    const cart = getLocalCart();
    assert.equal(cart.length, 1);
    assert.equal(cart[0].sku, 'MRSH-CF-LJ-1.5FT', 'Cart SKU must be exact MRSH-CF-LJ-1.5FT');
    assert.equal(cart[0].options.variant_numeric_id, 4);
    assert.equal(cart[0].options.height_mm, 457);
    assert.equal(cart[0].imageUrl, '/assets/products/custom-forge/name plate front.png', 'Must use name plate front.png');
    assert.equal(cart[0].price, 5048);
  });

  await t.test('6. Checkout payload building preserves variant_id 4 and SKU MRSH-CF-LJ-1.5FT', () => {
    const v15 = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-1.5ft');
    const numericId = resolveVariantNumericId(v15.id);
    const key = resolveVariantKey(v15.id);

    assert.equal(numericId, 4, 'Resolved numeric ID must be 4');
    assert.equal(key, 'cf-lj-1.5ft');

    const cfPayload = {
      variant_id: numericId,
      variant_key: key,
      quantity: 1,
      custom_mode: 1,
      customization: {
        customer_name: 'Hon. Justice Verma',
        customer_designation: 'Judge',
        nameplate_material: 'Plastic'
      },
      items: [
        {
          variant_id: numericId,
          variant_key: key,
          quantity: 1,
          custom_mode: 1,
          customization: {
            customer_name: 'Hon. Justice Verma',
            customer_designation: 'Judge',
            nameplate_material: 'Plastic'
          }
        }
      ]
    };

    assert.equal(cfPayload.variant_id, 4);
    assert.equal(cfPayload.items[0].variant_id, 4);
  });

  await t.test('7. Order normalization and order details: 1.5 FT edition normalizes and displays properly', async () => {
    const { normalizeOrder, normalizeOrderItem } = await loadModule('src/lib/api/orderMapper.ts');

    const rawItem = {
      id: 88,
      order_id: 202,
      product_id: 1,
      product_name: 'Lady Justice Statue (1.5 feet)',
      sku: 'MRSH-CF-LJ-1.5FT',
      size_label: '1.5 feet',
      unit_price: 499900,
      unit_price_rupees: 4999,
      quantity: 1,
      total_price: 499900,
      total_price_rupees: 4999,
      img: '/assets/products/custom-forge/name plate front.png',
      variant_options: {
        finishing: '1.5 feet',
        material: 'PLA',
        height_mm: 457
      }
    };

    const normItem = normalizeOrderItem(rawItem, 2);
    assert.equal(normItem.sku, 'MRSH-CF-LJ-1.5FT');
    assert.equal(normItem.finishing, '1.5 feet');
    assert.equal(normItem.price, 4999);
    assert.equal(normItem.total_price, 4999);

    const rawOrder = {
      id: 202,
      store_id: 2,
      order_number: 'CF-MRSH-2026-TEST',
      customer_id: 10,
      customer_email: 'customer@example.com',
      total_price: 499900,
      total_price_rupees: 4999,
      payment_status: 'paid',
      production_status: 'PROCESSING',
      shipping_address: JSON.stringify({
        name: 'Hon. Justice Verma',
        phone: '9876543210',
        city: 'New Delhi',
        pincode: '110001'
      }),
      items: [rawItem]
    };

    const normOrder = normalizeOrder(rawOrder);
    assert.equal(normOrder.order_number, 'CF-MRSH-2026-TEST');
    assert.equal(normOrder.total_amount, 4999);
    assert.equal(normOrder.items[0].sku, 'MRSH-CF-LJ-1.5FT');
    assert.equal(normOrder.items[0].finishing, '1.5 feet');
  });

  await t.test('8. Storefront code templates consistently include 1.5 FT across pages and components', () => {
    // LadyJusticePurchase.tsx
    const purchaseSrc = readFileSync(resolve('src/components/react/LadyJusticePurchase.tsx'), 'utf8');
    assert.match(purchaseSrc, /MRSH-CF-LJ-1\.5FT/, 'LadyJusticePurchase must include MRSH-CF-LJ-1.5FT');
    assert.match(purchaseSrc, /1\.5 kg/, 'LadyJusticePurchase must include 1.5 kg weight');

    // ProductGallery.tsx
    const gallerySrc = readFileSync(resolve('src/components/react/ProductGallery.tsx'), 'utf8');
    assert.match(gallerySrc, /normalized\.includes\('1\.5'\)/, 'ProductGallery must handle 1.5 variant key');

    // lady-justice.astro
    const astroSrc = readFileSync(resolve('src/pages/product/lady-justice.astro'), 'utf8');
    assert.match(astroSrc, /'1\.5 feet': ladyJustice1ft2ftImages/, 'lady-justice.astro must map 1.5 feet to existing product images');

    // Homepage Lady Justice feature strip
    const homeFeatureSrc = readFileSync(resolve('src/components/home/HomeLadyJusticeFeature.astro'), 'utf8');
    assert.match(homeFeatureSrc, /<span class="summary-edition-tag">1\.5 ft<\/span>/, 'HomeLadyJusticeFeature must display 1.5 ft in summary tags');
  });
});
