import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadModule, installBrowser, installFetch } from './helpers/load.mjs';

const UNAVAILABLE = 'Shipping serviceability is temporarily unavailable. Please try again later.';
const NOT_SERVICEABLE = 'Delivery is not available for this PIN code.';

async function shippingWith(response) {
  installBrowser();
  const calls = installFetch(() => response);
  const mod = await loadModule('src/lib/api/shipping.ts');
  return { ...mod, calls };
}

const backend = (data) => ({ status: 200, body: { success: true, data } });

test('12. Shiprocket serviceable=true returns approved ₹80 shipping + ₹40 COD when cod_available', async () => {
  const { fetchShiprocketQuote, calls } = await shippingWith(backend({
    pincode: '521456',
    serviceable: true,
    shipping_fee_paise: 8000,
    shipping_fee_rupees: 80,
    cod_available: true,
    cod_fee_paise: 4000,
    cod_fee_rupees: 40,
    rate_source: 'shiprocket'
  }));
  const res = await fetchShiprocketQuote({ pincode: '521456', allowCod: true });
  assert.equal(res.success, true);
  assert.equal(res.serviceable, true);
  assert.equal(res.shipping_fee_rupees, 80);
  assert.equal(res.cod_available, true);
  assert.equal(res.cod_fee_rupees, 40);
  assert.equal(JSON.parse(calls[0].body).pincode, '521456');
  assert.equal(calls[0].headers['x-store-id'], '2');
});

test('13. Shiprocket serviceable=false blocks checkout safely', async () => {
  const { fetchShiprocketQuote } = await shippingWith(backend({
    pincode: '521456',
    serviceable: false,
    shipping_fee_paise: 0,
    shipping_fee_rupees: 0,
    cod_available: false,
    cod_fee_paise: 0,
    cod_fee_rupees: 0
  }));
  const res = await fetchShiprocketQuote({ pincode: '521456' });
  assert.equal(res.serviceable, false);
  assert.equal(res.cod_available, false);
});

test('14. Shiprocket backend failure / HTTP 503 / network error fails safely (never falls back to Velocity)', async () => {
  const responses = [
    { status: 503, body: { success: false, error: UNAVAILABLE } },
    { status: 500, body: null },
    backend(null)
  ];
  for (const response of responses) {
    const { fetchShiprocketQuote } = await shippingWith(response);
    const res = await fetchShiprocketQuote({ pincode: '521456' });
    assert.equal(res.success, false, JSON.stringify(response.body));
    assert.equal(res.serviceable, false);
    assert.equal(res.cod_available, false);
  }

  installBrowser();
  globalThis.fetch = async () => { throw new Error('offline'); };
  const { fetchShiprocketQuote } = await loadModule('src/lib/api/shipping.ts');
  const netErr = await fetchShiprocketQuote({ pincode: '521456' });
  assert.equal(netErr.success, false);
  assert.equal(netErr.serviceable, false);
});

test('14b. Shiprocket cod_available=false cleanly disables COD', async () => {
  const { fetchShiprocketQuote } = await shippingWith(backend({
    pincode: '560001',
    serviceable: true,
    shipping_fee_paise: 8000,
    shipping_fee_rupees: 80,
    cod_available: false,
    cod_fee_paise: 0,
    cod_fee_rupees: 0,
    rate_source: 'shiprocket'
  }));
  const res = await fetchShiprocketQuote({ pincode: '560001' });
  assert.equal(res.serviceable, true);
  assert.equal(res.shipping_fee_rupees, 80);
  assert.equal(res.cod_available, false);
  assert.equal(res.cod_fee_rupees, 0);
});

test('15. PIN accepts exactly 6 digits', async () => {
  const { isValidPincode, sanitizePincodeInput } = await shippingWith(backend(null));
  assert.equal(isValidPincode('521456'), true);
  assert.equal(sanitizePincodeInput('521456'), '521456');
  assert.equal(sanitizePincodeInput('52 14-56'), '521456', 'non-digits are stripped');
});

test('16. PIN rejects fewer or more than 6 digits (and is capped on input)', async () => {
  const { isValidPincode, sanitizePincodeInput, fetchShiprocketQuote, calls } =
    await shippingWith(backend({ serviceable: true }));
  for (const pin of ['52145', '5214567', '52a456', '', '      ']) assert.equal(isValidPincode(pin), false, pin);
  assert.equal(sanitizePincodeInput('52145678'), '521456', 'input is capped at 6 digits');
  assert.equal(sanitizePincodeInput('abc'), '');
  const res = await fetchShiprocketQuote({ pincode: '52145' });
  assert.equal(res.success, false);
  assert.equal(res.serviceable, false);
  assert.equal(calls.length, 0, 'no request for an invalid PIN');

  const checkout = readFileSync(resolve('src/components/react/CheckoutForm.jsx'), 'utf8');
  assert.match(checkout, /sanitizePincodeInput\(e\.target\.value\)/, 'PIN input strips non-digits');
  assert.match(checkout, /maxLength=\{6\}/);
  assert.match(checkout, /inputMode="numeric"/);
  assert.match(checkout, /if \(!isValidPincode\(formData\.postalCode\)\)/, 'submit is gated on a valid 6-digit PIN');
  assert.ok(!checkout.includes('Standard Air Delivery'), 'obsolete Standard Air Delivery removed');
});

test('17. checkout thumbnails resolve /uploads paths to the API host', async () => {
  installBrowser();
  const { resolveImageUrl } = await loadModule('src/lib/utils/media.ts');
  assert.equal(resolveImageUrl('/uploads/product-1.webp'), 'https://api.chipakk.shop/uploads/product-1.webp');
  assert.equal(resolveImageUrl('https://cdn.example.com/a.webp'), 'https://cdn.example.com/a.webp');
  assert.equal(resolveImageUrl(''), '/assets/placeholders/product-placeholder.svg');

  const checkout = readFileSync(resolve('src/components/react/CheckoutForm.jsx'), 'utf8');
  assert.match(checkout, /src=\{resolveImageUrl\(item\.imageUrl\)\}/);
  assert.doesNotMatch(checkout, /src=\{item\.imageUrl/);
});

test('18. cart page image behaviour is unchanged (still resolved through resolveImageUrl)', () => {
  const cartView = readFileSync(resolve('src/components/react/CartView.jsx'), 'utf8');
  assert.match(cartView, /src=\{resolveImageUrl\(item\.imageUrl\)\}/);
});
