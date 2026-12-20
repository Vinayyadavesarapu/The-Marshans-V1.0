import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadModule, installBrowser, installFetch } from './helpers/load.mjs';

test('1. Adding configured Lady Justice product to cart', async () => {
  installBrowser();
  installFetch(async () => ({ status: 200, body: { success: true, data: { items: [] } } }));
  const { addCustomForgeToCart, getLocalCart, clearCart } = await loadModule('src/lib/api/cart.ts');
  await clearCart();

  const customItem = {
    id: 'cf-item-1',
    productId: 2,
    name: 'Lady Justice Statue (1 foot)',
    slug: 'lady-justice',
    sku: 'CF-LJ-1FT',
    price: 3500,
    quantity: 1,
    imageUrl: '/assets/products/custom-forge/name plate front.png',
    options: {
      is_custom_forge: true,
      variant_id: 2,
      size_label: '1 foot',
      custom_mode_enabled: true,
      custom_name: 'Adv. Rajesh Sharma',
      custom_designation: 'Senior Advocate, High Court',
      nameplate_material: 'Plastic'
    }
  };

  const res = await addCustomForgeToCart(customItem);
  assert.equal(res.success, true);
  assert.equal(res.cart.length, 1);
  assert.equal(res.cart[0].price, 3500);
  assert.equal(res.cart[0].options.custom_name, 'Adv. Rajesh Sharma');
});

test('2. Updating quantity in cart recalculates subtotal and line items', async () => {
  installBrowser();
  installFetch(async () => ({ status: 200, body: { success: true, data: { items: [] } } }));
  const { addCustomForgeToCart, updateCartQuantity, getLocalCart, getCartSummary, clearCart } = await loadModule('src/lib/api/cart.ts');
  await clearCart();

  const customItem = {
    id: 'cf-item-qty-test',
    productId: 2,
    name: 'Lady Justice Statue (1 foot)',
    price: 3500,
    quantity: 1,
    options: {
      is_custom_forge: true,
      variant_id: 2,
      size_label: '1 foot'
    }
  };

  await addCustomForgeToCart(customItem);
  assert.equal(getLocalCart()[0].quantity, 1);

  // Increase quantity by +1
  await updateCartQuantity('cf-item-qty-test', 1);
  const updated = getLocalCart();
  assert.equal(updated[0].quantity, 2);

  const summary = getCartSummary(updated);
  assert.equal(summary.subtotal, 7000); // 3500 * 2
  assert.equal(summary.itemCount, 2);
});

test('3. Removing a Custom Forge item from cart', async () => {
  installBrowser();
  installFetch(async () => ({ status: 200, body: { success: true, data: { items: [] } } }));
  const { addCustomForgeToCart, removeFromCart, getLocalCart, clearCart } = await loadModule('src/lib/api/cart.ts');
  await clearCart();

  const item1 = {
    id: 'cf-item-to-remove',
    productId: 1,
    name: 'Lady Justice (6 inches)',
    price: 1600,
    quantity: 1,
    options: { is_custom_forge: true, variant_id: 1 }
  };

  await addCustomForgeToCart(item1);
  assert.equal(getLocalCart().length, 1);

  await removeFromCart('cf-item-to-remove');
  assert.equal(getLocalCart().length, 0);
});

test('4. Cart persistence and customization preservation through authentication lifecycle', async () => {
  installBrowser();
  installFetch(async () => ({ status: 200, body: { success: true, data: { items: [] } } }));
  const { addCustomForgeToCart, getBackendCart, getLocalCart, clearCart } = await loadModule('src/lib/api/cart.ts');
  await clearCart();

  const customItem = {
    id: 'cf-item-persist',
    productId: 3,
    name: 'Lady Justice Statue (2 feet)',
    price: 5600,
    quantity: 1,
    options: {
      is_custom_forge: true,
      variant_id: 3,
      size_label: '2 feet',
      custom_mode_enabled: true,
      custom_name: 'Hon. Justice Verma',
      custom_designation: 'Judge, District Court',
      nameplate_material: 'MDF'
    }
  };

  await addCustomForgeToCart(customItem);

  // Simulate getBackendCart call during login / auth state change
  const cartRes = await getBackendCart();
  assert.equal(cartRes.items.length, 1);
  assert.equal(cartRes.items[0].options.custom_name, 'Hon. Justice Verma');
  assert.equal(cartRes.items[0].options.nameplate_material, 'MDF');
  assert.equal(cartRes.subtotal, 5600);
});

