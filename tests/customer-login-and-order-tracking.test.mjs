import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadModule } from './helpers/load.mjs';

test('1. Customer Authentication: Email/password completely removed from customer UI', () => {
  const loginFormSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/LoginForm.jsx'), 'utf8');
  const registerFormSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/RegisterForm.jsx'), 'utf8');

  // Must NOT contain email or password input fields
  assert.ok(!loginFormSrc.includes('type="email"'), 'LoginForm must not have email input field');
  assert.ok(!loginFormSrc.includes('type="password"'), 'LoginForm must not have password input field');
  assert.ok(!registerFormSrc.includes('type="email"'), 'RegisterForm must not have email input field');
  assert.ok(!registerFormSrc.includes('type="password"'), 'RegisterForm must not have password input field');

  // Must NOT have "Forgot password?"
  assert.ok(!loginFormSrc.includes('Forgot password?'), 'LoginForm must not have forgot password option');

  // Must NOT have legacy email auth calls in customer form
  assert.ok(!loginFormSrc.includes('loginWithEmail'), 'LoginForm must not call loginWithEmail');
  assert.ok(!registerFormSrc.includes('registerWithEmail'), 'RegisterForm must not call registerWithEmail');

  // Must NOT have link to legacy email registration
  assert.ok(!loginFormSrc.includes('/register'), 'LoginForm must not link to legacy register page');
});

test('2. Customer Authentication: Google Sign-In is the ONLY login method (No Phone OTP / SMS)', () => {
  const loginFormSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/LoginForm.jsx'), 'utf8');
  const registerFormSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/RegisterForm.jsx'), 'utf8');

  // Must NOT contain phone input or SMS OTP
  assert.ok(!loginFormSrc.includes('type="tel"'), 'LoginForm must not have telephone input');
  assert.ok(!loginFormSrc.includes('recaptcha-container'), 'LoginForm must not have recaptcha container');
  assert.ok(!loginFormSrc.includes('sendPhoneOtp'), 'LoginForm must not call sendPhoneOtp');
  assert.ok(!loginFormSrc.includes('verifyPhoneOtp'), 'LoginForm must not call verifyPhoneOtp');
  assert.ok(!registerFormSrc.includes('type="tel"'), 'RegisterForm must not have telephone input');

  // Google Sign-In must be prominent and active
  assert.ok(loginFormSrc.includes('loginWithGoogle'), 'LoginForm must call loginWithGoogle');
  assert.ok(loginFormSrc.includes('Continue with Google'), 'LoginForm must feature Continue with Google button');
  assert.ok(registerFormSrc.includes('LoginForm'), 'RegisterForm must delegate to unified Google LoginForm');
});

test('3. Firebase Client: Google Auth and session methods exported', async () => {
  const clientMod = await loadModule('src/lib/firebase/client.ts');
  assert.equal(typeof clientMod.loginWithGoogle, 'function');
  assert.equal(typeof clientMod.logoutCustomer, 'function');
  assert.equal(typeof clientMod.getCurrentIdToken, 'function');
  assert.equal(typeof clientMod.subscribeToAuth, 'function');
});

test('4. Customer Service Layer: Profile synchronization and Store 2 scoping', async () => {
  const customerMod = await loadModule('src/lib/api/customer.ts');
  assert.equal(typeof customerMod.getCustomerProfile, 'function');
  assert.equal(typeof customerMod.updateCustomerProfile, 'function');
  assert.equal(typeof customerMod.syncCustomerSession, 'function');
});

