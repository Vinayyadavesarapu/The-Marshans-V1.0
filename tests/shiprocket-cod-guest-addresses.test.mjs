import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadModule, installBrowser, installFetch } from './helpers/load.mjs';

test('1. Shiprocket quote client sends Store 2 headers and parses prepaid/COD fees accurately', async () => {
  installBrowser();
  const calls = installFetch((url, opts) => ({
    status: 200,
    body: {
      success: true,
      data: {
        pincode: '560060',
        serviceable: true,
        shipping_fee_paise: 9400,
        shipping_fee_rupees: 94,
        cod_available: true,
        cod_fee_paise: 4500,
        cod_fee_rupees: 45,
        courier_name: 'Delhivery Air',
        etd: '4 days',
        rate_source: 'shiprocket'
      }
    }
  }));

  const { fetchShiprocketQuote } = await loadModule('src/lib/api/shipping.ts');
  const q = await fetchShiprocketQuote({ pincode: '560060', state: 'Karnataka' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers['x-store-id'], '2');
  assert.equal(calls[0].headers['x-store-code'], 'marshans');
  assert.equal(q.serviceable, true);
  assert.equal(q.shipping_fee_rupees, 94);
  assert.equal(q.cod_available, true);
  assert.equal(q.cod_fee_rupees, 45);
  assert.equal(q.rate_source, 'shiprocket');
});

test('2. Storefront never embeds server secrets (Shiprocket / Razorpay secrets)', () => {
  const srcFiles = [
    'src/lib/api/payments.ts',
    'src/lib/api/shipping.ts',
    'src/lib/api/addresses.ts',
    'src/components/react/CheckoutForm.jsx'
  ];
  for (const rel of srcFiles) {
    const src = readFileSync(resolve(rel), 'utf8');
    assert.ok(!src.includes('MARSHANS_SHIPROCKET_PASSWORD'), `${rel} must not contain Shiprocket password`);
    assert.ok(!src.includes('MARSHANS_RAZORPAY_KEY_SECRET'), `${rel} must not contain Razorpay secret`);
    assert.ok(!src.includes('CHIPAKK_RAZORPAY'), `${rel} must never reference Store 1 credentials`);
  }
});

test('3. LaunchMode COMING_SOON + Lady Justice presentation remains untouched', () => {
  const lm = readFileSync(resolve('src/config/launchMode.ts'), 'utf8');
  assert.match(lm, /LAUNCH_MODE:\s*LaunchMode\s*=\s*'COMING_SOON'/);

  const ordersList = readFileSync(resolve('src/components/react/OrdersList.jsx'), 'utf8');
  assert.ok(ordersList.includes('isCodPaymentOrder'), 'OrdersList must distinguish COD from pending online payment');

  const orderSuccess = readFileSync(resolve('src/components/react/OrderSuccess.jsx'), 'utf8');
  assert.ok(orderSuccess.includes('getMarshansCheckoutOrderConfirmation'), 'OrderSuccess must support guest confirmation lookup');
  assert.ok(!orderSuccess.includes('Velocity Air Express'), 'OrderSuccess must use Shiprocket instead of Velocity branding');
  assert.ok(!orderSuccess.includes('Standard Air Delivery'), 'OrderSuccess must not contain obsolete Standard Air Delivery copy');
  assert.ok(!ordersList.includes('Velocity Air Express'), 'OrdersList must not contain Velocity Air Express');
  assert.ok(!ordersList.includes('Standard Air Delivery'), 'OrdersList must not contain obsolete Standard Air Delivery copy');
});

// --- Mini-React + Firebase Stub Harness for CheckoutForm E2E Verification ----------------------------
const REACT_STUB = `
  const rt = () => globalThis.__miniReact;
  export function useState(init) { return rt().useState(init); }
  export function useEffect(fn, deps) { return rt().useEffect(fn, deps); }
  export default { useState, useEffect };
`;
const JSX_STUB = `
  export function jsx(type, props) { return { type, props: props || {} }; }
  export const jsxs = jsx;
  export const Fragment = 'Fragment';
`;
const FB_CLIENT_STUB = `
  export function onAuthStateChange(cb) {
    const rt = globalThis.__mockAuthUser ?? null;
    setTimeout(() => cb(rt), 0);
    return () => {};
  }
  export async function getCurrentIdToken() {
    return globalThis.__mockAuthUser ? 'mock-firebase-jwt' : null;
  }
  export function getFirebaseClient() {
    const user = globalThis.__mockAuthUser ?? null;
    return { app: {}, auth: { currentUser: user ? { ...user, getIdToken: async () => 'mock-firebase-jwt' } : null } };
  }
`;
const checkoutTestPlugin = {
  name: 'checkout-e2e-stubs',
  setup(b) {
    b.onResolve({ filter: /^react(\/jsx-runtime|\/jsx-dev-runtime)?$/ }, (args) => ({ path: args.path, namespace: 'mini-react' }));
    b.onResolve({ filter: /firebase\/client$/ }, (args) => ({ path: args.path, namespace: 'fb-stub' }));
    b.onLoad({ filter: /.*/, namespace: 'mini-react' }, (args) => ({
      contents: args.path === 'react' ? REACT_STUB : JSX_STUB,
      loader: 'js'
    }));
    b.onLoad({ filter: /.*/, namespace: 'fb-stub' }, () => ({
      contents: FB_CLIENT_STUB,
      loader: 'js'
    }));
  }
};

function mountCheckout(Component) {
  const slots = [];
  const prevDeps = [];
  let index = 0;
  let pendingEffects = [];
  globalThis.__miniReact = {
    useState(init) {
      const i = index++;
      if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      const set = (v) => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; };
      return [slots[i], set];
    },
    useEffect(fn, deps) {
      const i = index++;
      const prev = prevDeps[i];
      const changed = !prev || !deps || deps.some((d, idx) => !Object.is(d, prev[idx]));
      if (changed) {
        prevDeps[i] = deps ? [...deps] : undefined;
        pendingEffects.push(fn);
      }
    }
  };
  const render = () => {
    index = 0;
    const tree = Component();
    const runNow = pendingEffects;
    pendingEffects = [];
    for (const fn of runNow) fn();
    return tree;
  };
  const settle = async () => {
    for (let i = 0; i < 12; i++) {
      render();
      await new Promise((r) => setTimeout(r, 0));
    }
    return render();
  };
  return { render, settle };
}