test('5. Custom Forge order payload contract and Store 2 isolation', async () => {
  const { LADY_JUSTICE_VARIANTS, validateCustomForgeCustomization } = await loadModule('src/lib/api/customForge.ts');

  // 6 inch variant: Custom Mode prohibited
  const v6 = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-6in');
  const val6 = validateCustomForgeCustomization(v6, true, {
    name: 'Test Name',
    designation: 'Test',
    material: 'Plastic'
  });
  assert.equal(val6.valid, false);

  // Variant 1 foot: Valid customization passes
  const v1ft = LADY_JUSTICE_VARIANTS.find(v => v.id === 'cf-lj-1ft');
  const val12 = validateCustomForgeCustomization(v1ft, true, {
    name: 'Adv. Sharma',
    designation: 'Senior Counsel',
    material: 'Plastic'
  });
  assert.equal(val12.valid, true);

  // Variant 1 foot: Missing required name fails
  const valFail = validateCustomForgeCustomization(v1ft, true, {
    name: '',
    designation: 'Senior Counsel',
    material: 'Plastic'
  });
  assert.equal(valFail.valid, false);
  assert.ok(valFail.errors.name);
});

test('6. Product page removes quantity selector and confirmation panel in favor of compact toast', async () => {
  const ljSource = readFileSync(resolve('src/components/react/LadyJusticePurchase.tsx'), 'utf8');
  const retailSource = readFileSync(resolve('src/components/react/ProductDetailActions.jsx'), 'utf8');
  const masterSource = readFileSync(resolve('src/components/react/ProductMasterView.tsx'), 'utf8');

  // Must not render quantity selector on product pages
  assert.equal(ljSource.includes('qty-picker-wrap'), false);
  assert.equal(retailSource.includes('quantity-counter-box'), false);
  assert.equal(masterSource.includes('stepper-box'), false);

  // Must not render the old large green confirmation banner
  assert.equal(ljSource.includes('add-cart-toast-banner'), false);

  // Must render the compact accessible CartToast with "Added to your bag"
  assert.ok(ljSource.includes('message="Added to your bag"'));
  assert.ok(retailSource.includes('message="Added to your bag"'));
  assert.ok(masterSource.includes('message="Added to your bag"'));
});

