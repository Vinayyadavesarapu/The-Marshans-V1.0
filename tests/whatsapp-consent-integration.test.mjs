import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadModule, installBrowser, installFetch, ROOT } from './helpers/load.mjs';

const REACT_STUB = `
  const rt = () => globalThis.__miniReact;
  export function useState(init) { return rt().useState(init); }
  export function useEffect(fn, deps) { return rt().useEffect(fn, deps); }
  export function useMemo(fn) { return fn(); }
  export default { useState, useEffect, useMemo };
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
  export async function logOut() {}
  export function getFirebaseClient() {
    const user = globalThis.__mockAuthUser ?? null;
    return { app: {}, auth: { currentUser: user ? { ...user, getIdToken: async () => 'mock-firebase-jwt' } : null } };
  }
`;

const uiTestPlugin = {
  name: 'whatsapp-consent-ui-stubs',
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

function mountComponent(Component) {
  const slots = [];
  const prevDeps = [];
  let index = 0;
  let pendingEffects = [];
  globalThis.__miniReact = {
    useState(init) {
      const i = index++;
      if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      const set = (v) => {
        slots[i] = typeof v === 'function' ? v(slots[i]) : v;
      };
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
    for (let i = 0; i < 10; i++) {
      render();
      await new Promise((r) => setTimeout(r, 0));
    }
    return render();
  };
  return { render, settle };
}

function findNode(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const found = findNode(n, predicate);
      if (found) return found;
    }
    return null;
  }
  if (typeof node.type === 'function') {
    return findNode(node.type(node.props || {}), predicate);
  }
  if (predicate(node)) return node;
  if (node.props?.children !== undefined) {
    const ch = Array.isArray(node.props.children) ? node.props.children : [node.props.children];
    for (const c of ch) {
      const found = findNode(c, predicate);
      if (found) return found;
    }
  }
  return null;
}

function textOfNode(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOfNode).join('');
  if (typeof node === 'object') {
    if (typeof node.type === 'function') return textOfNode(node.type(node.props || {}));
    return textOfNode(node.props?.children);
  }
  return '';
}

function installCheckoutWindowMocks({ authUser = null, cartItems, savedAddrs = [], quoteHandler }) {
  const { win } = installBrowser({ user: null });
  win.__mockRedirect = '';
  let currentHref = 'https://themarshans.shop/checkout';
  win.location = {
    get href() { return currentHref; },
    set href(v) { currentHref = String(v); win.__mockRedirect = currentHref; },
    search: '',
    pathname: '/checkout',
    hash: '',
    origin: 'https://themarshans.shop'
  };
  win.history = {
    replaceState(_state, _title, nextUrl) {
      currentHref = nextUrl.startsWith('http') ? nextUrl : `https://themarshans.shop${nextUrl}`;
      const u = new URL(currentHref);
      win.location.pathname = u.pathname;
      win.location.search = u.search;
      win.location.hash = u.hash;
    }
  };
  win.localStorage.setItem('marshans_cart_cache_v1', JSON.stringify(cartItems));

  const rzpInstances = [];
  win.Razorpay = function MockRazorpay(opts) {
    this.options = opts;
    this.events = {};
    this.opened = false;
    this.on = (ev, cb) => { this.events[ev] = cb; };
    this.open = () => { this.opened = true; };
    rzpInstances.push(this);
  };
  globalThis.Razorpay = win.Razorpay;
  globalThis.__mockAuthUser = authUser;

  const calls = installFetch((url, opts) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/api/settings')) {
      return { status: 200, body: { success: true, data: { free_shipping_threshold: 0, standard_shipping_fee: 80, shipping_fee_paise: 8000 } } };
    }
    if (u.pathname.endsWith('/api/cart')) {
      return {
        status: 200,
        body: {
          success: true,
          data: {
            items: cartItems.map((it) => ({
              id: it.id,
              product_id: it.productId,
              marshans_product_id: it.marshansProductId || it.productId,
              name: it.name,
              sku: it.sku,
              price: it.price,
              quantity: it.quantity,
              image_url: it.imageUrl,
              options: it.options
            }))
          }
        }
      };
    }
    if (u.pathname.endsWith('/api/custom-forge/products/lady-justice')) {
      return { status: 200, body: { success: true, data: { variants: [] } } };
    }
    if (u.pathname.endsWith('/api/customer/addresses') || u.pathname.endsWith('/api/addresses')) {
      return { status: 200, body: { success: true, data: savedAddrs } };
    }
    if (u.pathname.endsWith('/api/marshans/shipping/quote')) {
      if (quoteHandler) return quoteHandler();
      return {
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
            rate_source: 'shiprocket'
          }
        }
      };
    }
    if (u.pathname.endsWith('/api/marshans/checkout/order')) {
      const b = JSON.parse(opts.body || '{}');
      const isCod = b.payment_method === 'COD';
      return {
        status: 200,
        body: {
          success: true,
          data: {
            order_id: 701,
            order_number: isCod ? 'MRSH-COD701' : 'MRSH-PRE701',
            guest_order_token: 'secret_guest_tok_701',
            total_price_paise: isCod ? 212000 : 208000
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
            key_id: 'rzp_test_store2',
            gateway_order_id: 'order_rzp_701',
            amount: 208000,
            currency: 'INR',
            order_id: 701,
            order_number: 'MRSH-PRE701'
          }
        }
      };
    }
    if (u.pathname.endsWith('/api/marshans/checkout/payment/verify')) {
      return {
        status: 200,
        body: { success: true, data: { payment_status: 'paid', order_id: 701, order_number: 'MRSH-PRE701' } }
      };
    }
    if (u.pathname.endsWith('/api/orders')) {
      return { status: 200, body: { success: true, data: { id: 801, order_number: 'MRSH-RET801' } } };
    }
    if (u.pathname.endsWith('/api/custom-forge/orders')) {
      return { status: 200, body: { success: true, data: { id: 901, order_number: 'CF-MRSH-901' } } };
    }
    if (u.pathname.endsWith('/api/payments/create')) {
      return {
        status: 200,
        body: {
          success: true,
          data: { key_id: 'rzp_test_store2', gateway_order_id: 'order_auth_801', amount: 208000, currency: 'INR' }
        }
      };
    }
    return { status: 404, body: { success: false, error: `unhandled ${u.pathname}` } };
  });

  return { win, calls, rzpInstances };
}