function findNode(node, pred) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) { const hit = findNode(child, pred); if (hit) return hit; }
    return null;
  }
  if (node.type && pred(node)) return node;
  return node.props ? findNode(node.props.children, pred) : null;
}
function textOfNode(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOfNode).join('');
  return node.props ? textOfNode(node.props.children) : '';
}

async function setupCheckoutScenario({ authUser = null, cartItems, savedAddrs = [], quoteHandler }) {
  const { win } = installBrowser();
  globalThis.__mockAuthUser = authUser;
  win.localStorage.setItem('marshans_cart_cache_v1', JSON.stringify(cartItems || [
    { id: '1', productId: 11, marshansProductId: 11, name: 'LUMO Lamp', slug: 'lumo', sku: 'LUMO-1', price: 2000, quantity: 1, imageUrl: '/uploads/lumo.webp' }
  ]));
  win.location.href = 'https://themarshans.shop/checkout';

  const rzpInstances = [];
  win.Razorpay = class {
    constructor(opts) { this.options = opts; this.opened = false; rzpInstances.push(this); }
    on() {}
    open() { this.opened = true; }
  };

  const apiCalls = installFetch((url, opts = {}) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/api/marshans/shipping/quote')) {
      return quoteHandler ? quoteHandler(JSON.parse(opts.body || '{}')) : {
        status: 200,
        body: {
          success: true,
          data: {
            pincode: '560001',
            serviceable: true,
            shipping_fee_paise: 8000,
            shipping_fee_rupees: 80,
            cod_available: true,
            cod_fee_paise: 4000,
            cod_fee_rupees: 40,
            courier_name: 'Delhivery Air',
            rate_source: 'shiprocket'
          }
        }
      };
    }
    if (u.pathname.endsWith('/api/customer/addresses')) {
      return { status: 200, body: { success: true, data: savedAddrs } };
    }
    if (u.pathname.endsWith('/api/cart')) {
      return { status: 200, body: { success: true, data: { items: [] } } };
    }
    if (u.pathname.endsWith('/api/coupons/validate')) {
      const body = JSON.parse(opts.body || '{}');
      return {
        status: 200,
        body: {
          success: true,
          data: {
            code: body.code || 'MARS200',
            discount_type: 'fixed',
            discount_value: 200,
            discount_rupees: 200
          }
        }
      };
    }
    if (u.pathname.endsWith('/api/marshans/checkout/order')) {
      const body = JSON.parse(opts.body || '{}');
      const isCod = body.payment_method === 'COD';
      const totalPaise = 200000 + 8000 + (isCod ? 4000 : 0);
      return {
        status: 200,
        body: {
          success: true,
          data: {
            order_id: 501,
            order_number: isCod ? 'MRSH-COD501' : 'MRSH-ONL501',
            guest_order_token: 'gst_tok_501',
            total_price_paise: totalPaise
          }
        }
      };
    }
    if (u.pathname.endsWith('/api/marshans/checkout/payment/create')) {
      return {
        status: 200,
        body: {
          success: true,
          data: {
            key_id: 'rzp_test_key',
            gateway_order_id: 'order_Guest501',
            amount: 208000,
            currency: 'INR',
            order_id: 501,
            order_number: 'MRSH-ONL501'
          }
        }
      };
    }
    return { status: 404, body: { success: false, error: `unexpected ${u.pathname}` } };
  });

  const { default: CheckoutForm } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [checkoutTestPlugin] });
  const app = mountCheckout(CheckoutForm);
  await app.settle();
  return { app, apiCalls, rzpInstances, win };
}

