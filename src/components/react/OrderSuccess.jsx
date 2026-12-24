import React, { useState, useEffect } from 'react';
import { isCustomForgeOnly } from '../../config/launchMode';
import { getCustomForgeOrderApi } from '../../lib/api/customForge';
import { getOrderById } from '../../lib/api/orders';
import { getMarshansCheckoutOrderConfirmation } from '../../lib/api/payments';
import { onAuthStateChange } from '../../lib/firebase/client';
import { resolveOrderItemImageUrl } from '../../lib/api/orderMapper';
import { resolveImageUrl, DEFAULT_PRODUCT_PLACEHOLDER } from '../../lib/utils/media';
import {
  getStoredGuestOrderToken,
  optOutGuestWhatsApp,
  storeGuestOrderToken,
  stripGuestTokenFromCurrentUrl
} from '../../lib/api/whatsappConsent';

export default function OrderSuccess() {
  const [loading, setLoading] = useState(true);
  const [copiedOrder, setCopiedOrder] = useState(false);
  const [verifiedGuestToken, setVerifiedGuestToken] = useState('');
  const [hasAuthSession, setHasAuthSession] = useState(false);
  const [waOptOutBusy, setWaOptOutBusy] = useState(false);
  const [waOptOutDone, setWaOptOutDone] = useState(false);
  const [waOptOutMsg, setWaOptOutMsg] = useState('');
  const [orderState, setOrderState] = useState({
    status: 'loading', // 'loading' | 'confirmed' | 'pending' | 'failed' | 'unauthorized' | 'not_found' | 'missing'
    orderNumber: '',
    paymentId: '',
    total: '',
    subtotal: 0,
    shippingAmount: 0,
    codFeeAmount: 0,
    discountAmount: 0,
    couponCode: '',
    paymentMethod: '',
    paymentStatus: '',
    customer: { name: '', email: '', phone: '' },
    shippingAddress: null,
    createdAt: '',
    items: [],
    message: ''
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const orderRef = (params.get('orderNumber') || params.get('orderId') || '').trim();
    const queryPaymentId = (params.get('paymentId') || '').trim();
    const queryTotal = (params.get('total') || '').trim();
    let guestToken = (params.get('guestToken') || params.get('token') || '').trim();
    if (guestToken && orderRef) {
      storeGuestOrderToken(orderRef, guestToken);
    }
    if (guestToken) {
      stripGuestTokenFromCurrentUrl();
    }
    if (!guestToken && orderRef) {
      guestToken = getStoredGuestOrderToken(orderRef);
    }
    if (guestToken) {
      setVerifiedGuestToken(guestToken);
    }

    if (!orderRef) {
      setLoading(false);
      setOrderState({
        status: 'missing',
        orderNumber: '',
        paymentId: '',
        total: '',
        subtotal: 0,
        shippingAmount: 0,
        discountAmount: 0,
        couponCode: '',
        paymentMethod: '',
        paymentStatus: '',
        customer: { name: '', email: '', phone: '' },
        shippingAddress: null,
        createdAt: '',
        items: [],
        message: 'No order reference was provided. Please check your account to track your orders.'
      });
      return;
    }

    // Subscribe to auth state before making authenticated order verification call
    const unsub = onAuthStateChange(async (user) => {
      setHasAuthSession(Boolean(user));
      if (!user) {
        let guestFailed = false;
        if (guestToken) {
          try {
            const guestRes = await getMarshansCheckoutOrderConfirmation(orderRef, guestToken);
            if (guestRes && guestRes.success && guestRes.data) {
              const gOrder = guestRes.data;
              const payStatus = String(gOrder.payment_status || '').toLowerCase();
              const isCod = String(gOrder.payment_method || '').toUpperCase() === 'COD';
              if (payStatus === 'paid' || (isCod && payStatus !== 'failed')) {
                setOrderState({
                  status: 'confirmed',
                  orderNumber: gOrder.order_number || orderRef,
                  paymentId: queryPaymentId || (isCod ? 'CASH_ON_DELIVERY' : 'VERIFIED_GATEWAY'),
                  total: String(gOrder.total_price_rupees || queryTotal || 0),
                  subtotal: gOrder.subtotal_rupees || 0,
                  shippingAmount: gOrder.shipping_charge_rupees || 0,
                  codFeeAmount: gOrder.cod_fee_rupees || 0,
                  discountAmount: gOrder.discount_rupees || 0,
                  couponCode: gOrder.coupon_code || '',
                  paymentMethod: isCod ? 'Cash on Delivery (COD)' : (gOrder.payment_method || 'Online Payment (Razorpay)'),
                  paymentStatus: isCod && payStatus !== 'paid' ? 'PAY ON DELIVERY' : 'PAID',
                  customer: {
                    name: gOrder.customer_name || gOrder.shipping_address?.name || 'Customer',
                    email: gOrder.customer_email || '',
                    phone: gOrder.customer_phone || gOrder.shipping_address?.phone || ''
                  },
                  shippingAddress: gOrder.shipping_address || null,
                  createdAt: gOrder.created_at || new Date().toISOString(),
                  items: (gOrder.items || []).map((it) => ({ ...it, image_url: resolveImageUrl(resolveOrderItemImageUrl(it)) })),
                  message: ''
                });
                setLoading(false);
                return;
              }
            }
            guestFailed = true;
          } catch {
            guestFailed = true;
          }
          if (guestFailed) {
            setVerifiedGuestToken('');
            try {
              window.sessionStorage?.removeItem(`marshans_guest_token_${orderRef.toUpperCase()}`);
              window.sessionStorage?.removeItem(`marshans_guest_token_${orderRef}`);
            } catch {}
          }
        }

        setLoading(false);
        setOrderState({
          status: 'unauthorized',
          orderNumber: orderRef,
          paymentId: '',
          total: '',
          subtotal: 0,
          shippingAmount: 0,
          discountAmount: 0,
          couponCode: '',
          paymentMethod: '',
          paymentStatus: '',
          customer: { name: '', email: '', phone: '' },
          shippingAddress: null,
          createdAt: '',
          items: [],
          message: guestFailed
            ? 'Your guest confirmation link or session expired. Sign in with Google or verify using your Order Number and checkout email/phone on the tracking page.'
            : 'Please sign in or verify your order on the tracking page to view full details.'
        });
        return;
      }

      try {
        setLoading(true);
        const isCustomForge = orderRef.startsWith('CF-') || isCustomForgeOnly();

        if (isCustomForge) {
          const res = await getCustomForgeOrderApi(orderRef);
          if (res && res.success && res.data) {
            const order = res.data;
            const payStatus = String(order.payment_status || '').toLowerCase();
            const subtotal = order.subtotal_rupees || (Number(order.subtotal) / 100) || 0;
            const shipping = order.shipping_charge_rupees || (Number(order.shipping_charge) / 100) || 0;
            const codFeeVal = order.cod_fee_rupees || (Number(order.cod_fee) / 100) || 0;
            const total = String(order.total_price_rupees || (Number(order.total_price) / 100) || queryTotal || 0);
            const address = typeof order.shipping_address === 'string'
              ? JSON.parse(order.shipping_address)
              : (order.shipping_address || null);

            const formattedItems = (order.items || []).map((it) => ({
              id: it.id,
              name: it.product_name_snapshot || it.name || 'Lady Justice Statue',
              edition: it.size_label_snapshot || it.size_label || 'Standard Edition',
              material: it.finish_snapshot || it.finishing || 'Resin / PLA',
              quantity: it.quantity || 1,
              price: it.unit_price_rupees || (Number(it.unit_price) / 100) || 0,
              total_price: it.total_price_rupees || (Number(it.total_price) / 100) || 0,
              image_url: resolveImageUrl(resolveOrderItemImageUrl(it)),
              customization: it.customization || null,
              nameplate_material_label: it.nameplate_material_label || (
                it.customization?.material
                  ? (/mdf/i.test(it.customization.material) || /wood/i.test(it.customization.material)
                      ? 'MFD Engraving (Wooden Board)'
                      : /plastic/i.test(it.customization.material) || /polymer/i.test(it.customization.material)
                        ? 'Precision Polymer (Plastic)'
                        : 'Vinyl Sticker')
                  : ''
              )
            }));

            const isCfCod = String(order.payment_method || '').toUpperCase() === 'COD';
            if (payStatus === 'paid' || (isCfCod && payStatus !== 'failed')) {
              setOrderState({
                status: 'confirmed',
                orderNumber: order.order_number || orderRef,
                paymentId: queryPaymentId || order.gateway_order_id || (isCfCod ? 'CASH_ON_DELIVERY' : 'VERIFIED_GATEWAY'),
                total,
                subtotal,
                shippingAmount: shipping,
                codFeeAmount: isCfCod ? codFeeVal : 0,
                discountAmount: order.discount_total_rupees || (Number(order.discount_total) / 100) || 0,
                couponCode: order.coupon_code || '',
                paymentMethod: isCfCod ? 'Cash on Delivery (COD)' : (order.payment_method || 'Online Payment (Razorpay)'),
                paymentStatus: isCfCod && payStatus !== 'paid' ? 'PAY ON DELIVERY' : 'PAID',
                customer: {
                  name: order.customer_name || address?.name || user.displayName || 'Marshan Collector',
                  email: order.customer_email || address?.email || user.email || '',
                  phone: order.customer_phone || address?.phone || user.phoneNumber || ''
                },
                shippingAddress: address,
                createdAt: order.created_at || new Date().toISOString(),
                items: formattedItems,
                message: ''
              });
            } else if (payStatus === 'failed') {
              setOrderState({
                status: 'failed',
                orderNumber: order.order_number || orderRef,
                paymentId: '',
                total,
                subtotal,
                shippingAmount: shipping,
                codFeeAmount: isCfCod ? codFeeVal : 0,
                discountAmount: order.discount_total_rupees || (Number(order.discount_total) / 100) || 0,
                couponCode: '',
                paymentMethod: order.payment_method || '',
                paymentStatus: 'FAILED',
                customer: { name: '', email: '', phone: '' },
                shippingAddress: null,
                createdAt: '',
                items: [],
                message: 'Payment for this order failed or was declined. This order has NOT been placed in the fabrication queue.'
              });
            } else {
              setOrderState({
                status: 'pending',
                orderNumber: order.order_number || orderRef,
                paymentId: '',
                total,
                subtotal,
                shippingAmount: shipping,
                codFeeAmount: isCfCod ? codFeeVal : 0,
                discountAmount: order.discount_total_rupees || (Number(order.discount_total) / 100) || 0,
                couponCode: '',
                paymentMethod: order.payment_method || '',
                paymentStatus: 'AWAITING PAYMENT',
                customer: { name: '', email: '', phone: '' },
                shippingAddress: null,
                createdAt: '',
                items: [],
                message: 'Payment confirmation is currently pending with the gateway. Unpaid orders cannot enter fabrication.'
              });
            }
          } else {
            setOrderState({
              status: 'not_found',
              orderNumber: orderRef,
              paymentId: '',
              total: '',
              subtotal: 0,
              shippingAmount: 0,
              discountAmount: 0,
              couponCode: '',
              paymentMethod: '',
              paymentStatus: '',
              customer: { name: '', email: '', phone: '' },
              shippingAddress: null,
              createdAt: '',
              items: [],
              message: res?.error || 'Order not found or access denied. You may not have permission to view this order.'
            });
          }
        } else {
          // Standard Retail Order Verification
          const retailOrder = await getOrderById(orderRef);
          if (retailOrder) {
            const payStatus = String(retailOrder.payment_status || retailOrder.paymentStatus || '').toLowerCase();

            const formattedItems = (retailOrder.items || []).map((it) => ({
              id: it.id,
              name: it.name || it.product_name || 'Lady Justice Statue',
              edition: it.finishing || 'Standard Edition',
              material: it.material || 'Resin / PLA',
              nameplate_material: it.nameplate_material || it.customization?.material || '',
              nameplate_material_label: it.nameplate_material_label || '',
              quantity: it.quantity || 1,
              price: it.price || 0,
              total_price: it.total_price || ((it.price || 0) * (it.quantity || 1)),
              image_url: resolveImageUrl(resolveOrderItemImageUrl(it)),
              customization: it.customization || null,
              base_price: it.base_price,
              nameplate_charge: it.nameplate_charge,
              material_charge: it.material_charge
            }));

            const isRetailCod = String(retailOrder.payment_method || retailOrder.paymentMethod || '').toUpperCase() === 'COD';
            if (payStatus === 'paid' || (isRetailCod && payStatus !== 'failed')) {
              setOrderState({
                status: 'confirmed',
                orderNumber: retailOrder.order_number || retailOrder.orderNumber || orderRef,
                paymentId: queryPaymentId || retailOrder.paymentId || (isRetailCod ? 'CASH_ON_DELIVERY' : 'VERIFIED_GATEWAY'),
                total: String(retailOrder.total_amount || retailOrder.total || queryTotal),
                subtotal: retailOrder.subtotal || 0,
                shippingAmount: retailOrder.shipping_amount ?? retailOrder.shippingAmount ?? 0,
                codFeeAmount: isRetailCod ? (retailOrder.cod_fee_amount ?? 0) : 0,
                discountAmount: retailOrder.discount_amount ?? retailOrder.discountAmount ?? 0,
                couponCode: retailOrder.coupon_code || '',
                paymentMethod: isRetailCod ? 'Cash on Delivery (COD)' : (retailOrder.payment_method || retailOrder.paymentMethod || 'Online Payment (Razorpay)'),
                paymentStatus: isRetailCod && payStatus !== 'paid' ? 'PAY ON DELIVERY' : 'PAID',
                customer: {
                  name: retailOrder.shipping_address?.name || retailOrder.customer_name || user.displayName || 'Marshan Collector',
                  email: retailOrder.customer_email || user.email || '',
                  phone: retailOrder.customer_phone || retailOrder.shipping_address?.phone || user.phoneNumber || ''
                },
                shippingAddress: retailOrder.shipping_address || null,
                createdAt: retailOrder.created_at || new Date().toISOString(),
                items: formattedItems,
                message: ''
              });
            } else if (payStatus === 'failed') {
              setOrderState({
                status: 'failed',
                orderNumber: retailOrder.order_number || retailOrder.orderNumber || orderRef,
                paymentId: '',
                total: String(retailOrder.total_amount || retailOrder.total || queryTotal),
                subtotal: retailOrder.subtotal || 0,
                shippingAmount: 0,
                discountAmount: 0,
                couponCode: '',
                paymentMethod: retailOrder.payment_method || '',
                paymentStatus: 'FAILED',
                customer: { name: '', email: '', phone: '' },
                shippingAddress: null,
                createdAt: '',
                items: [],
                message: 'Payment for this order was not completed. Unpaid orders cannot be confirmed.'
              });
            } else {
              setOrderState({
                status: 'pending',
                orderNumber: retailOrder.order_number || retailOrder.orderNumber || orderRef,
                paymentId: '',
                total: String(retailOrder.total_amount || retailOrder.total || queryTotal),
                subtotal: retailOrder.subtotal || 0,
                shippingAmount: 0,
                discountAmount: 0,
                couponCode: '',
                paymentMethod: retailOrder.payment_method || '',
                paymentStatus: 'AWAITING PAYMENT',
                customer: { name: '', email: '', phone: '' },
                shippingAddress: null,
                createdAt: '',
                items: [],
                message: 'Payment is awaiting gateway confirmation. Unpaid orders cannot enter processing.'
              });
            }
          } else {
            setOrderState({
              status: 'not_found',
              orderNumber: orderRef,
              paymentId: '',
              total: '',
              subtotal: 0,
              shippingAmount: 0,
              discountAmount: 0,
              couponCode: '',
              paymentMethod: '',
              paymentStatus: '',
              customer: { name: '', email: '', phone: '' },
              shippingAddress: null,
              createdAt: '',
              items: [],
              message: 'Retail order not found or access denied.'
            });
          }
        }
      } catch (err) {
        console.error('Order verification notice:', err);
        setOrderState({
          status: 'not_found',
          orderNumber: orderRef,
          paymentId: '',
          total: '',
          subtotal: 0,
          shippingAmount: 0,
          discountAmount: 0,
          couponCode: '',
          paymentMethod: '',
          paymentStatus: '',
          customer: { name: '', email: '', phone: '' },
          shippingAddress: null,
          createdAt: '',
          items: [],
          message: 'Unable to verify order with server. Please check your connection or visit your account orders.'
        });
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, []);

  const handleCopyOrderNumber = () => {
    if (!orderState.orderNumber) return;
    try {
      navigator.clipboard.writeText(orderState.orderNumber);
      setCopiedOrder(true);
      setTimeout(() => setCopiedOrder(false), 2500);
    } catch (_) {}
  };

  // 1. Loading Skeleton / Verification in Progress
  if (loading) {
    return (
      <div className="order-success-card">
        <div className="success-icon-badge loading-spinner-badge">
          <svg className="spin-icon" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="2" x2="12" y2="6" />
            <line x1="12" y1="18" x2="12" y2="22" />
            <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
            <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
            <line x1="2" y1="12" x2="6" y2="12" />
            <line x1="18" y1="12" x2="22" y2="12" />
            <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
            <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
          </svg>
        </div>
        <span className="success-tagline" style={{ color: '#2563eb' }}>VERIFYING ORDER STATUS</span>
        <h1 className="success-title">SECURE ORDER VERIFICATION</h1>
        <p className="success-sub">Checking authoritative payment authorization and fabrication queue with server...</p>
      </div>
    );
  }

  // 2. Security Error: Unauthorized
  if (orderState.status === 'unauthorized') {
    return (
      <div className="order-success-card">
        <div className="success-icon-badge" style={{ background: '#fef2f2' }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <span className="success-tagline" style={{ color: '#dc2626' }}>AUTHENTICATION REQUIRED</span>
        <h1 className="success-title">PLEASE SIGN IN</h1>
        <p className="success-sub">{orderState.message}</p>
        <div className="success-actions-row">
          <a href={`/login?redirect=/order-confirmation?orderNumber=${encodeURIComponent(orderState.orderNumber)}`} className="btn btn-primary">
            Sign In to Verify Order
          </a>
          <a href={`/account/orders?track=${encodeURIComponent(orderState.orderNumber)}`} className="btn btn-outline">
            Track via Phone / Email
          </a>
        </div>
      </div>
    );
  }

  // 3. Security Error: Payment Failed
  if (orderState.status === 'failed') {
    return (
      <div className="order-success-card">
        <div className="success-icon-badge" style={{ background: '#fef2f2' }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        </div>
        <span className="success-tagline" style={{ color: '#dc2626' }}>FABRICATION ON HOLD</span>
        <h1 className="success-title">PAYMENT FAILED</h1>
        <p className="success-sub">{orderState.message}</p>
        <div className="order-details-box" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="detail-item">
            <span className="detail-label">ORDER NUMBER</span>
            <strong className="detail-val order-code">{orderState.orderNumber}</strong>
          </div>
          <div className="detail-item">
            <span className="detail-label">PAYMENT STATUS</span>
            <strong className="detail-val" style={{ color: '#dc2626', fontWeight: 800 }}>FAILED / DECLINED</strong>
          </div>
        </div>
        <div className="success-actions-row">
          <a href="/checkout" className="btn btn-primary">
            Retry Payment
          </a>
          <a href={isCustomForgeOnly() ? '/product/lady-justice/' : '/shop'} className="btn btn-outline">
            {isCustomForgeOnly() ? 'Return to Lady Justice' : 'Return to Store'}
          </a>
        </div>
      </div>
    );
  }

  // 4. Security Notice: Payment Pending
  if (orderState.status === 'pending') {
    return (
      <div className="order-success-card">
        <div className="success-icon-badge" style={{ background: '#fffbeb' }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#d97706" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        </div>
        <span className="success-tagline" style={{ color: '#d97706' }}>VERIFICATION IN PROGRESS</span>
        <h1 className="success-title">PAYMENT PENDING</h1>
        <p className="success-sub">{orderState.message}</p>
        <div className="order-details-box" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="detail-item">
            <span className="detail-label">ORDER NUMBER</span>
            <strong className="detail-val order-code">{orderState.orderNumber}</strong>
          </div>
          <div className="detail-item">
            <span className="detail-label">GATEWAY STATUS</span>
            <strong className="detail-val" style={{ color: '#d97706', fontWeight: 800 }}>AWAITING CONFIRMATION</strong>
          </div>
        </div>
        <div className="success-actions-row">
          <a href={`/account/orders?track=${encodeURIComponent(orderState.orderNumber)}`} className="btn btn-primary">
            Track Order in Account
          </a>
          <a href={isCustomForgeOnly() ? '/product/lady-justice/' : '/shop'} className="btn btn-outline">
            {isCustomForgeOnly() ? 'View Lady Justice Statue' : 'Continue Exploring'}
          </a>
        </div>
      </div>
    );
  }

  // 5. Security Error: Missing or Not Found
  if (orderState.status === 'missing' || orderState.status === 'not_found') {
    return (
      <div className="order-success-card">
        <div className="success-icon-badge" style={{ background: '#f4f4f5' }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>
        <span className="success-tagline" style={{ color: '#71717a' }}>ORDER INQUIRY</span>
        <h1 className="success-title">ORDER NOT FOUND</h1>
        <p className="success-sub">{orderState.message}</p>
        <div className="success-actions-row">
          <a href="/account/orders" className="btn btn-primary">
            View My Orders
          </a>
          <a href={isCustomForgeOnly() ? '/product/lady-justice/' : '/shop'} className="btn btn-outline">
            {isCustomForgeOnly() ? 'View Lady Justice Statue' : 'Return to Shop'}
          </a>
        </div>
      </div>
    );
  }

  // 6. Genuine Verified Confirmed Paid / Placed Order
  const formattedDate = orderState.createdAt
    ? new Date(orderState.createdAt).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

  return (
    <div className="order-success-card">
      <div className="success-icon-badge">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      </div>

      <span className="success-tagline">FABRICATION QUEUED • STORE 2 AUTHORITATIVE</span>
      <h1 className="success-title">ORDER CONFIRMED</h1>
      <p className="success-sub">
        Thank you for your order. Your artifact has entered our print farm queue for high-precision 0.12mm fabrication and quality inspection.
      </p>

      {/* Primary Key Metadata Box */}
      <div className="order-details-box">
        {orderState.orderNumber && (
          <div className="detail-item">
            <span className="detail-label">ORDER NUMBER</span>
            <div className="order-code-row">
              <strong className="detail-val order-code">#{orderState.orderNumber}</strong>
              <button
                type="button"
                onClick={handleCopyOrderNumber}
                className="copy-btn"
                title="Copy Order Number"
              >
                {copiedOrder ? '✓ Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {formattedDate && (
          <div className="detail-item">
            <span className="detail-label">DATE & TIME</span>
            <strong className="detail-val">{formattedDate}</strong>
          </div>
        )}

        <div className="detail-item">
          <span className="detail-label">PAYMENT METHOD</span>
          <strong className="detail-val">{orderState.paymentMethod || 'Online Payment'}</strong>
        </div>

        <div className="detail-item">
          <span className="detail-label">PAYMENT STATUS</span>
          <strong className="detail-val" style={{ color: '#15803d', fontWeight: 800 }}>
            {orderState.paymentStatus || 'PAID'}
          </strong>
        </div>
      </div>

      {/* Customer & Delivery Coordinates Block */}
      <div className="confirmation-section-block">
        <div className="section-block-grid">
          {/* Customer Info */}
          <div className="info-sub-card">
            <span className="sub-card-eyebrow">COLLECTOR RECIPIENT</span>
            <strong className="info-main-title">{orderState.customer.name || 'Marshan Collector'}</strong>
            {orderState.customer.phone && (
              <span className="info-text-row">📱 {orderState.customer.phone}</span>
            )}
            {orderState.customer.email && (
              <span className="info-text-row">✉️ {orderState.customer.email}</span>
            )}
          </div>

          {/* Shipping Address */}
          {orderState.shippingAddress && (
            <div className="info-sub-card">
              <span className="sub-card-eyebrow">DELIVERY COORDINATES</span>
              <p className="address-text">
                {orderState.shippingAddress.line1 || orderState.shippingAddress.address_line || ''}
                {orderState.shippingAddress.line2 ? `, ${orderState.shippingAddress.line2}` : ''}
                <br />
                {orderState.shippingAddress.city}, {orderState.shippingAddress.state} — {orderState.shippingAddress.postal_code || orderState.shippingAddress.postalCode || orderState.shippingAddress.pincode}
                {orderState.shippingAddress.country ? `, ${orderState.shippingAddress.country}` : ', India'}
              </p>
              <span className="carrier-badge">🚚 Shiprocket Tracked Courier Dispatch</span>
            </div>
          )}
        </div>
      </div>

      {/* Confirmed Order Items List */}
      {orderState.items && orderState.items.length > 0 && (
        <div className="confirmed-items-box">
          <div className="confirmed-items-header">
            <span>PURCHASED ARTIFACTS & SPECIFICATIONS ({orderState.items.length})</span>
          </div>
          <div className="confirmed-items-list">
            {orderState.items.map((it, idx) => {
              const cust = it.customization || null;
              const hasCust = Boolean(cust && cust.name);
              const matLabel = it.nameplate_material_label || (
                cust?.material
                  ? (/mdf/i.test(cust.material) ? 'MFD Engraving (Wooden Board)' : /plastic/i.test(cust.material) ? 'Precision Polymer (Plastic)' : 'Vinyl Sticker')
                  : ''
              );

              return (
                <div key={it.id || idx} className="confirmed-item-row">
                  <img
                    src={resolveImageUrl(it.image_url || resolveOrderItemImageUrl(it))}
                    alt={it.name}
                    className="confirmed-item-img"
                    onError={(e) => {
                      if (e.currentTarget.dataset.fallbackApplied) return;
                      e.currentTarget.dataset.fallbackApplied = '1';
                      e.currentTarget.src = resolveImageUrl(resolveOrderItemImageUrl({ ...it, img: '', product_image: '', image_url: '' })) || DEFAULT_PRODUCT_PLACEHOLDER;
                    }}
                  />
                  <div className="confirmed-item-meta">
                    <strong className="item-title">{it.name}</strong>
                    <div className="item-spec-tags">
                      {it.edition && <span className="spec-tag">Edition: {it.edition}</span>}
                      {it.material && <span className="spec-tag">Material: {it.material}</span>}
                      <span className="spec-tag">Qty: {it.quantity || 1}</span>
                    </div>

                    {hasCust ? (
                      <div className="confirmed-item-custom-details">
                        <span className="cust-pill">
                          Mounted Nameplate: <strong>{cust.name}</strong>
                          {cust.designation && cust.designation.toUpperCase() !== 'NIL' ? ` — ${cust.designation}` : ''}
                        </span>
                        {cust.second_name && (
                          <span className="cust-sub">
                            Person 2: <strong>{cust.second_name}</strong>
                            {cust.second_designation && cust.second_designation.toUpperCase() !== 'NIL' ? ` (${cust.second_designation})` : ''}
                          </span>
                        )}
                        {matLabel && (
                          <span className="cust-mat">Plate Material: {matLabel}</span>
                        )}
                      </div>
                    ) : (
                      <span className="cust-standard-tag">Standard Edition (No Bespoke Nameplate)</span>
                    )}
                  </div>
                  <div className="confirmed-item-pricing">
                    <span className="item-qty">Qty: {it.quantity || 1}</span>
                    <strong className="item-price">
                      ₹{Number(it.total_price || (it.price * (it.quantity || 1))).toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Financial Cost Breakdown */}
      <div className="confirmation-cost-card">
        <h3 className="cost-card-title">Order Cost Breakdown</h3>
        <div className="cost-table">
          <div className="cost-row">
            <span>Merchandise Subtotal</span>
            <span>₹{Number(orderState.subtotal || orderState.total).toLocaleString('en-IN')}</span>
          </div>
          {orderState.discountAmount > 0 && (
            <div className="cost-row discount-row">
              <span>Coupon Discount {orderState.couponCode ? `(${orderState.couponCode})` : ''}</span>
              <span>−₹{Number(orderState.discountAmount).toLocaleString('en-IN')}</span>
            </div>
          )}
          <div className="cost-row">
            <span>Shipping</span>
            <span>₹{Number(orderState.shippingAmount).toLocaleString('en-IN')}</span>
          </div>
          {orderState.codFeeAmount > 0 && (
            <div className="cost-row">
              <span>COD Fee</span>
              <span>₹{Number(orderState.codFeeAmount).toLocaleString('en-IN')}</span>
            </div>
          )}
          <div className="cost-row grand-total-row">
            <strong>{String(orderState.paymentStatus || '').toUpperCase() === 'PAY ON DELIVERY' ? 'Total Amount Payable (COD)' : 'Total Amount Paid'}</strong>
            <strong className="grand-total">₹{Number(orderState.total).toLocaleString('en-IN')}</strong>
          </div>
        </div>
      </div>

      {/* Production Pipeline Indicator */}
      <div className="fulfillment-pipeline">
        <div className="pipeline-step completed">
          <span className="step-num">1</span>
          <div>
            <strong>Order & Specifications Confirmed</strong>
            <p>Parameters validated by Marshan Bot.</p>
          </div>
        </div>
        <div className="pipeline-step in-progress">
          <span className="step-num">2</span>
          <div>
            <strong>3D Print Farm Slicing</strong>
            <p>Assigned to high-precision 0.12mm fabrication array.</p>
          </div>
        </div>
        <div className="pipeline-step">
          <span className="step-num">3</span>
          <div>
            <strong>Hand Inspection & Air Express Dispatch</strong>
            <p>AWB tracking number assigned upon dispatch.</p>
          </div>
        </div>
      </div>

      {/* Explicit Action Buttons */}
      <div className="success-actions-row">
        <a
          href={`/account/orders?track=${encodeURIComponent(orderState.orderNumber)}`}
          className="btn btn-primary action-track-btn"
        >
          Track Order →
        </a>

        <a
          href={`/account/orders?track=${encodeURIComponent(orderState.orderNumber)}`}
          className="btn btn-outline action-details-btn"
        >
          View Order Details
        </a>

        <a
          href={isCustomForgeOnly() ? '/product/lady-justice/' : '/shop'}
          className="btn btn-outline"
        >
          {isCustomForgeOnly() ? 'View Lady Justice Statue' : 'Continue Discovering'}
        </a>
      </div>

      {(hasAuthSession || verifiedGuestToken) && orderState.orderNumber && (
        <div className="wa-optout-strip">
          <p className="wa-optout-copy">
            Opted in to WhatsApp updates? You can stop automated WhatsApp order messages at any time.
          </p>
          {waOptOutMsg && (
            <p className={`wa-optout-feedback ${waOptOutDone ? 'is-ok' : 'is-err'}`} role="status">
              {waOptOutMsg}
            </p>
          )}
          {!waOptOutDone && (
            <button
              type="button"
              disabled={waOptOutBusy}
              className="btn btn-outline btn-sm"
              onClick={async () => {
                setWaOptOutBusy(true);
                setWaOptOutMsg('');
                try {
                  const res = await optOutGuestWhatsApp({
                    orderNumber: orderState.orderNumber,
                    guestOrderToken: verifiedGuestToken || undefined
                  });
                  if (res.success) {
                    setWaOptOutDone(true);
                    setWaOptOutMsg(
                      `WhatsApp order notifications opted out${res.masked_phone ? ` for ${res.masked_phone}` : ''}.`
                    );
                  } else {
                    setWaOptOutMsg(res.error || 'Unable to opt out right now.');
                  }
                } finally {
                  setWaOptOutBusy(false);
                }
              }}
            >
              {waOptOutBusy ? 'Updating...' : 'Opt Out of WhatsApp Updates'}
            </button>
          )}
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .order-success-card {
          background: #ffffff;
          border-radius: 20px;
          border: 1px solid rgba(0, 0, 0, 0.08);
          padding: clamp(28px, 5vw, 48px);
          max-width: 720px;
          margin: 0 auto;
          text-align: center;
          box-shadow: 0 20px 48px rgba(0, 0, 0, 0.06);
        }

        .success-icon-badge {
          width: 72px;
          height: 72px;
          border-radius: 50%;
          background: #f0fdf4;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 20px auto;
        }

        .loading-spinner-badge {
          background: #eff6ff;
        }

        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        .spin-icon {
          animation: spin 1.2s linear infinite;
        }

        .success-tagline {
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.18em;
          color: #15803d;
          text-transform: uppercase;
          display: block;
          margin-bottom: 6px;
        }

        .success-title {
          font-family: var(--font-display, Impact, sans-serif);
          font-size: clamp(26px, 4vw, 36px);
          letter-spacing: 0.04em;
          color: #09090b;
          margin: 0 0 10px 0;
          text-transform: uppercase;
        }

        .success-sub {
          font-size: 14px;
          color: #52525b;
          margin: 0 0 24px 0;
          line-height: 1.6;
        }

        .order-details-box {
          background: #fafafa;
          border: 1px solid rgba(0, 0, 0, 0.08);
          border-radius: 12px;
          padding: 16px 20px;
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
          gap: 16px;
          margin-bottom: 24px;
          text-align: left;
        }

        .detail-item {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .detail-label {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: #71717a;
          text-transform: uppercase;
        }

        .detail-val {
          font-size: 14px;
          font-weight: 700;
          color: #18181b;
        }

        .order-code-row {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .order-code {
          font-family: monospace;
          letter-spacing: 0.05em;
          color: #09090b;
        }

        .copy-btn {
          background: #f4f4f5;
          border: 1px solid rgba(0, 0, 0, 0.1);
          border-radius: 4px;
          padding: 2px 6px;
          font-size: 10px;
          font-weight: 700;
          cursor: pointer;
          color: #27272a;
          text-transform: uppercase;
        }

        .copy-btn:hover {
          background: #e4e4e7;
        }

        .confirmation-section-block {
          margin-bottom: 24px;
        }

        .section-block-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          text-align: left;
        }

        @media (max-width: 600px) {
          .section-block-grid {
            grid-template-columns: 1fr;
          }
        }

        .info-sub-card {
          background: #fcfcfc;
          border: 1px solid rgba(0, 0, 0, 0.06);
          border-radius: 10px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .sub-card-eyebrow {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: #71717a;
          text-transform: uppercase;
          margin-bottom: 2px;
        }

        .info-main-title {
          font-size: 14px;
          font-weight: 700;
          color: #09090b;
        }

        .info-text-row {
          font-size: 12px;
          color: #52525b;
        }

        .address-text {
          font-size: 12px;
          line-height: 1.5;
          color: #3f3f46;
          margin: 0;
        }

        .carrier-badge {
          display: inline-block;
          font-size: 11px;
          font-weight: 600;
          color: #0369a1;
          margin-top: 6px;
        }

        .confirmed-items-box {
          background: #ffffff;
          border: 1px solid rgba(0, 0, 0, 0.08);
          border-radius: 12px;
          overflow: hidden;
          margin-bottom: 24px;
          text-align: left;
        }

        .confirmed-items-header {
          background: #f4f4f5;
          padding: 10px 16px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.08em;
          color: #52525b;
          text-transform: uppercase;
          border-bottom: 1px solid rgba(0, 0, 0, 0.06);
        }

        .confirmed-items-list {
          display: flex;
          flex-direction: column;
          divide-y: 1px solid rgba(0, 0, 0, 0.06);
        }

        .confirmed-item-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 14px 16px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.05);
        }

        .confirmed-item-row:last-child {
          border-bottom: none;
        }

        .confirmed-item-img {
          width: 52px;
          height: 52px;
          border-radius: 8px;
          object-fit: cover;
          background: #f4f4f5;
          border: 1px solid rgba(0, 0, 0, 0.06);
          flex-shrink: 0;
        }

        .confirmed-item-meta {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .item-title {
          font-size: 14px;
          font-weight: 700;
          color: #09090b;
        }

        .item-spec-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        .spec-tag {
          font-size: 11px;
          background: #f4f4f5;
          padding: 2px 6px;
          border-radius: 4px;
          color: #52525b;
          font-weight: 500;
        }

        .confirmed-item-custom-details {
          display: flex;
          flex-direction: column;
          gap: 2px;
          background: #f8fafc;
          padding: 6px 10px;
          border-radius: 6px;
          border-left: 2px solid #09090b;
          margin-top: 4px;
        }

        .cust-pill {
          font-size: 11px;
          color: #09090b;
        }

        .cust-sub {
          font-size: 10px;
          color: #64748b;
        }

        .cust-mat {
          font-size: 10px;
          font-weight: 600;
          color: #0284c7;
        }

        .cust-standard-tag {
          font-size: 11px;
          color: #a1a1aa;
        }

        .confirmed-item-pricing {
          text-align: right;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 2px;
        }

        .item-qty {
          font-size: 11px;
          color: #71717a;
        }

        .item-price {
          font-size: 15px;
          font-weight: 800;
          color: #09090b;
        }

        .confirmation-cost-card {
          background: #fafafa;
          border: 1px solid rgba(0, 0, 0, 0.08);
          border-radius: 12px;
          padding: 16px 20px;
          margin-bottom: 24px;
          text-align: left;
        }

        .cost-card-title {
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #52525b;
          margin: 0 0 12px 0;
        }

        .cost-table {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .cost-row {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          color: #52525b;
        }

        .discount-row {
          color: #15803d;
          font-weight: 600;
        }

        .grand-total-row {
          border-top: 1px solid rgba(0, 0, 0, 0.08);
          padding-top: 10px;
          margin-top: 4px;
          font-size: 16px;
          color: #09090b;
        }

        .grand-total {
          font-size: 18px;
          font-weight: 800;
          color: #09090b;
        }

        .fulfillment-pipeline {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
          margin-bottom: 28px;
          text-align: left;
        }

        .pipeline-step {
          background: #fafafa;
          border: 1px solid rgba(0, 0, 0, 0.06);
          border-radius: 10px;
          padding: 12px 14px;
          display: flex;
          gap: 12px;
          align-items: flex-start;
        }

        .pipeline-step.completed {
          background: #f0fdf4;
          border-color: #bbf7d0;
        }

        .pipeline-step.completed .step-num {
          background: #15803d;
          color: #ffffff;
        }

        .pipeline-step.in-progress {
          background: #eff6ff;
          border-color: #bfdbfe;
        }

        .pipeline-step.in-progress .step-num {
          background: #2563eb;
          color: #ffffff;
        }

        .step-num {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: #e4e4e7;
          color: #71717a;
          font-size: 11px;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .pipeline-step strong {
          display: block;
          font-size: 12px;
          font-weight: 700;
          color: #18181b;
          margin-bottom: 2px;
        }

        .pipeline-step p {
          font-size: 11px;
          color: #71717a;
          margin: 0;
          line-height: 1.4;
        }

        .success-actions-row {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          justify-content: center;
        }

        .action-track-btn {
          background: #09090b !important;
          color: #ffffff !important;
          padding: 12px 24px;
          font-weight: 700;
        }

        .action-details-btn {
          border-color: #09090b;
          color: #09090b;
          padding: 12px 20px;
          font-weight: 700;
        }

        .action-track-btn:hover {
          background: #27272a !important;
        }

        .wa-optout-strip {
          margin-top: 20px;
          padding-top: 16px;
          border-top: 1px dashed rgba(0, 0, 0, 0.12);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          text-align: center;
        }

        .wa-optout-copy {
          margin: 0;
          font-size: 12px;
          color: #52525b;
        }

        .wa-optout-feedback {
          margin: 0;
          font-size: 12px;
          font-weight: 700;
        }

        .wa-optout-feedback.is-ok {
          color: #15803d;
        }

        .wa-optout-feedback.is-err {
          color: #b91c1c;
        }
      ` }} />
    </div>
  );
}