test('1. Consent contract helpers normalize phones, enforce feedback=false & wording version mrsh_wa_tx_v1_2026_12', async () => {
  const mod = await loadModule('src/lib/api/whatsappConsent.ts');
  assert.equal(mod.WHATSAPP_TX_WORDING_VERSION, 'mrsh_wa_tx_v1_2026_12');
  assert.equal(
    mod.WHATSAPP_TX_CONSENT_LABEL,
    'Send me order confirmation and delivery updates on WhatsApp (optional).'
  );

  assert.equal(mod.normalizeConsentPhone('9876543210'), '919876543210');
  assert.equal(mod.normalizeConsentPhone('+91 98765-43210'), '919876543210');
  assert.equal(mod.normalizeConsentPhone('09876543210'), '919876543210');
  assert.equal(mod.normalizeConsentPhone('12345'), null);
  assert.equal(mod.normalizeConsentPhone('5123456789'), null);

  assert.deepEqual(mod.buildWhatsAppConsentPayload({ orderUpdates: true, phone: '9876543210' }), {
    order_updates: true,
    feedback: false,
    phone: '919876543210',
    wording_version: 'mrsh_wa_tx_v1_2026_12',
    feedback_wording_version: 'mrsh_wa_fb_v1_2026_12'
  });

  assert.deepEqual(mod.buildWhatsAppConsentPayload({ orderUpdates: true, phone: 'bad' }), {
    order_updates: false,
    feedback: false,
    wording_version: 'mrsh_wa_tx_v1_2026_12',
    feedback_wording_version: 'mrsh_wa_fb_v1_2026_12'
  });
});

test('2. CheckoutForm renders unchecked optional consent checkbox with exact label and hides feedback checkbox', async () => {
  const retailCart = [{ id: '1', productId: 5, marshansProductId: 5, name: 'Apollo Bust', price: 2000, quantity: 1, imageUrl: '/a.png' }];
  installCheckoutWindowMocks({ cartItems: retailCart });
  const { default: CheckoutForm } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [uiTestPlugin] });
  const app = mountComponent(CheckoutForm);
  const tree = await app.settle();

  const cb = findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent');
  assert.ok(cb, 'WhatsApp consent checkbox must render');
  assert.equal(cb.props.type, 'checkbox');
  assert.equal(cb.props.checked, false, 'Consent checkbox must be unchecked by default');

  const label = findNode(tree, (n) => n.type === 'label' && n.props.htmlFor === 'whatsapp-order-consent');
  assert.ok(label);
  assert.equal(textOfNode(label), 'Send me order confirmation and delivery updates on WhatsApp (optional).');

  const fbInput = findNode(tree, (n) => n.type === 'input' && /feedback/i.test(String(n.props.name || n.props.id || '')));
  assert.equal(fbInput, null, 'Feedback consent checkbox MUST remain hidden until separately approved');
});