test('4. Guest Prepaid Checkout displays ₹80 Shipping (no ₹50, no COD fee) & creates ₹2,080 Razorpay order', async () => {
  const { app, apiCalls, rzpInstances } = await setupCheckoutScenario({});
  const fill = (name, value) => {
    const inp = findNode(app.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  fill('email', 'guest@example.com');
  fill('phone', '9876543210');
  fill('fullName', 'Guest Buyer');
  fill('addressLine1', '12 MG Road');
  fill('city', 'Bengaluru');
  fill('state', 'Karnataka');
  fill('postalCode', '560001');

  const tree = await app.settle();
  const txt = textOfNode(tree);
  assert.ok(!txt.includes('Standard Air Delivery'), 'Must never display Standard Air Delivery');
  assert.ok(!txt.includes('₹50'), 'Must never display obsolete ₹50 shipping');
  assert.ok(txt.includes('Shipping (Prepaid)₹80'), 'Must show Prepaid Shipping ₹80');
  assert.ok(txt.includes('Final Payable₹2,080'), 'Prepaid Final Payable must equal ₹2,000 + ₹80 = ₹2,080');
  assert.ok(!txt.includes('112') && !txt.includes('subsidy'), 'Must never expose internal Shiprocket cost or subsidy');

  const form = findNode(app.render(), (n) => n.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  await app.settle();

  assert.equal(rzpInstances.length, 1);
  assert.equal(rzpInstances[0].opened, true);
  assert.equal(rzpInstances[0].options.amount, 208000);
  assert.ok(apiCalls.some((c) => c.url.includes('/api/marshans/checkout/order')));
});

test('5. Guest COD Checkout displays ₹80 Shipping + ₹40 COD Fee & places ₹2,120 COD order', async () => {
  const { app, apiCalls, win } = await setupCheckoutScenario({});
  const fill = (name, value) => {
    const inp = findNode(app.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  fill('email', 'cod@example.com');
  fill('phone', '9876543210');
  fill('fullName', 'COD Buyer');
  fill('addressLine1', '12 MG Road');
  fill('city', 'Bengaluru');
  fill('state', 'Karnataka');
  fill('postalCode', '560001');
  await app.settle();

  const codRadio = findNode(app.render(), (n) => n.type === 'input' && n.props.value === 'COD');
  assert.ok(codRadio, 'COD radio option must render when Shiprocket confirms cod_available');
  codRadio.props.onChange();

  const tree = await app.settle();
  const txt = textOfNode(tree);
  assert.ok(txt.includes('Shipping (COD)₹80'), 'Must show COD Shipping ₹80');
  assert.ok(txt.includes('COD Fee₹40'), 'Must show COD Fee ₹40');
  assert.ok(txt.includes('Final Payable₹2,120'), 'COD Final Payable must equal ₹2,000 + ₹80 + ₹40 = ₹2,120');

  const form = findNode(app.render(), (n) => n.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  await app.settle();

  const orderCall = apiCalls.find((c) => c.url.includes('/api/marshans/checkout/order'));
  assert.ok(orderCall);
  assert.equal(JSON.parse(orderCall.body).payment_method, 'COD');
  assert.match(win.location.href, /\/order-confirmation\?orderNumber=MRSH-COD501&total=2120/);
});

test('6. COD unavailable for a PIN code hides COD completely and forces Prepaid', async () => {
  const { app } = await setupCheckoutScenario({
    quoteHandler: () => ({
      status: 200,
      body: {
        success: true,
        data: {
          pincode: '799001',
          serviceable: true,
          shipping_fee_paise: 8000,
          shipping_fee_rupees: 80,
          cod_available: false,
          cod_fee_paise: 0,
          cod_fee_rupees: 0,
          rate_source: 'shiprocket'
        }
      }
    })
  });
  const pinInput = findNode(app.render(), (n) => n.type === 'input' && n.props.name === 'postalCode');
  pinInput.props.onChange({ target: { name: 'postalCode', value: '799001' } });
  const tree = await app.settle();

  const codRadio = findNode(tree, (n) => n.type === 'input' && n.props.value === 'COD');
  assert.equal(codRadio, null, 'COD radio option MUST be hidden when Shiprocket reports cod_available=false');
  assert.ok(textOfNode(tree).includes('Cash on Delivery is unavailable for PIN code 799001'));
});

test('7. Shiprocket serviceability failure blocks submit safely without ₹50 or Velocity fallback', async () => {
  const { app, apiCalls, rzpInstances } = await setupCheckoutScenario({
    quoteHandler: () => ({ status: 503, body: { success: false, error: 'Shiprocket temporarily unreachable' } })
  });
  const fill = (name, value) => {
    const inp = findNode(app.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  fill('email', 'g@b.co');
  fill('phone', '9876543210');
  fill('fullName', 'Buyer');
  fill('addressLine1', '12 Main');
  fill('city', 'Delhi');
  fill('state', 'Delhi');
  fill('postalCode', '110001');
  await app.settle();

  const form = findNode(app.render(), (n) => n.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  const tree = await app.settle();

  assert.ok(!apiCalls.some((c) => c.url.includes('/checkout/order') || c.url.includes('/orders')));
  assert.equal(rzpInstances.length, 0);
  assert.match(textOfNode(tree), /Shiprocket temporarily unreachable|Delivery is not available/i);
});

test('8. Logged-in customer with saved address auto-fetches Shiprocket quote & applies coupon cleanly', async () => {
  const { app, apiCalls } = await setupCheckoutScenario({
    authUser: { uid: 'fb_u1', email: 'buyer@example.com', displayName: 'Logged Buyer' },
    savedAddrs: [{
      id: 91, label: 'Home', full_name: 'Logged Buyer', phone: '9876543210',
      address_line: '42 Indiranagar', address_line2: '', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', is_default: 1
    }]
  });

  const tree1 = await app.settle();
  const quoteCalls = apiCalls.filter((c) => c.url.includes('/api/marshans/shipping/quote'));
  assert.ok(quoteCalls.length >= 1, 'Saved address loading must automatically query Shiprocket quote API');
  assert.equal(JSON.parse(quoteCalls[0].body).pincode, '560038');

  // Apply ₹200 coupon on ₹2,000 item with ₹80 prepaid shipping -> Final Payable ₹1,880 (zero duplicate fees)
  const cInp = findNode(tree1, (n) => n.type === 'input' && n.props.className === 'checkout-coupon-input');
  cInp.props.onChange({ target: { value: 'MARS200' } });
  await app.settle();
  const cBtn = findNode(app.render(), (n) => n.type === 'button' && n.props.className === 'checkout-coupon-apply-btn');
  await cBtn.props.onClick({ preventDefault() {} });
  const tree2 = await app.settle();

  const txt2 = textOfNode(tree2);
  assert.ok(txt2.includes('−₹200'), 'Coupon discount ₹200 must display');
  assert.ok(txt2.includes('Shipping (Prepaid)₹80'), 'Shipping ₹80 must stay intact');
  assert.ok(txt2.includes('Final Payable₹1,880'), 'Payable must equal 2000 - 200 + 80 = 1880');

  globalThis.__mockAuthUser = null;
});

test('9. Order mapper normalizes COD fee cleanly for OrderSuccess & OrdersList tracking', async () => {
  installBrowser();
  const { normalizeOrder } = await loadModule('src/lib/api/orderMapper.ts');
  const mapped = normalizeOrder({
    id: 501,
    order_number: 'MRSH-COD501',
    store_id: 2,
    payment_method: 'COD',
    payment_status: 'pending',
    fulfillment_status: 'order_placed',
    subtotal: 200000,
    shipping_charge: 8000,
    cod_fee: 4000,
    total_price: 212000,
    shipping_address: JSON.stringify({ name: 'Buyer', phone: '9876543210', address: '12 Main', city: 'Bengaluru', state: 'KA', pincode: '560001' }),
    items: []
  });
  assert.equal(mapped.shipping_amount, 80);
  assert.equal(mapped.cod_fee_amount, 40);
  assert.equal(mapped.total_amount, 2120);
});

test('10. CartView displays ₹80 shipping (+₹40 COD note), evicts stale ₹50 sessionStorage, and keeps ₹80 across revisit', async () => {
  const mountAndCheckCart = async (existingLegacyCache) => {
    const { win } = installBrowser();
    globalThis.__mockAuthUser = null;
    if (existingLegacyCache) {
      win.sessionStorage.setItem('marshans_shipping_policy', JSON.stringify({ storeId: 2, standardFee: 50, freeShippingEnabled: false, freeShippingThreshold: 0, source: 'cache' }));
    }
    win.localStorage.setItem('marshans_cart_cache_v1', JSON.stringify([
      { id: '1', productId: 11, marshansProductId: 11, name: 'LUMO Lamp', slug: 'lumo', sku: 'LUMO-1', price: 2000, quantity: 1, imageUrl: '/uploads/lumo.webp' }
    ]));

    const calls = installFetch((url) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/api/settings')) {
        return {
          status: 200,
          body: {
            success: true,
            data: {
              settings: {
                store_id: 2,
                shipping_fee: 8000,
                shipping_fee_rupees: 80,
                cod_fee: 4000,
                cod_fee_rupees: 40,
                free_shipping_enabled: false,
                free_shipping_threshold: 0
              }
            }
          }
        };
      }
      return { status: 200, body: { success: true, data: {} } };
    });

    const { default: CartView } = await loadModule('src/components/react/CartView.jsx', { plugins: [checkoutTestPlugin] });
    const app = mountCheckout(CartView);
    const tree = await app.settle();
    return { txt: textOfNode(tree), calls, win };
  };

  // First visit with stale ₹50 cache in sessionStorage
  const first = await mountAndCheckCart(true);
  assert.equal(first.win.sessionStorage.getItem('marshans_shipping_policy'), null, 'Stale v1 ₹50 sessionStorage key must be evicted');
  assert.ok(!first.txt.includes('₹50'), 'Cart must NEVER show ₹50');
  assert.ok(first.txt.includes('₹80'), 'Cart must show ₹80 shipping');
  assert.ok(first.txt.includes('+₹40 for COD'), 'Cart must show ₹40 COD note from backend settings');
  assert.ok(first.txt.includes('Final Payable₹2,080'), 'Cart total must equal ₹2,000 + ₹80 = ₹2,080');
  assert.ok(first.calls.some((c) => new URL(c.url).pathname.endsWith('/api/settings')));

  // Revisit / refresh Cart page -> ₹50 must never return
  const second = await mountAndCheckCart(false);
  assert.ok(!second.txt.includes('₹50'));
  assert.ok(second.txt.includes('Final Payable₹2,080'));
});

test('11. All storefront form placeholders use generic Rahul examples without personal info', () => {
  const files = [
    'src/components/react/CheckoutForm.jsx',
    'src/components/react/ProfileManager.jsx',
    'src/components/react/IndustrialOrdersForm.tsx',
    'src/components/react/Custom3DStudio.jsx'
  ];
  for (const rel of files) {
    const src = readFileSync(resolve(rel), 'utf8');
    assert.ok(!/Vinay\s*Yadav/i.test(src), `${rel} must not contain personal name placeholder`);
    assert.ok(!src.includes('9876543210'), `${rel} must not contain 9876543210 placeholder`);
    assert.ok(!src.includes('98765 43210'), `${rel} must not contain 98765 43210 placeholder`);
    assert.ok(!src.includes('collector@themarshans.shop'), `${rel} must not contain collector@themarshans.shop`);
  }
  const checkoutSrc = readFileSync(resolve('src/components/react/CheckoutForm.jsx'), 'utf8');
  assert.ok(checkoutSrc.includes('placeholder="Rahul"'));
  assert.ok(checkoutSrc.includes('placeholder="rahul@gmail.com"'));
  assert.ok(checkoutSrc.includes('placeholder="12345678"'));
  assert.ok(checkoutSrc.includes('placeholder="Flat 101, Example Street"'));
  assert.ok(checkoutSrc.includes('placeholder="500001"'));
});

test('12. Guest Prepaid retry reuses pendingOrder & COD limit/Custom Forge reasons display accurately', async () => {
  // A. Custom Forge product COD unavailable reason
  const cfRes = await setupCheckoutScenario({
    cartItems: [{ id: 'cf-1', productId: 2, name: 'Lady Justice (1 FT)', slug: 'lady-justice', sku: 'MRSH-CF-LJ-1FT', price: 3699, quantity: 1, imageUrl: '/uploads/lj.webp', options: { is_custom_forge: true, variant_id: 2, size_label: '1 FT' } }],
    quoteHandler: () => ({
      status: 200,
      body: {
        success: true,
        data: { pincode: '500001', serviceable: true, shipping_fee_paise: 8000, shipping_fee_rupees: 80, cod_available: false, cod_fee_paise: 0, cod_fee_rupees: 0, cod_unavailable_reason: 'custom_forge_prepaid_only', rate_source: 'shiprocket' }
      }
    })
  });
  const cfPin = findNode(cfRes.app.render(), (n) => n.type === 'input' && n.props.name === 'postalCode');
  cfPin.props.onChange({ target: { name: 'postalCode', value: '500001' } });
  const cfTree = await cfRes.app.settle();
  assert.equal(findNode(cfTree, (n) => n.type === 'input' && n.props.value === 'COD'), null);
  assert.ok(textOfNode(cfTree).includes('unavailable for made-to-order Custom Forge products'));

  // B. Retail order above COD limit reason
  const capRes = await setupCheckoutScenario({
    quoteHandler: () => ({
      status: 200,
      body: {
        success: true,
        data: { pincode: '500001', serviceable: true, shipping_fee_paise: 8000, shipping_fee_rupees: 80, cod_available: false, cod_fee_paise: 0, cod_fee_rupees: 0, cod_unavailable_reason: 'cod_limit_exceeded', cod_max_amount_rupees: 10000, rate_source: 'shiprocket' }
      }
    })
  });
  const capPin = findNode(capRes.app.render(), (n) => n.type === 'input' && n.props.name === 'postalCode');
  capPin.props.onChange({ target: { name: 'postalCode', value: '500001' } });
  const capTree = await capRes.app.settle();
  assert.equal(findNode(capTree, (n) => n.type === 'input' && n.props.value === 'COD'), null);
  assert.ok(textOfNode(capTree).includes('only for orders up to ₹10,000'));

  // C. Guest Prepaid retry after Razorpay modal dismissal reuses existing direct order without creating duplicates
  const retryRes = await setupCheckoutScenario({});
  const fill = (name, value) => {
    const inp = findNode(retryRes.app.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  fill('email', 'rahul@gmail.com');
  fill('phone', '9876543210');
  fill('fullName', 'Rahul');
  fill('addressLine1', 'Flat 101 Example Street');
  fill('city', 'Hyderabad');
  fill('state', 'Telangana');
  fill('postalCode', '500001');
  await retryRes.app.settle();

  const form = findNode(retryRes.app.render(), (n) => n.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  await retryRes.app.settle();
  // Simulate dismissing Razorpay & retrying submit immediately
  retryRes.rzpInstances[0].options.modal.ondismiss();
  await retryRes.app.settle();
  const form2 = findNode(retryRes.app.render(), (n) => n.type === 'form');
  await form2.props.onSubmit({ preventDefault() {} });
  await retryRes.app.settle();

  const orderCreateCalls = retryRes.apiCalls.filter((c) => new URL(c.url).pathname.endsWith('/api/marshans/checkout/order'));
  assert.equal(orderCreateCalls.length, 1, 'Retry after Razorpay dismissal must reuse pending guest order without duplicate creation');
  assert.equal(retryRes.rzpInstances.length, 2, 'Razorpay modal reopens cleanly on retry');
});

test('13. ₹3,999 checkout pricing (₹4,079 prepaid / ₹4,119 COD), coupon recalculation, and 503 failure clarity', async () => {
  const { app } = await setupCheckoutScenario({
    cartItems: [
      { id: 'r-3999', productId: 19, marshansProductId: 19, name: 'LUMO Collector 3999', slug: 'lumo-3999', sku: 'LUMO-3999', price: 3999, quantity: 1, imageUrl: '/uploads/lumo.webp' }
    ]
  });
  const fill = (name, value) => {
    const inp = findNode(app.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  fill('postalCode', '560001');
  const treePrepaid = await app.settle();
  const txtPrepaid = textOfNode(treePrepaid);
  assert.ok(txtPrepaid.includes('Shipping (Prepaid)₹80'));
  assert.ok(txtPrepaid.includes('Final Payable₹4,079'));
  assert.ok(txtPrepaid.includes('Pay Securely with Razorpay (₹4,079)'));

  const codRadio = findNode(app.render(), (n) => n.type === 'input' && n.props.value === 'COD');
  assert.ok(codRadio, 'COD radio must be visible for serviceable ₹3,999 retail order');
  codRadio.props.onChange();
  const treeCod = await app.settle();
  const txtCod = textOfNode(treeCod);
  assert.ok(txtCod.includes('Shipping (COD)₹80'));
  assert.ok(txtCod.includes('COD Fee₹40'));
  assert.ok(txtCod.includes('Final Payable₹4,119'));
  assert.ok(txtCod.includes('Place COD Order (₹4,119)'));

  // Apply ₹200 coupon while COD selected -> ₹3,999 - ₹200 + ₹80 + ₹40 = ₹3,919
  const cInp = findNode(treeCod, (n) => n.type === 'input' && n.props.className === 'checkout-coupon-input');
  cInp.props.onChange({ target: { value: 'MARS200' } });
  await app.settle();
  const cBtn = findNode(app.render(), (n) => n.type === 'button' && n.props.className === 'checkout-coupon-apply-btn');
  await cBtn.props.onClick({ preventDefault() {} });
  const treeCoupon = await app.settle();
  assert.ok(textOfNode(treeCoupon).includes('Final Payable₹3,919'));

  // Provider 503 failure marks Shipping Unavailable clearly without showing "An internal error occurred"
  const failRes = await setupCheckoutScenario({
    cartItems: [
      { id: 'r-3999', productId: 19, marshansProductId: 19, name: 'LUMO Collector 3999', slug: 'lumo-3999', sku: 'LUMO-3999', price: 3999, quantity: 1, imageUrl: '/uploads/lumo.webp' }
    ],
    quoteHandler: () => ({ status: 503, body: { success: false, error: { message: 'Shipping serviceability is temporarily unavailable. Please try again later.', statusCode: 503 } } })
  });
  const pinFail = findNode(failRes.app.render(), (n) => n.type === 'input' && n.props.name === 'postalCode');
  pinFail.props.onChange({ target: { name: 'postalCode', value: '560001' } });
  const failTxt = textOfNode(await failRes.app.settle());
  assert.ok(failTxt.includes('Shipping serviceability is temporarily unavailable'));
  assert.ok(failTxt.includes('Unavailable'));
  assert.ok(!failTxt.includes('An internal error occurred'));
});

test('14. orderMapper & Orders API handle COD pending status, Shiprocket RTO/delivery states, refund fields & guest tracking', async () => {
  installBrowser();
  const calls = installFetch(() => ({
    status: 200,
    body: {
      success: true,
      data: {
        id: 990,
        order_number: 'MRSH-2026-GUEST',
        payment_method: 'COD',
        payment_status: 'pending',
        fulfillment_status: 'SHIPPED',
        shiprocket_status: 'IN_TRANSIT',
        total_price_rupees: 4119,
        shipping_charge_rupees: 80,
        cod_fee_rupees: 40,
        courier: 'Delhivery Air',
        tracking_no: 'AWB-GUEST-990',
        timeline: [{ status: 'ORDER_PLACED', note: 'Confirmed', created_at: '2026-12-20T10:00:00Z' }],
        activities: []
      }
    }
  }));

  const { normalizeOrder, formatFulfillmentStatus } = await loadModule('src/lib/api/orderMapper.ts');
  const { trackGuestOrder } = await loadModule('src/lib/api/orders.ts');

  // Confirmed COD starts with payment_status='pending' -> MUST NOT render 'Pending Payment'
  assert.equal(formatFulfillmentStatus('order_placed', 'pending', 'COD'), 'Order Placed');
  assert.equal(formatFulfillmentStatus('order_placed', 'pending', 'ONLINE'), 'Pending Payment');
  assert.equal(formatFulfillmentStatus('RTO_INITIATED', 'paid', 'ONLINE'), 'RTO Initiated');
  assert.equal(formatFulfillmentStatus('OUT_FOR_DELIVERY', 'paid', 'ONLINE'), 'Out For Delivery');
  assert.equal(formatFulfillmentStatus('DELIVERY_FAILED', 'paid', 'ONLINE'), 'Delivery Failed');
  assert.equal(formatFulfillmentStatus('CANCELLED', 'refunded', 'ONLINE'), 'Cancelled');

  const mappedRefund = normalizeOrder({
    id: 902,
    order_number: 'MRSH-REF-902',
    store_id: 2,
    payment_method: 'ONLINE',
    payment_status: 'refunded',
    fulfillment_status: 'CANCELLED',
    total_price: 407900,
    subtotal: 399900,
    shipping_charge: 8000,
    cod_fee: 0,
    refund_id: 'rfnd_902',
    refund_amount: 407900,
    refund_status: 'processed',
    awb_code: 'AWB902',
    courier_name: 'Delhivery Air'
  });
  assert.equal(mappedRefund.refund_id, 'rfnd_902');
  assert.equal(mappedRefund.refund_amount, 4079);
  assert.equal(mappedRefund.tracking_no, 'AWB902');
  assert.equal(mappedRefund.courier, 'Delhivery Air');

  const trackRes = await trackGuestOrder({ orderNumber: 'mrsh-2026-guest', contact: '9876543210' });
  assert.equal(trackRes.success, true);
  assert.equal(trackRes.order.order_number, 'MRSH-2026-GUEST');
  assert.equal(trackRes.order.cod_fee_rupees, 40);
  assert.equal(calls.length, 1);
  assert.equal(String(calls[0].headers['x-store-id']), '2');
});

test('15. CheckoutForm locks COD preview until PIN confirmed, sanitizes saved PIN, and re-quotes on saved-address re-selection', async () => {
  // A. Retail bag before PIN entry shows locked Verify PIN preview without selectable COD radio
  const retailPrePin = await setupCheckoutScenario({
    cartItems: [
      { id: 'r-bust', productId: 10, marshansProductId: 10, name: 'Portrait Bust', slug: 'bust', sku: 'MRSH-BUST-10', price: 4500, quantity: 1, imageUrl: '/uploads/bust.webp' }
    ]
  });
  const prePinTree = retailPrePin.app.render();
  assert.equal(findNode(prePinTree, (n) => n.type === 'input' && n.props.value === 'COD'), null);
  assert.ok(textOfNode(prePinTree).includes('Cash on Delivery (COD) — Verify PIN'));

  // B. Custom Forge Lady Justice (1 FT) pre-PIN shows Verify PIN preview (no premature "Online Prepaid Only"),
  //    unlocks BOTH Razorpay Prepaid (₹3,779) & COD (₹3,819) when Shiprocket returns cod_available=true, and places Custom Forge COD order
  const cfPrePin = await setupCheckoutScenario({
    cartItems: [
      {
        id: 'cf-1ft',
        productId: 1,
        name: 'Lady Justice (1 FT)',
        slug: 'lady-justice',
        sku: 'MRSH-CF-LJ-1FT',
        price: 3699,
        quantity: 1,
        imageUrl: '/uploads/lj.jpg',
        options: { is_custom_forge: true, variant_id: 'cf-lj-1ft', variant_numeric_id: 2, variant_key: 'cf-lj-1ft' }
      }
    ],
    quoteHandler: (body) => ({
      status: 200,
      body: {
        success: true,
        data: {
          pincode: body.pincode,
          serviceable: true,
          shipping_fee_paise: 8000,
          shipping_fee_rupees: 80,
          cod_available: (body.subtotal_paise || 0) <= 1000000,
          cod_fee_paise: (body.subtotal_paise || 0) <= 1000000 ? 4000 : 0,
          cod_fee_rupees: (body.subtotal_paise || 0) <= 1000000 ? 40 : 0,
          cod_unavailable_reason: (body.subtotal_paise || 0) > 1000000 ? 'cod_limit_exceeded' : null,
          cod_max_amount_rupees: 10000,
          courier_name: 'Delhivery Surface 5kg',
          rate_source: 'shiprocket'
        }
      }
    })
  });
  const cfPreTree = cfPrePin.app.render();
  assert.equal(findNode(cfPreTree, (n) => n.type === 'input' && n.props.value === 'COD'), null);
  assert.ok(textOfNode(cfPreTree).includes('Cash on Delivery (COD) — Verify PIN'));
  assert.ok(!textOfNode(cfPreTree).includes('Online Prepaid Only'));

  const cfFill = (name, value) => {
    const inp = findNode(cfPrePin.app.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  cfFill('email', 'lj-cod@example.com');
  cfFill('phone', '9876543210');
  cfFill('fullName', 'Rahul');
  cfFill('addressLine1', 'Flat 101, Example Street');
  cfFill('city', 'Hyderabad');
  cfFill('state', 'Telangana');
  cfFill('postalCode', '500001');
  const cfQuotedTree = await cfPrePin.app.settle();
  assert.ok(textOfNode(cfQuotedTree).includes('Pay Securely with Razorpay (₹3,779)'));

  const cfCodRadio = findNode(cfQuotedTree, (n) => n.type === 'input' && n.props.value === 'COD');
  assert.ok(cfCodRadio, 'Eligible Lady Justice order must display COD option');
  cfCodRadio.props.onChange();
  const cfCodSelectedTree = await cfPrePin.app.settle();
  assert.ok(textOfNode(cfCodSelectedTree).includes('Shipping (COD)₹80'));
  assert.ok(textOfNode(cfCodSelectedTree).includes('COD Fee₹40'));
  assert.ok(textOfNode(cfCodSelectedTree).includes('Final Payable₹3,819'));
  assert.ok(textOfNode(cfCodSelectedTree).includes('Place COD Order (₹3,819)'));

  const cfForm = findNode(cfCodSelectedTree, (n) => n.type === 'form');
  await cfForm.props.onSubmit({ preventDefault() {} });
  await cfPrePin.app.settle();
  const cfOrderCall = cfPrePin.apiCalls.find((c) => c.url.includes('/api/marshans/checkout/order'));
  assert.ok(cfOrderCall, 'Submitting Lady Justice COD must call /api/marshans/checkout/order');
  const cfOrderBody = JSON.parse(cfOrderCall.body);
  assert.equal(cfOrderBody.payment_method, 'COD');
  assert.equal(cfOrderBody.custom_forge_items[0].variant_id, 2);

  // B2. Over-cap Lady Justice (> ₹10,000) shows ₹10,000 cap notice rather than generic Custom Forge prepaid notice
  const cfCapRes = await setupCheckoutScenario({
    cartItems: [
      {
        id: 'cf-2ft-x2',
        productId: 1,
        name: 'Lady Justice (2 FT)',
        slug: 'lady-justice',
        sku: 'MRSH-CF-LJ-2FT',
        price: 5999,
        quantity: 2,
        imageUrl: '/uploads/lj.jpg',
        options: { is_custom_forge: true, variant_id: 'cf-lj-2ft', variant_numeric_id: 3, variant_key: 'cf-lj-2ft' }
      }
    ],
    quoteHandler: (body) => ({
      status: 200,
      body: {
        success: true,
        data: {
          pincode: body.pincode,
          serviceable: true,
          shipping_fee_paise: 8000,
          shipping_fee_rupees: 80,
          cod_available: false,
          cod_fee_paise: 0,
          cod_fee_rupees: 0,
          cod_unavailable_reason: 'cod_limit_exceeded',
          cod_max_amount_rupees: 10000,
          rate_source: 'shiprocket'
        }
      }
    })
  });
  const cfCapPin = findNode(cfCapRes.app.render(), (n) => n.type === 'input' && n.props.name === 'postalCode');
  cfCapPin.props.onChange({ target: { name: 'postalCode', value: '500001' } });
  const cfCapTree = await cfCapRes.app.settle();
  assert.equal(findNode(cfCapTree, (n) => n.type === 'input' && n.props.value === 'COD'), null);
  assert.ok(textOfNode(cfCapTree).includes('orders up to ₹10,000'));

  // C. Logged-in customer with spaced saved PIN ("500 001") gets auto-quoted & re-clicking same card refreshes quote cleanly
  let quoteCalls = 0;
  const savedRes = await setupCheckoutScenario({
    authUser: { uid: 'u-saved-1', email: 'buyer@example.com', displayName: 'Buyer' },
    savedAddrs: [
      {
        id: 77,
        label: 'Home',
        full_name: 'Buyer',
        phone: '9876543210',
        address_line: 'Plot 12',
        address_line2: '',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500 001',
        is_default: 1
      }
    ],
    cartItems: [
      { id: 'r-bust', productId: 10, marshansProductId: 10, name: 'Portrait Bust', slug: 'bust', sku: 'MRSH-BUST-10', price: 4500, quantity: 1, imageUrl: '/uploads/bust.webp' }
    ],
    quoteHandler: (body) => {
      quoteCalls += 1;
      return {
        status: 200,
        body: {
          success: true,
          data: {
            pincode: body.pincode,
            serviceable: true,
            shipping_fee_paise: 8000,
            shipping_fee_rupees: 80,
            cod_available: true,
            cod_fee_paise: 4000,
            cod_fee_rupees: 40,
            courier_name: 'Blue Dart Air',
            rate_source: 'shiprocket'
          }
        }
      };
    }
  });

  const hydratedTree = await savedRes.app.settle();
  assert.equal(quoteCalls, 1);
  assert.ok(findNode(hydratedTree, (n) => n.type === 'input' && n.props.value === 'COD'));

  // Re-click the already selected saved address card
  const addrCard = findNode(hydratedTree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('saved-addr-choice-card'));
  assert.ok(addrCard, 'Saved address card must render');
  addrCard.props.onClick();
  const reClickedTree = await savedRes.app.settle();
  assert.equal(quoteCalls, 2, 'Clicking saved address card again must trigger fresh Shiprocket quote');
  assert.ok(findNode(reClickedTree, (n) => n.type === 'input' && n.props.value === 'COD'));
  globalThis.__mockAuthUser = null;
});

test('16. Storefront address capture & serialization preserves full Rahul synthetic fields (including landmark) across Guest COD, Authenticated Prepaid Retail & Custom Forge', async () => {
  const { buildOrderPayload } = await loadModule('src/lib/api/checkoutPayload.ts');
  const formVals = {
    email: 'rahul@gmail.com',
    phone: '9876543210',
    fullName: 'Rahul',
    addressLine1: 'Flat 101, Example Street',
    addressLine2: 'Near Example Park',
    city: 'Hyderabad',
    state: 'Telangana',
    postalCode: '500001'
  };

  // A. Retail buildOrderPayload preserves combined address plus address_line1 & address_line2
  const retailPayload = buildOrderPayload(
    formVals,
    [{ productId: 10, marshansProductId: 10, quantity: 1 }],
    'RAZORPAY'
  );
  assert.equal(retailPayload.shipping_address.name, 'Rahul');
  assert.equal(retailPayload.shipping_address.phone, '9876543210');
  assert.equal(retailPayload.shipping_address.email, 'rahul@gmail.com');
  assert.equal(retailPayload.shipping_address.address, 'Flat 101, Example Street, Near Example Park');
  assert.equal(retailPayload.shipping_address.address_line1, 'Flat 101, Example Street');
  assert.equal(retailPayload.shipping_address.address_line2, 'Near Example Park');
  assert.equal(retailPayload.shipping_address.city, 'Hyderabad');
  assert.equal(retailPayload.shipping_address.state, 'Telangana');
  assert.equal(retailPayload.shipping_address.pincode, '500001');

  // B. Authenticated Custom Forge Razorpay Prepaid preserves addressLine1 & addressLine2
  const cfAuthCalls = [];
  const { win: cfWin } = installBrowser();
  globalThis.__mockAuthUser = { uid: 'fb_rahul_1', email: 'rahul@gmail.com', displayName: 'Rahul' };
  cfWin.localStorage.setItem('marshans_cart_cache_v1', JSON.stringify([{
    id: 'cf-1ft', productId: 1, name: 'Lady Justice (1 FT)', slug: 'lady-justice', sku: 'MRSH-CF-LJ-1FT',
    price: 3699, quantity: 1, imageUrl: '/uploads/lj.jpg',
    options: { is_custom_forge: true, variant_id: 'cf-lj-1ft', variant_numeric_id: 2, variant_key: 'cf-lj-1ft' }
  }]));
  cfWin.Razorpay = class { on() {} open() {} };
  installFetch((url, opts = {}) => {
    const u = new URL(url);
    cfAuthCalls.push({ path: u.pathname, body: opts.body ? JSON.parse(opts.body) : null });
    if (u.pathname.endsWith('/api/marshans/shipping/quote')) {
      return { status: 200, body: { success: true, data: { pincode: '500001', serviceable: true, shipping_fee_paise: 8000, shipping_fee_rupees: 80, cod_available: true, cod_fee_paise: 4000, cod_fee_rupees: 40, rate_source: 'shiprocket' } } };
    }
    if (u.pathname.endsWith('/api/customer/addresses')) {
      return { status: 200, body: { success: true, data: [] } };
    }
    if (u.pathname.endsWith('/api/custom-forge/orders')) {
      return { status: 201, body: { success: true, data: { id: 88, order_number: 'CF-MRSH-88' } } };
    }
    if (u.pathname.endsWith('/api/payments/create')) {
      return { status: 200, body: { success: true, data: { key_id: 'rzp_test', gateway_order_id: 'order_cf_88', amount: 377900, currency: 'INR' } } };
    }
    return { status: 200, body: { success: true, data: {} } };
  });

  const { default: CheckoutForm } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [checkoutTestPlugin] });
  const cfApp = mountCheckout(CheckoutForm);
  await cfApp.settle();
  const fillCf = (name, value) => {
    const inp = findNode(cfApp.render(), (n) => n.type === 'input' && n.props.name === name);
    inp.props.onChange({ target: { name, value } });
  };
  fillCf('email', formVals.email);
  fillCf('phone', formVals.phone);
  fillCf('fullName', formVals.fullName);
  fillCf('addressLine1', formVals.addressLine1);
  fillCf('addressLine2', formVals.addressLine2);
  fillCf('city', formVals.city);
  fillCf('state', formVals.state);
  fillCf('postalCode', formVals.postalCode);
  const readyTree = await cfApp.settle();
  const cfForm = findNode(readyTree, (n) => n.type === 'form');
  await cfForm.props.onSubmit({ preventDefault() {} });
  await cfApp.settle();

  const cfOrderReq = cfAuthCalls.find((c) => c.path.endsWith('/api/custom-forge/orders'));
  assert.ok(cfOrderReq, 'Authenticated Prepaid Custom Forge order must call /api/custom-forge/orders');
  assert.equal(cfOrderReq.body.shipping_address.address, 'Flat 101, Example Street, Near Example Park');
  assert.equal(cfOrderReq.body.shipping_address.addressLine1, 'Flat 101, Example Street');
  assert.equal(cfOrderReq.body.shipping_address.addressLine2, 'Near Example Park');
  assert.equal(cfOrderReq.body.shipping_address.pincode, '500001');
  globalThis.__mockAuthUser = null;
});