test('5. Order Confirmation (/order-confirmation): Complete order details and explicit action buttons', () => {
  const orderSuccessSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/OrderSuccess.jsx'), 'utf8');

  // Must render key order details
  assert.ok(orderSuccessSrc.includes('orderState.orderNumber'), 'Must render order number');
  assert.ok(orderSuccessSrc.includes('orderState.customer'), 'Must render customer info');
  assert.ok(orderSuccessSrc.includes('orderState.shippingAddress'), 'Must render shipping coordinates');
  assert.ok(orderSuccessSrc.includes('orderState.paymentMethod'), 'Must render payment method');
  assert.ok(orderSuccessSrc.includes('orderState.paymentStatus'), 'Must render payment status');
  assert.ok(orderSuccessSrc.includes('orderState.items'), 'Must render order items list');
  assert.ok(orderSuccessSrc.includes('orderState.subtotal'), 'Must render subtotal');
  assert.ok(orderSuccessSrc.includes('orderState.shippingAmount'), 'Must render shipping charge');
  assert.ok(orderSuccessSrc.includes('orderState.total'), 'Must render total amount');
  assert.ok(orderSuccessSrc.includes('formattedDate') || orderSuccessSrc.includes('createdAt'), 'Must render order date/time');

  // Must feature explicit Track Order and View Order Details buttons
  assert.ok(orderSuccessSrc.includes('Track Order →'), 'Must feature Track Order button');
  assert.ok(orderSuccessSrc.includes('View Order Details'), 'Must feature View Order Details button');
  assert.ok(orderSuccessSrc.includes('/account/orders?track='), 'Buttons must link to account orders tracking view');
});

test('6. Customer Order History (/account/orders): Status filter tabs implemented', () => {
  const ordersListSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/OrdersList.jsx'), 'utf8');

  // Filter tabs: All, Processing, Shipped, Delivered, Cancelled
  assert.ok(ordersListSrc.includes("'all'"), 'OrdersList must include All filter');
  assert.ok(ordersListSrc.includes("'processing'"), 'OrdersList must include Processing filter');
  assert.ok(ordersListSrc.includes("'shipped'"), 'OrdersList must include Shipped filter');
  assert.ok(ordersListSrc.includes("'delivered'"), 'OrdersList must include Delivered filter');
  assert.ok(ordersListSrc.includes("'cancelled'"), 'OrdersList must include Cancelled filter');

  // Count badges
  assert.ok(ordersListSrc.includes('tab-count-badge'), 'OrdersList must display real-time count badges on tabs');
  assert.ok(ordersListSrc.includes('getOrderFilterCategory'), 'OrdersList must categorize orders into filter tabs');
});

test('7. Order Tracking: Customer-facing timeline stages and Courier Tracking', () => {
  const ordersListSrc = fs.readFileSync(path.join(ROOT, 'src/components/react/OrdersList.jsx'), 'utf8');

  // Retail stages
  assert.ok(ordersListSrc.includes('Order Placed'), 'Tracking must include Order Placed');
  assert.ok(ordersListSrc.includes('Payment Confirmed'), 'Tracking must include Payment Confirmed');
  assert.ok(ordersListSrc.includes('Processing'), 'Tracking must include Processing');
  assert.ok(ordersListSrc.includes('Ready to Ship'), 'Tracking must include Ready to Ship');

  // Custom Forge stages
  assert.ok(ordersListSrc.includes('3D Printing'), 'Custom Forge tracking must include 3D Printing');
  assert.ok(ordersListSrc.includes('Post Processing'), 'Custom Forge tracking must include Post Processing');
  assert.ok(ordersListSrc.includes('Nameplate Fabrication'), 'Custom Forge tracking must include Nameplate Fabrication');
  assert.ok(ordersListSrc.includes('Quality Inspection'), 'Custom Forge tracking must include Quality Inspection');

  // Courier logistics & carrier direct link
  assert.ok(ordersListSrc.includes('courierName') || ordersListSrc.includes('courier'), 'Must display courier name');
  assert.ok(ordersListSrc.includes('realAwb') || ordersListSrc.includes('tracking_no'), 'Must display AWB tracking number');
  assert.ok(ordersListSrc.includes('getCarrierTrackingUrl'), 'Must construct carrier tracking URL');
  assert.ok(ordersListSrc.includes('copy-awb-btn') || ordersListSrc.includes('handleCopyAwb'), 'Must have copy AWB button');
});