test('3. Phone binding and reset behavior when phone is invalid, edited, cleared, or address switched', async () => {
  const retailCart = [{ id: '1', productId: 5, marshansProductId: 5, name: 'Apollo Bust', price: 2000, quantity: 1, imageUrl: '/a.png' }];
  installCheckoutWindowMocks({
    cartItems: retailCart,
    authUser: { uid: 'u1', email: 'c@test.in', displayName: 'Collector' },
    savedAddrs: [
      { id: 11, label: 'Home', full_name: 'Collector', phone: '9876543210', address_line: '12 Main St', address_line2: '', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', is_default: 1 },
      { id: 12, label: 'Work', full_name: 'Collector Work', phone: '9811122233', address_line: '88 Tech Park', address_line2: '', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', is_default: 0 }
    ]
  });
  const { default: CheckoutForm } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [uiTestPlugin] });
  const app = mountComponent(CheckoutForm);
  let tree = await app.settle();

  // Check consent with first address phone 9876543210
  findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.onChange({ target: { checked: true } });
  tree = await app.settle();
  assert.equal(findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.checked, true);

  // Switch to second saved address (different phone) -> consent MUST reset to unchecked
  const workBtn = findNode(tree, (n) => n.props?.role === 'button' && /Work/i.test(textOfNode(n)) && String(n.props.className || '').includes('saved-addr-choice-card'));
  workBtn.props.onClick();
  tree = await app.settle();
  assert.equal(findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.checked, false);
  assert.match(textOfNode(tree), /WhatsApp notification consent was reset/i);

  // Re-check with Work phone 9811122233, then type a modified phone -> consent MUST reset
  findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.onChange({ target: { checked: true } });
  tree = await app.settle();
  assert.equal(findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.checked, true);

  findNode(tree, (n) => n.type === 'input' && n.props.name === 'phone').props.onChange({ target: { name: 'phone', value: '9811122299' } });
  tree = await app.settle();
  assert.equal(findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.checked, false);

  // Clear phone and try checking -> must refuse to bind without valid 10-digit phone
  findNode(tree, (n) => n.type === 'input' && n.props.name === 'phone').props.onChange({ target: { name: 'phone', value: '' } });
  tree = await app.settle();
  findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.onChange({ target: { checked: true } });
  tree = await app.settle();
  assert.equal(findNode(tree, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.checked, false);
  assert.match(textOfNode(tree), /valid 10-digit mobile number/i);

  globalThis.__mockAuthUser = null;
});

test('4. Guest COD & Prepaid send exact consent (checked & unchecked) and NEVER put guestToken in URL', async () => {
  const retailCart = [{ id: '1', productId: 5, marshansProductId: 5, name: 'Apollo Bust', price: 2000, quantity: 1, imageUrl: '/a.png' }];
  // Case A: Guest COD unchecked (purchase must succeed)
  const codEnv = installCheckoutWindowMocks({ cartItems: retailCart });
  const { default: CheckoutForm1 } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [uiTestPlugin] });
  const app1 = mountComponent(CheckoutForm1);
  let tree1 = await app1.settle();
  for (const [k, v] of [['email', 'g@x.in'], ['phone', '9876543210'], ['fullName', 'G One'], ['addressLine1', '12 MG Road'], ['city', 'Bengaluru'], ['state', 'Karnataka'], ['postalCode', '560001']]) {
    findNode(tree1, (n) => n.type === 'input' && n.props.name === k).props.onChange({ target: { name: k, value: v } });
  }
  tree1 = await app1.settle();
  findNode(tree1, (n) => n.type === 'input' && n.props.value === 'COD').props.onChange();
  tree1 = await app1.settle();
  await findNode(tree1, (n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  await app1.settle();

  const codCall = codEnv.calls.find((c) => c.url.includes('/api/marshans/checkout/order'));
  const codBody = JSON.parse(codCall.body);
  assert.deepEqual(codBody.whatsapp_consent, {
    order_updates: false,
    feedback: false,
    phone: '919876543210',
    wording_version: 'mrsh_wa_tx_v1_2026_12',
    feedback_wording_version: 'mrsh_wa_fb_v1_2026_12'
  });
  assert.ok(!codEnv.win.__mockRedirect.includes('guestToken'), 'Redirect URL must NEVER include guestToken');
  assert.ok(!codEnv.win.__mockRedirect.includes('secret_guest_tok_701'), 'Redirect URL must NEVER contain raw token');
  assert.equal(codEnv.win.sessionStorage.getItem('marshans_guest_token_MRSH-COD701'), 'secret_guest_tok_701');

  // Case B: Guest Prepaid checked + payment failure + retry preserves opt-in & sanitizes redirect URL
  const preEnv = installCheckoutWindowMocks({ cartItems: retailCart });
  const { default: CheckoutForm2 } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [uiTestPlugin] });
  const app2 = mountComponent(CheckoutForm2);
  let tree2 = await app2.settle();
  for (const [k, v] of [['email', 'g2@x.in'], ['phone', '9876543210'], ['fullName', 'G Two'], ['addressLine1', '12 MG Road'], ['city', 'Bengaluru'], ['state', 'Karnataka'], ['postalCode', '560001']]) {
    findNode(tree2, (n) => n.type === 'input' && n.props.name === k).props.onChange({ target: { name: k, value: v } });
  }
  tree2 = await app2.settle();
  findNode(tree2, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.onChange({ target: { checked: true } });
  tree2 = await app2.settle();
  await findNode(tree2, (n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  tree2 = await app2.settle();

  const preCall = preEnv.calls.find((c) => c.url.includes('/api/marshans/checkout/order'));
  assert.equal(JSON.parse(preCall.body).whatsapp_consent.order_updates, true);
  assert.equal(JSON.parse(preCall.body).whatsapp_consent.feedback, false);

  // Simulate payment failed then retry
  preEnv.rzpInstances[0].events['payment.failed']({ error: { description: 'Bank declined' } });
  tree2 = await app2.settle();
  assert.match(textOfNode(tree2), /Bank declined/);

  await findNode(tree2, (n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  await app2.settle();
  assert.equal(preEnv.rzpInstances.length, 2, 'Retry must open fresh Razorpay modal');
  await preEnv.rzpInstances[1].options.handler({
    razorpay_order_id: 'order_rzp_701',
    razorpay_payment_id: 'pay_rzp_701',
    razorpay_signature: 'sig_701'
  });
  await app2.settle();
  assert.ok(!preEnv.win.__mockRedirect.includes('guestToken'), 'Prepaid redirect URL must NEVER include guestToken');
  assert.equal(preEnv.win.sessionStorage.getItem('marshans_guest_token_MRSH-PRE701'), 'secret_guest_tok_701');
});

test('5. Authenticated Retail Prepaid & Custom Forge Prepaid transmit exact whatsapp_consent', async () => {
  // Auth Retail Prepaid
  const retEnv = installCheckoutWindowMocks({
    authUser: { uid: 'u1', email: 'auth@test.in', displayName: 'Auth Buyer' },
    cartItems: [{ id: '1', productId: 5, marshansProductId: 5, name: 'Apollo Bust', price: 2000, quantity: 1, imageUrl: '/a.png' }],
    savedAddrs: [{ id: 1, label: 'Home', full_name: 'Auth Buyer', phone: '9876543210', address_line: '10 Park St', address_line2: '', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', is_default: 1 }]
  });
  const { default: CheckoutRetail } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [uiTestPlugin] });
  const appRet = mountComponent(CheckoutRetail);
  let tRet = await appRet.settle();
  findNode(tRet, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.onChange({ target: { checked: true } });
  tRet = await appRet.settle();
  await findNode(tRet, (n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  await appRet.settle();

  const retOrderCall = retEnv.calls.find((c) => c.url.endsWith('/api/orders'));
  assert.ok(retOrderCall, `Expected POST /api/orders; calls=${JSON.stringify(retEnv.calls.map((c) => c.url))}; err=${textOfNode(await appRet.settle()).slice(0, 220)}`);
  assert.deepEqual(JSON.parse(retOrderCall.body).whatsapp_consent, {
    order_updates: true,
    feedback: false,
    phone: '919876543210',
    wording_version: 'mrsh_wa_tx_v1_2026_12',
    feedback_wording_version: 'mrsh_wa_fb_v1_2026_12'
  });

  // Auth Custom Forge Prepaid
  const cfEnv = installCheckoutWindowMocks({
    authUser: { uid: 'u2', email: 'cf@test.in', displayName: 'CF Buyer' },
    cartItems: [{
      id: 'cf_1',
      productId: 20,
      name: 'Lady Justice 1 FT',
      sku: 'MRSH-CF-LJ-1FT',
      price: 3499,
      quantity: 1,
      imageUrl: '/lj.png',
      options: { is_custom_forge: true, custom_mode_enabled: true, custom_name: 'Advocate Rao', custom_designation: 'High Court', variant_numeric_id: 20, variant_key: '1ft' }
    }],
    savedAddrs: [{ id: 2, label: 'Office', full_name: 'CF Buyer', phone: '9876500001', address_line: '55 Court Rd', address_line2: '', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', is_default: 1 }]
  });
  const { default: CheckoutCF } = await loadModule('src/components/react/CheckoutForm.jsx', { plugins: [uiTestPlugin] });
  const appCf = mountComponent(CheckoutCF);
  let tCf = await appCf.settle();
  findNode(tCf, (n) => n.type === 'input' && n.props.id === 'whatsapp-order-consent').props.onChange({ target: { checked: true } });
  tCf = await appCf.settle();
  await findNode(tCf, (n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  await appCf.settle();

  const cfOrderCall = cfEnv.calls.find((c) => c.url.endsWith('/api/custom-forge/orders'));
  assert.ok(cfOrderCall);
  assert.deepEqual(JSON.parse(cfOrderCall.body).whatsapp_consent, {
    order_updates: true,
    feedback: false,
    phone: '919876500001',
    wording_version: 'mrsh_wa_tx_v1_2026_12',
    feedback_wording_version: 'mrsh_wa_fb_v1_2026_12'
  });

  globalThis.__mockAuthUser = null;
});

test('6. Magic Checkout strips Razorpay notes consent & verifies final phone against pre-session consent phone', async () => {
  installBrowser();
  const calls = installFetch((url) => {
    if (url.includes('/marshans/checkout/magic-order')) {
      return { status: 201, body: { success: true, data: { gateway_order_id: 'order_mgc_1', key_id: 'rzp_test_2' } } };
    }
    if (url.includes('/marshans/checkout/magic-verify')) {
      return {
        status: 200,
        body: {
          success: true,
          data: {
            payment_status: 'paid',
            order_id: 951,
            order_number: 'MRSH-MGC-951',
            customer_phone: '+919999988888'
          }
        }
      };
    }
    return { status: 404, body: { success: false } };
  });

  const { createMagicOrder, verifyMagicOrder } = await loadModule('src/lib/api/payments.ts');
  await createMagicOrder(
    { items: [{ product_id: 5, quantity: 1 }], notes: { whatsapp_consent: 'hacked', internal_ref: 'ok' } },
    { orderUpdates: true, phone: '9876543210' }
  );

  const magicCreateBody = JSON.parse(calls[0].body);
  assert.deepEqual(magicCreateBody.notes, { internal_ref: 'ok' }, 'Razorpay notes must NEVER carry whatsapp_consent');
  assert.equal(magicCreateBody.whatsapp_consent.order_updates, true);
  assert.equal(magicCreateBody.whatsapp_consent.feedback, false);
  assert.equal(magicCreateBody.whatsapp_consent.phone, '919876543210');

  const mismatched = await verifyMagicOrder(
    { razorpay_order_id: 'order_mgc_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig_1' },
    { preSessionConsentGranted: true, preSessionPhone: '9876543210' }
  );
  assert.equal(mismatched.consent_phone_matched, false);
  assert.equal(mismatched.whatsapp_consent_effective, false, 'Mismatch between pre-session & Magic Checkout final phone must NOT claim consent');

  const matched = await verifyMagicOrder(
    { razorpay_order_id: 'order_mgc_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig_1' },
    { preSessionConsentGranted: true, preSessionPhone: '9999988888' }
  );
  assert.equal(matched.consent_phone_matched, true);
  assert.equal(matched.whatsapp_consent_effective, true);
});

test('7. Guest confirmation strips legacy query guestToken via history.replaceState, uses header, and supports verified opt-out', async () => {
  const { win } = installBrowser({ user: null });
  let currentHref = 'https://themarshans.shop/order-confirmation?orderNumber=MRSH-COD701&total=2120&guestToken=secret_tok_99';
  const replacedUrls = [];
  win.location = {
    get href() { return currentHref; },
    set href(v) { currentHref = String(v); },
    get search() { return new URL(currentHref).search; },
    get pathname() { return new URL(currentHref).pathname; },
    get hash() { return new URL(currentHref).hash; }
  };
  win.history = {
    replaceState(_s, _t, nextUrl) {
      replacedUrls.push(nextUrl);
      currentHref = `https://themarshans.shop${nextUrl}`;
    }
  };
  globalThis.__mockAuthUser = null;

  const calls = installFetch((url) => {
    if (url.includes('/api/marshans/checkout/order/MRSH-COD701')) {
      return {
        status: 200,
        body: {
          success: true,
          data: {
            order_number: 'MRSH-COD701',
            payment_method: 'COD',
            payment_status: 'pending',
            total_price_rupees: 2120,
            subtotal_rupees: 2000,
            shipping_charge_rupees: 80,
            cod_fee_rupees: 40,
            items: []
          }
        }
      };
    }
    if (url.includes('/api/marshans/whatsapp/opt-out')) {
      return { status: 200, body: { success: true, data: { order_number: 'MRSH-COD701', opted_out: true, masked_phone: '9198****10' } } };
    }
    return { status: 404, body: { success: false } };
  });

  const { default: OrderSuccess } = await loadModule('src/components/react/OrderSuccess.jsx', { plugins: [uiTestPlugin] });
  const app = mountComponent(OrderSuccess);
  let tree = await app.settle();

  assert.equal(replacedUrls.length, 1, 'Legacy query guestToken must be scrubbed from browser URL');
  assert.ok(!replacedUrls[0].includes('guestToken'), 'Replaced URL must omit guestToken');
  assert.equal(win.sessionStorage.getItem('marshans_guest_token_MRSH-COD701'), 'secret_tok_99');

  const confCall = calls.find((c) => c.url.includes('/api/marshans/checkout/order/MRSH-COD701'));
  assert.ok(!confCall.url.includes('guestToken'), 'Confirmation API call must NOT put guestToken in query string');
  assert.equal(confCall.headers['x-guest-order-token'], 'secret_tok_99');

  const optOutBtn = findNode(tree, (n) => n.type === 'button' && /Opt Out of WhatsApp Updates/i.test(textOfNode(n)));
  assert.ok(optOutBtn, 'Verified guest confirmation must render WhatsApp opt-out button');
  await optOutBtn.props.onClick();
  tree = await app.settle();

  const optCall = calls.find((c) => c.url.endsWith('/api/marshans/whatsapp/opt-out'));
  assert.ok(optCall);
  assert.equal(optCall.headers['x-guest-order-token'], 'secret_tok_99');
  assert.match(textOfNode(tree), /9198\*\*\*\*10/);
});

test('8. OrdersList guest tracking enforces verified token for opt-out and guides unverified order+phone lookups safely', async () => {
  // Case A: Verified guest session via sessionStorage (?track=MRSH-COD701 from OrderSuccess)
  const { win } = installBrowser({ user: null });
  win.sessionStorage.setItem('marshans_guest_token_MRSH-COD701', 'tok_verified_1');
  let hrefA = 'https://themarshans.shop/account/orders?track=MRSH-COD701';
  win.location = {
    get href() { return hrefA; },
    get search() { return new URL(hrefA).search; },
    get pathname() { return new URL(hrefA).pathname; },
    get hash() { return ''; }
  };
  globalThis.__mockAuthUser = null;

  const callsA = installFetch((url) => {
    if (url.endsWith('/api/marshans/orders/track')) {
      return { status: 200, body: { success: true, data: { order_number: 'MRSH-COD701', payment_method: 'COD', payment_status: 'pending', total_price_rupees: 2120, timeline: [], activities: [] } } };
    }
    if (url.endsWith('/api/marshans/whatsapp/opt-out')) {
      return { status: 200, body: { success: true, data: { order_number: 'MRSH-COD701', opted_out: true, masked_phone: '9198****10' } } };
    }
    return { status: 404, body: { success: false } };
  });

  const { default: OrdersList1 } = await loadModule('src/components/react/OrdersList.jsx', { plugins: [uiTestPlugin] });
  const appA = mountComponent(OrdersList1);
  let treeA = await appA.settle();
  const verifiedBtn = findNode(treeA, (n) => n.type === 'button' && /Opt Out of WhatsApp Updates/i.test(textOfNode(n)));
  assert.ok(verifiedBtn, 'Guest with sessionStorage token must see verified WhatsApp opt-out button');
  await verifiedBtn.props.onClick();
  treeA = await appA.settle();
  assert.equal(callsA.find((c) => c.url.endsWith('/api/marshans/whatsapp/opt-out')).headers['x-guest-order-token'], 'tok_verified_1');

  // Case B: Unverified lookup via order_number + phone (no guestToken) MUST NOT expose opt-out trigger
  const b2 = installBrowser({ user: null });
  b2.win.location = { href: 'https://themarshans.shop/account/orders', search: '', pathname: '/account/orders', hash: '' };
  installFetch((url) => {
    if (url.endsWith('/api/marshans/orders/track')) {
      return { status: 200, body: { success: true, data: { order_number: 'MRSH-UNVERIFIED', payment_method: 'COD', payment_status: 'pending', total_price_rupees: 1500, timeline: [], activities: [] } } };
    }
    return { status: 404, body: { success: false } };
  });
  const { default: OrdersList2 } = await loadModule('src/components/react/OrdersList.jsx', { plugins: [uiTestPlugin] });
  const appB = mountComponent(OrdersList2);
  let treeB = await appB.settle();
  findNode(treeB, (n) => n.type === 'input' && n.props['aria-label'] === 'Order Number').props.onChange({ target: { value: 'MRSH-UNVERIFIED' } });
  findNode(treeB, (n) => n.type === 'input' && n.props['aria-label'] === 'Checkout Email or Mobile Number').props.onChange({ target: { value: '9876543210' } });
  treeB = await appB.settle();
  await findNode(treeB, (n) => n.type === 'form' && n.props.className === 'guest-track-form').props.onSubmit({ preventDefault() {} });
  treeB = await appB.settle();
  assert.equal(findNode(treeB, (n) => n.type === 'button' && /Opt Out of WhatsApp Updates/i.test(textOfNode(n))), null);
  assert.match(textOfNode(treeB), /requires your verified checkout session or signing in with Google/i);
});

test('9. Authenticated ProfileManager reads and toggles WhatsApp preferences cleanly', async () => {
  installBrowser({ user: null });
  globalThis.__mockAuthUser = { uid: 'u1', email: 'auth@test.in', displayName: 'Auth Collector' };
  let optedOutState = false;
  const calls = installFetch((url, opts) => {
    if (url.endsWith('/api/customer/addresses') || url.endsWith('/api/addresses')) {
      return { status: 200, body: { success: true, data: [] } };
    }
    if (url.endsWith('/api/marshans/whatsapp/preferences') && (!opts.method || opts.method === 'GET')) {
      return { status: 200, body: { success: true, data: { phone_available: true, masked_phone: '9198****10', opted_out: optedOutState } } };
    }
    if (url.endsWith('/api/marshans/whatsapp/preferences') && opts.method === 'PUT') {
      const b = JSON.parse(opts.body);
      optedOutState = b.opted_out;
      return { status: 200, body: { success: true, data: { opted_out: optedOutState, outcome: 'updated', masked_phone: '9198****10' } } };
    }
    return { status: 404, body: { success: false } };
  });

  const { default: ProfileManager } = await loadModule('src/components/react/ProfileManager.jsx', { plugins: [uiTestPlugin] });
  const app = mountComponent(ProfileManager);
  let tree = await app.settle();

  assert.match(textOfNode(tree), /WhatsApp Order Notifications/);
  assert.match(textOfNode(tree), /9198\*\*\*\*10/);

  const toggleBtn = findNode(tree, (n) => n.type === 'button' && /Opt Out of WhatsApp Updates/i.test(textOfNode(n)));
  assert.ok(toggleBtn);
  await toggleBtn.props.onClick();
  tree = await app.settle();

  const putCall = calls.find((c) => c.url.endsWith('/api/marshans/whatsapp/preferences') && c.method === 'PUT');
  assert.ok(putCall);
  assert.equal(putCall.headers['x-store-id'], '2');
  assert.deepEqual(JSON.parse(putCall.body), { opted_out: true });
  assert.match(textOfNode(tree), /Opted Out/);

  globalThis.__mockAuthUser = null;
});

test('10. Privacy Policy covers optional explicit consent without promising inactive automation', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/privacy-policy.astro'), 'utf8');
  assert.match(src, /mrsh_wa_tx_v1_2026_12/);
  assert.match(src, /Where automated WhatsApp order notifications are active/i);
  assert.match(src, /explicitly opt in/i);
  assert.match(src, /feedback requests require separate approval and remain inactive/i);
  assert.match(src, /reply <strong>STOP<\/strong>/i);
  assert.match(src, /\/account\/profile/);
  assert.match(src, /\/account\/orders/);
});

test('11. Layout strips guestToken/token synchronously BEFORE GA4 gtag runs or third-party scripts load', () => {
  const layout = fs.readFileSync(path.join(ROOT, 'src/layouts/Layout.astro'), 'utf8');
  const sanitizeIdx = layout.indexOf('window.history.replaceState');
  const gtagScriptIdx = layout.indexOf('googletagmanager.com/gtag/js');
  const gtagConfigIdx = layout.indexOf("gtag('config'");
  assert.ok(sanitizeIdx > 0, 'Layout.astro must include inline synchronous URL token sanitizer');
  assert.ok(gtagScriptIdx > sanitizeIdx, 'URL token sanitizer MUST execute before gtag.js script');
  assert.ok(gtagConfigIdx > sanitizeIdx, 'URL token sanitizer MUST execute before gtag config');
  assert.match(layout, /params\.delete\('guestToken'\)/);
  assert.match(layout, /params\.delete\('guest_order_token'\)/);
  assert.match(layout, /params\.delete\('token'\)/);
  assert.match(layout, /marshans_guest_token_/);
});

test('12. Expired guest tokens recover cleanly in OrderSuccess & OrdersList, and Phase 1 404 degrades gracefully in ProfileManager', async () => {
  // Expired guestToken in OrderSuccess clears stale sessionStorage and guides guest to phone/email tracking
  const b1 = installBrowser({ user: null });
  let href1 = 'https://themarshans.shop/order-confirmation?orderNumber=MRSH-EXPIRED1';
  b1.win.location = {
    get href() { return href1; },
    get search() { return new URL(href1).search; },
    get pathname() { return new URL(href1).pathname; },
    get hash() { return ''; }
  };
  b1.win.sessionStorage.setItem('marshans_guest_token_MRSH-EXPIRED1', 'expired_tok');
  globalThis.__mockAuthUser = null;
  installFetch(() => ({ status: 403, body: { success: false, error: 'Guest verification token expired.' } }));

  const { default: OrderSuccessExp } = await loadModule('src/components/react/OrderSuccess.jsx', { plugins: [uiTestPlugin] });
  const app1 = mountComponent(OrderSuccessExp);
  const tree1 = await app1.settle();
  assert.equal(b1.win.sessionStorage.getItem('marshans_guest_token_MRSH-EXPIRED1'), null, 'Expired token must be removed');
  assert.match(textOfNode(tree1), /guest confirmation link or session expired/i);
  assert.ok(findNode(tree1, (n) => n.type === 'a' && n.props.href === '/account/orders?track=MRSH-EXPIRED1'));

  // Expired guestToken in OrdersList auto-clears stale token so user can submit phone/email
  const b2 = installBrowser({ user: null });
  let href2 = 'https://themarshans.shop/account/orders?track=MRSH-EXPIRED2';
  b2.win.location = {
    get href() { return href2; },
    get search() { return new URL(href2).search; },
    get pathname() { return new URL(href2).pathname; },
    get hash() { return ''; }
  };
  b2.win.sessionStorage.setItem('marshans_guest_token_MRSH-EXPIRED2', 'expired_tok_2');
  installFetch(() => ({ status: 401, body: { success: false, error: 'Expired token' } }));

  const { default: OrdersListExp } = await loadModule('src/components/react/OrdersList.jsx', { plugins: [uiTestPlugin] });
  const app2 = mountComponent(OrdersListExp);
  const tree2 = await app2.settle();
  assert.equal(b2.win.sessionStorage.getItem('marshans_guest_token_MRSH-EXPIRED2'), null);
  assert.equal(findNode(tree2, (n) => n.type === 'input' && n.props['aria-label'] === 'Checkout Email or Mobile Number').props.required, true);

  // Phase 1 backend returning 404 on /preferences shows clean unavailable notice in ProfileManager
  installBrowser({ user: null });
  globalThis.__mockAuthUser = { uid: 'u1', email: 'auth@test.in', displayName: 'Auth Collector' };
  installFetch((url) => {
    if (url.includes('/addresses')) return { status: 200, body: { success: true, data: [] } };
    if (url.includes('/marshans/whatsapp/preferences')) return { status: 404, body: { success: false, error: 'Not found' } };
    return { status: 404, body: { success: false } };
  });
  const { default: ProfilePhase1 } = await loadModule('src/components/react/ProfileManager.jsx', { plugins: [uiTestPlugin] });
  const app3 = mountComponent(ProfilePhase1);
  const tree3 = await app3.settle();
  assert.match(textOfNode(tree3), /currently unavailable/i);
  assert.equal(findNode(tree3, (n) => n.type === 'button' && /Opt Out of WhatsApp Updates/i.test(textOfNode(n))), null);
  globalThis.__mockAuthUser = null;
});

test('13. Magic Checkout declined consent works smoothly and /magic-verify omits false mismatch when server withholds phone', async () => {
  installBrowser();
  const calls = installFetch((url) => {
    if (url.includes('/marshans/checkout/magic-order')) {
      return { status: 201, body: { success: true, data: { gateway_order_id: 'order_mgc_declined', key_id: 'rzp_test_2' } } };
    }
    if (url.includes('/marshans/checkout/magic-verify')) {
      // Exact production finalizeMagicCheckoutOrder response shape (omits customer_phone)
      return {
        status: 200,
        body: {
          success: true,
          data: { id: 952, order_id: 952, order_number: 'MRSH-MGC-952', payment_status: 'paid', payment_method: 'ONLINE' }
        }
      };
    }
    return { status: 404, body: { success: false } };
  });

  const { createMagicOrder, verifyMagicOrder } = await loadModule('src/lib/api/payments.ts');
  const created = await createMagicOrder({ items: [{ product_id: 5, quantity: 1 }] }, { orderUpdates: false, phone: '9876543210' });
  assert.equal(created.success, true);
  assert.equal(JSON.parse(calls[0].body).whatsapp_consent.order_updates, false);
  assert.equal(JSON.parse(calls[0].body).whatsapp_consent.feedback, false);

  const verified = await verifyMagicOrder(
    { razorpay_order_id: 'order_mgc_declined', razorpay_payment_id: 'pay_2', razorpay_signature: 'sig_2' },
    { preSessionConsentGranted: false, preSessionPhone: '9876543210' }
  );
  assert.equal(verified.success, true);
  assert.equal(verified.consent_phone_matched, undefined);
});