test('7. Identical items merge cleanly in bag without creating duplicate lines', async () => {
  installBrowser({ user: null });
  installFetch(async () => ({ status: 200, body: { success: false, error: 'Guest session uses local storage fallback' } }));
  const { addCustomForgeToCart, addToCart, getLocalCart, updateCartQuantity, removeFromCart, clearCart, getCartSummary } =
    await loadModule('src/lib/api/cart.ts');

  await clearCart();

  // Add identical Lady Justice twice -> must merge to quantity 2 (single line)
  const cfBase = {
    id: 'cf-1',
    productId: 2,
    name: 'Lady Justice Statue (1 feet)',
    slug: 'lady-justice',
    sku: 'MRSH-CF-LJ-1FT',
    price: 3699,
    quantity: 1,
    imageUrl: '/assets/products/custom-forge/name plate front.png',
    options: {
      is_custom_forge: true,
      variant_id: 'cf-lj-1ft',
      variant_key: 'cf-lj-1ft',
      custom_mode_enabled: true,
      custom_name: '  Adv. Rao ',
      custom_designation: 'High Court',
      nameplate_material: 'Vinyl'
    }
  };

  await addCustomForgeToCart(cfBase);
  await addCustomForgeToCart({
    ...cfBase,
    id: 'cf-2',
    options: { ...cfBase.options, custom_name: 'Adv. Rao' }
  });

  let bag = getLocalCart();
  assert.equal(bag.length, 1);
  assert.equal(bag[0].quantity, 2);

  // Different customization must stay a separate line
  await addCustomForgeToCart({
    ...cfBase,
    id: 'cf-3',
    options: { ...cfBase.options, custom_name: 'Adv. Nair' }
  });
  bag = getLocalCart();
  assert.equal(bag.length, 2);

  // Retail items: same product + variant merges; different variant stays separate
  await addToCart({ productId: 91, name: 'Lumo Lamp', price: 1200, quantity: 1, options: { Color: 'Ivory' } });
  await addToCart({ productId: 91, name: 'Lumo Lamp', price: 1200, quantity: 1, options: { Color: 'Ivory' } });
  await addToCart({ productId: 91, name: 'Lumo Lamp', price: 1200, quantity: 1, options: { Color: 'Obsidian' } });

  bag = getLocalCart();
  const retailLines = bag.filter((it) => !it.options?.is_custom_forge);
  assert.equal(retailLines.length, 2);
  assert.equal(retailLines[0].quantity, 2);
  assert.equal(retailLines[1].quantity, 1);

  // Update quantity & verify Marshans ₹80 shipping + totals update accurately
  await updateCartQuantity(cfBase.id, 1);
  bag = getLocalCart();
  const summary = getCartSummary(bag, {
    storeId: 2,
    standardFee: 80,
    codFee: 40,
    freeShippingEnabled: false,
    freeShippingThreshold: 0,
    source: 'backend'
  });
  assert.equal(summary.subtotal, 3699 * 3 + 3699 + 1200 * 3);
  assert.equal(summary.shipping, 80);
  assert.equal(summary.total, summary.subtotal + 80);

  // Remove items down to empty state
  for (const row of bag) {
    await removeFromCart(row.id);
  }
  assert.equal(getLocalCart().length, 0);
});

test('8. Lady Justice inline stepper replaces CTA, increments/decrements, and restores CTA on qty=1 decrement', async () => {
  installBrowser({ user: null });
  const { addCustomForgeToCart, findCustomForgeCartItem, getLocalCart, updateCartQuantity, clearCart } =
    await loadModule('src/lib/api/cart.ts');
  await clearCart();

  const ljSource = readFileSync(resolve('src/components/react/LadyJusticePurchase.tsx'), 'utf8');
  assert.ok(ljSource.includes('lady-inline-bag-stepper'));
  assert.equal(ljSource.includes('qty-picker-wrap'), false);

  const probe = {
    id: 'cf-inline-1',
    productId: 2,
    name: 'Lady Justice Statue (1 feet)',
    slug: 'lady-justice',
    sku: 'MRSH-CF-LJ-1FT',
    price: 3699,
    quantity: 1,
    imageUrl: '/assets/products/custom-forge/name plate front.png',
    options: {
      is_custom_forge: true,
      variant_id: 'cf-lj-1ft',
      variant_key: 'cf-lj-1ft',
      custom_mode_enabled: false,
      nameplate_material: 'Vinyl'
    }
  };

  assert.equal(findCustomForgeCartItem(probe), null);
  await addCustomForgeToCart(probe);
  let matched = findCustomForgeCartItem(probe);
  assert.ok(matched && matched.quantity === 1);

  await updateCartQuantity(matched.id, 1, matched.quantity);
  matched = findCustomForgeCartItem(probe);
  assert.equal(matched?.quantity, 2);

  await updateCartQuantity(matched.id, -1, matched.quantity);
  matched = findCustomForgeCartItem(probe);
  assert.equal(matched?.quantity, 1);

  // Decrement at quantity 1 removes item so button restores
  await updateCartQuantity(matched.id, -1, matched.quantity);
  assert.equal(findCustomForgeCartItem(probe), null);
  assert.equal(getLocalCart().length, 0);
});
