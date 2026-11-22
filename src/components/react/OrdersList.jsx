import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChange } from '../../lib/firebase/client';
import { getOrders, getOrderTracking } from '../../lib/api/orders';
import { formatPaymentStatus } from '../../lib/api/orderMapper';
import { loadRazorpayCheckoutScript, createPaymentOrder, verifyPaymentSignature } from '../../lib/api/payments';
import { syncCustomerSession } from '../../lib/api/customer';
import AccountNav from './AccountNav';

function getOrderFilterCategory(entry) {
  const status = String(entry?.status || '').toLowerCase();
  const paymentStatus = String(entry?.payment_status || '').toLowerCase();

  if (paymentStatus === 'pending' || paymentStatus === 'pending_payment' || status.includes('pending payment') || status.includes('awaiting payment')) {
    return 'pending';
  }
  if (paymentStatus === 'failed' || status.includes('cancel') || paymentStatus.includes('cancel')) {
    return 'cancelled';
  }
  if (status.includes('deliver') || status.includes('complete')) {
    return 'delivered';
  }
  if (status.includes('ship') || status.includes('transit') || status.includes('dispatch') || status.includes('out_for_delivery')) {
    return 'shipped';
  }
  return 'processing';
}

function getCarrierTrackingUrl(courierName, awb) {
  if (!awb || !String(awb).trim()) return null;
  const cleanAwb = String(awb).trim();
  const courier = String(courierName || '').toLowerCase();

  if (courier.includes('delhivery')) {
    return `https://www.delhivery.com/track/package/${cleanAwb}`;
  }
  if (courier.includes('bluedart')) {
    return `https://www.bluedart.com/tracking?numbers=${cleanAwb}`;
  }
  if (courier.includes('shiprocket')) {
    return `https://shiprocket.co/tracking/${cleanAwb}`;
  }
  if (courier.includes('xpressbees')) {
    return `https://www.xpressbees.com/track?isawb=Yes&trackid=${cleanAwb}`;
  }
  if (courier.includes('dtdc')) {
    return `https://www.dtdc.in/tracking/shipment-tracking.asp?strCnno=${cleanAwb}`;
  }
  if (courier.includes('ecom')) {
    return `https://ecomexpress.in/tracking/?awb_field=${cleanAwb}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(`${courierName || 'courier'} tracking ${cleanAwb}`)}`;
}

export default function OrdersList() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingInfo, setTrackingInfo] = useState(null);
  const [retryingOrderId, setRetryingOrderId] = useState(null);
  const [actionMessage, setActionMessage] = useState({ type: '', text: '' });
  const [copiedAwb, setCopiedAwb] = useState(false);

  const loadOrders = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await getOrders();
      if (res && res.error) {
        setFetchError(res.error);
        setOrders([]);
      } else {
        setOrders(res.orders || []);
      }
    } catch (err) {
      console.error('Failed to load orders', err);
      setFetchError(err?.message || 'Failed to communicate with order network');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const unsub = onAuthStateChange(async (currentUser) => {
      if (!isMounted) return;
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser) {
        try {
          await syncCustomerSession(currentUser);
        } catch (_) {}
        if (isMounted) {
          await loadOrders();
        }
      } else {
        setOrders([]);
        setLoading(false);
      }
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, []);

  // Handle URL track param on mount or after orders load
  useEffect(() => {
    if (orders.length === 0) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const trackParam = params.get('track');
      if (trackParam) {
        const found = orders.find(
          (o) => String(o.id) === String(trackParam) || String(o.order_number) === String(trackParam)
        );
        if (found) {
          setSelectedOrder(found);
        }
      }
    } catch {}
  }, [orders]);

  // Load tracking details when modal opens
  useEffect(() => {
    if (selectedOrder) {
      setTrackingLoading(true);
      getOrderTracking(selectedOrder.id)
        .then((data) => setTrackingInfo(data))
        .catch(() => setTrackingInfo(null))
        .finally(() => setTrackingLoading(false));
    } else {
      setTrackingInfo(null);
    }
  }, [selectedOrder]);

  // Filter calculation & tab counts
  const { filteredOrders, counts } = useMemo(() => {
    const countsMap = {
      all: 0,
      pending: 0,
      processing: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0
    };

    orders.forEach((ord) => {
      const cat = getOrderFilterCategory(ord);
      if (cat === 'pending') {
        countsMap.pending += 1;
      } else {
        countsMap.all += 1;
        if (countsMap[cat] !== undefined) {
          countsMap[cat] += 1;
        }
      }
    });

    const list = activeFilter === 'all'
      ? orders.filter((ord) => getOrderFilterCategory(ord) !== 'pending')
      : orders.filter((ord) => getOrderFilterCategory(ord) === activeFilter);

    return { filteredOrders: list, counts: countsMap };
  }, [orders, activeFilter]);

  const handleCopyAwb = (awb) => {
    if (!awb) return;
    try {
      navigator.clipboard.writeText(awb);
      setCopiedAwb(true);
      setTimeout(() => setCopiedAwb(false), 2500);
    } catch (_) {}
  };

  // Safe payment retry via official Razorpay Standard Checkout SDK
  const handleRetryPayment = async (order, e) => {
    if (e) e.stopPropagation();
    setActionMessage({ type: '', text: '' });
    setRetryingOrderId(order.id);

    try {
      const scriptLoaded = await loadRazorpayCheckoutScript();
      if (!scriptLoaded) {
        throw new Error('Payment gateway SDK failed to load. Please verify your network connection.');
      }

      const initRes = await createPaymentOrder(order.order_number || order.id);
      if (initRes.already_paid) {
        setActionMessage({
          type: 'success',
          text: `Order #${order.order_number || order.id} is already verified and marked Paid.`
        });
        await loadOrders();
        return;
      }

      if (!initRes.success || !initRes.gateway_order_id) {
        throw new Error(initRes.error || 'Failed to initialize payment gateway.');
      }

      const options = {
        key: initRes.key_id,
        amount: initRes.amount,
        currency: initRes.currency || 'INR',
        name: 'THE MARSHANS',
        description: `Order #${order.order_number || order.id}`,
        order_id: initRes.gateway_order_id,
        prefill: initRes.prefill || {
          name: order.shipping_address?.name || '',
          email: order.customer_email || user?.email || '',
          contact: order.shipping_address?.phone || ''
        },
        theme: { color: '#09090b' },
        handler: async (response) => {
          try {
            const verifyRes = await verifyPaymentSignature({
              order_id: order.order_number || order.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });

            if (verifyRes.success) {
              setActionMessage({
                type: 'success',
                text: `Payment confirmed for Order #${order.order_number || order.id}! Status is now Paid.`
              });
              await loadOrders();
            } else {
              setActionMessage({
                type: 'error',
                text: verifyRes.error || 'Payment verification encountered an issue. Please contact collector support.'
              });
            }
          } catch (verifyErr) {
            setActionMessage({
              type: 'error',
              text: verifyErr.message || 'Signature verification error.'
            });
          }
        },
        modal: {
          ondismiss: () => {
            console.log('Payment modal dismissed');
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        setActionMessage({
          type: 'error',
          text: resp.error?.description || 'Payment was declined by bank or gateway.'
        });
      });
      rzp.open();
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err.message || 'Unable to open payment gateway.'
      });
    } finally {
      setRetryingOrderId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="orders-loading-wrap">
        <div className="spinner"></div>
        <p>Connecting to Marshan dispatch network...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="orders-wrapper">
        <div className="orders-guest-state">
          <div className="orders-box-icon">🔒</div>
          <h2>Collector Sign-In Required</h2>
          <p>Please sign in with Google to inspect your order dispatches, live manufacturing queue, and waybill tracking numbers.</p>
          <div className="guest-action-row">
            <a href="/login?redirect=/account/orders" className="btn btn-primary">Sign In with Google</a>
            <a href="/#home-carousel-section" className="btn btn-outline">Explore Artifacts</a>
          </div>
        </div>
      </div>
    );
  }

  const FILTER_TABS = [
    { id: 'all', label: 'All Orders', count: counts.all },
    ...(counts.pending > 0 ? [{ id: 'pending', label: 'Pending Payment', count: counts.pending }] : []),
    { id: 'processing', label: 'Processing', count: counts.processing },
    { id: 'shipped', label: 'Shipped', count: counts.shipped },
    { id: 'delivered', label: 'Delivered', count: counts.delivered },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled }
  ];

  return (
    <div className="orders-wrapper">
      <AccountNav activeTab="orders" />

      {actionMessage.text && (
        <div className={`orders-alert alert-${actionMessage.type}`} role="alert">
          <span>{actionMessage.type === 'success' ? '✓' : '⚠️'}</span>
          <span>{actionMessage.text}</span>
          <button type="button" onClick={() => setActionMessage({ type: '', text: '' })} className="alert-close">✕</button>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="orders-filter-bar" role="tablist" aria-label="Order Status Filters">
        {FILTER_TABS.map((tab) => {
          const isActive = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveFilter(tab.id)}
              className={`filter-tab-btn ${isActive ? 'active' : ''}`}
            >
              <span>{tab.label}</span>
              <span className={`tab-count-badge ${isActive ? 'badge-active' : ''}`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="orders-loading-wrap">
          <div className="spinner"></div>
          <p>Retrieving your order dispatches from the Marshan network...</p>
        </div>
      ) : fetchError ? (
        <div className="orders-empty-state">
          <div className="orders-box-icon">⚠️</div>
          <h2>Unable to Retrieve Orders</h2>
          <p>{fetchError}</p>
          <div className="empty-actions-row">
            <button type="button" onClick={loadOrders} className="btn btn-primary">Retry Loading Dispatches ↻</button>
            <a href="/product/lady-justice/" className="btn btn-outline">Explore Statues</a>
          </div>
        </div>
      ) : orders.length === 0 ? (
        <div className="orders-empty-state">
          <div className="orders-box-icon">📦</div>
          <h2>No Orders Placed Yet</h2>
          <p>You haven't placed any orders under {user?.email || 'this account'} yet. Discover our signature Lady Justice statue.</p>
          <div className="empty-actions-row">
            <a href="/product/lady-justice/" className="btn btn-primary">View Lady Justice Statue</a>
            <button type="button" onClick={loadOrders} className="btn btn-outline btn-sm">Refresh Orders ↻</button>
          </div>
        </div>
      ) : activeFilter === 'all' && filteredOrders.length === 0 && counts.pending > 0 ? (
        <div className="orders-empty-state">
          <div className="orders-box-icon">⏳</div>
          <h2>Payment Authorization Pending</h2>
          <p>You have {counts.pending} order{counts.pending > 1 ? 's' : ''} awaiting payment completion. Confirm payment to begin fabrication and dispatch.</p>
          <div className="empty-actions-row">
            <button type="button" onClick={() => setActiveFilter('pending')} className="btn btn-warning">
              Complete Payment ({counts.pending}) →
            </button>
          </div>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="orders-empty-state">
          <div className="orders-box-icon">🔍</div>
          <h2>No {FILTER_TABS.find((t) => t.id === activeFilter)?.label || ''} Orders</h2>
          <p>You do not have any orders matching the selected status filter.</p>
          <div className="empty-actions-row">
            <button type="button" onClick={() => setActiveFilter(counts.all > 0 ? 'all' : 'pending')} className="btn btn-primary btn-sm">
              {counts.all > 0 ? `View All Orders (${counts.all})` : `View Pending Orders (${counts.pending})`}
            </button>
          </div>
        </div>
      ) : (
        <div className="orders-list-layout">
          {counts.pending > 0 && activeFilter !== 'pending' && (
            <div className="pending-orders-banner" style={{
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '8px',
              padding: '12px 16px',
              marginBottom: '16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#92400e', fontSize: '14px', fontWeight: 600 }}>
                <span style={{ fontSize: '18px' }}>⚠️</span>
                <span>You have {counts.pending} order{counts.pending > 1 ? 's' : ''} awaiting payment authorization.</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveFilter('pending')}
                className="btn btn-warning btn-sm"
                style={{ fontWeight: 600 }}
              >
                Complete Payment ({counts.pending}) →
              </button>
            </div>
          )}
          <div className="orders-feed-header">
            <span className="orders-count-tag">
              Showing {filteredOrders.length} {activeFilter !== 'all' ? activeFilter : ''} Dispatches
            </span>
            <button type="button" onClick={loadOrders} className="btn btn-outline btn-sm refresh-btn">
              Refresh ↻
            </button>
          </div>

          <div className="orders-feed">
            {filteredOrders.map((ord) => {
              const paymentInfo = formatPaymentStatus(ord.payment_status);
              const isUnpaid = paymentInfo.canRetryPayment || ord.payment_status === 'pending' || ord.payment_status === 'pending_payment' || ord.payment_status === 'failed';
              const hasAwb = Boolean(ord.tracking_no && String(ord.tracking_no).trim() !== '');

              return (
                <div key={ord.id} className="order-card-detailed">
                  <div className="order-card-header">
                    <div className="order-id-group">
                      <span className="order-label">ORDER</span>
                      <strong className="order-num">#{ord.order_number || ord.id}</strong>
                      <span className="order-date">
                        {new Date(ord.created_at || Date.now()).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </span>
                    </div>

                    <div className="order-header-right">
                      <span className={`payment-tag ${paymentInfo.badgeClass}`}>
                        {paymentInfo.label}
                      </span>
                      <span className={`status-tag ${isUnpaid ? (ord.payment_status === 'failed' ? 'status-cancelled' : 'status-pending') : `status-${(ord.status || 'confirmed').toLowerCase().replace(/\s+/g, '-')}`}`}>
                        {isUnpaid ? (ord.payment_status === 'failed' ? 'Payment Failed' : 'Pending Payment') : (ord.status || 'Fabricating')}
                      </span>
                      <span className="order-total">₹{Number(ord.total_amount).toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  {/* Items in this order */}
                  <div className="order-items-list">
                    {(ord.items || []).map((item, idx) => {
                      const isCustom = Boolean(item.customization && (item.customization.name || item.customization.custom_mode_enabled));
                      const matName = item.nameplate_material || item.customization?.material || item.material;
                      const isWood = /mdf/i.test(matName) || /wood/i.test(matName);
                      const isPlastic = /plastic/i.test(matName) || /polymer/i.test(matName);
                      const hasCustomCharges = isCustom && (
                        item.nameplate_charge ||
                        item.material_charge ||
                        item.price === 3728 || item.price === 3748 || item.price === 6028 || item.price === 6048 ||
                        item.price === 3529 || item.price === 3579 || item.price === 5629 || item.price === 5679
                      );
                      const nameplateFee = item.nameplate_charge || 0;
                      const materialFee = item.material_charge || (hasCustomCharges ? (isWood ? 49 : isPlastic ? 29 : 0) : 0);
                      const baseUnit = item.base_price || (hasCustomCharges ? (item.price - nameplateFee - materialFee) : item.price);

                      return (
                        <div key={idx} className="order-item-row">
                          <img
                            src={item.image_url || '/assets/placeholders/product-placeholder.svg'}
                            alt={item.name}
                            className="order-item-thumb"
                          />
                          <div className="order-item-info">
                            <h4 className="item-title">{item.name}</h4>
                            <div className="item-specs">
                              {item.finishing && <span className="spec-pill">Edition: {item.finishing}</span>}
                              {matName && (
                                <span className="spec-pill">
                                  Plinth: {isWood ? 'MFD Engraving (Wooden Board)' : isPlastic ? 'Precision Polymer (Plastic)' : 'Vinyl Sticker'}
                                </span>
                              )}
                              <span>Qty: {item.quantity}</span>
                            </div>

                            {item.customization?.name && (
                              <div className="item-customization-box">
                                <span className="custom-box-label">BESPOKE NAMEPLATE</span>
                                <div className="custom-box-content">
                                  <span>Name: <strong>{item.customization.name}</strong></span>
                                  {item.customization.designation && item.customization.designation.toUpperCase() !== 'NIL' && (
                                    <span>Designation: <strong>{item.customization.designation}</strong></span>
                                  )}
                                  {item.customization.second_name && (
                                    <span>
                                      Person 2: <strong>{item.customization.second_name}</strong>
                                      {item.customization.second_designation && item.customization.second_designation.toUpperCase() !== 'NIL'
                                        ? ` (${item.customization.second_designation})`
                                        : ''}
                                    </span>
                                  )}
                                  <span>
                                    Material: <strong>{isWood ? 'MFD Engraving (Wooden Board) (+₹49)' : isPlastic ? 'Precision Polymer (Plastic) (+₹29)' : 'Vinyl Sticker (FREE)'}</strong>
                                  </span>
                                </div>
                              </div>
                            )}

                            {hasCustomCharges && (
                              <div className="item-pricing-breakdown">
                                <span>Base: ₹{Number(baseUnit).toLocaleString('en-IN')}</span>
                                {nameplateFee > 0 && <span className="add-fee">• Nameplate: +₹{nameplateFee}</span>}
                                {materialFee > 0 && <span className="add-fee">• {isWood ? 'MFD Engraving' : 'Precision Polymer'}: +₹{materialFee}</span>}
                              </div>
                            )}
                          </div>
                          <div className="item-price">
                            ₹{Number(item.price * item.quantity).toLocaleString('en-IN')}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Order Footer & Breakdown info */}
                  <div className="order-card-footer">
                    <div className="shipping-address-snippet">
                      <span>Shipping to: <strong>{ord.shipping_address?.city || 'India'}</strong> ({ord.shipping_address?.postal_code || ord.shipping_address?.postalCode || 'PIN'})</span>
                      {ord.coupon_code && <span className="coupon-used-badge">🎟️ {ord.coupon_code}</span>}
                      {hasAwb && !isUnpaid && (
                        <span className="awb-quick-tag">
                          Waybill: <strong>{ord.tracking_no}</strong> ({ord.courier || 'Air Express'})
                        </span>
                      )}
                    </div>

                    <div className="order-actions-cluster">
                      {isUnpaid && (
                        <button
                          type="button"
                          onClick={(e) => handleRetryPayment(ord, e)}
                          disabled={retryingOrderId === ord.id}
                          className="btn btn-warning btn-sm retry-payment-btn"
                        >
                          {retryingOrderId === ord.id ? (
                            'Opening Gateway...'
                          ) : ord.payment_status === 'failed' ? (
                            `Retry Payment (₹${Number(ord.total_amount).toLocaleString('en-IN')}) →`
                          ) : (
                            `Complete Payment (₹${Number(ord.total_amount).toLocaleString('en-IN')}) →`
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedOrder(ord)}
                        className="btn btn-primary btn-sm track-order-action-btn"
                      >
                        {isUnpaid ? 'Order Details →' : 'Track Order →'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Fulfillment Status & Order Details Modal */}
      {selectedOrder && (
        <div className="tracking-modal-backdrop" onClick={() => setSelectedOrder(null)}>
          <div className="tracking-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="modal-eyebrow">ORDER DETAILS & LIVE TRACKING</span>
                <h3>#{selectedOrder.order_number || selectedOrder.id}</h3>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="close-btn" aria-label="Close modal">✕</button>
            </div>

            <div className="modal-body">
              {/* Order Meta Header */}
              <div className="order-summary-mini">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    {(() => {
                      const pStatus = formatPaymentStatus(selectedOrder.payment_status);
                      return (
                        <span className={`payment-tag ${pStatus.badgeClass}`}>
                          {pStatus.label}
                        </span>
                      );
                    })()}
                    <span className="order-date-tag">
                      {new Date(selectedOrder.created_at || Date.now()).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </span>
                  </div>
                  {(() => {
                    const isModalUnpaid = formatPaymentStatus(selectedOrder.payment_status).canRetryPayment || selectedOrder.payment_status === 'pending' || selectedOrder.payment_status === 'pending_payment' || selectedOrder.payment_status === 'failed';
                    return (
                      <span style={{
                        textTransform: 'uppercase',
                        fontSize: '11px',
                        padding: '3px 8px',
                        borderRadius: '4px',
                        background: isModalUnpaid ? (selectedOrder.payment_status === 'failed' ? '#fee2e2' : '#fef3c7') : selectedOrder.status === 'Delivered' ? '#dcfce7' : '#e0f2fe',
                        color: isModalUnpaid ? (selectedOrder.payment_status === 'failed' ? '#b91c1c' : '#92400e') : selectedOrder.status === 'Delivered' ? '#15803d' : '#0369a1',
                        fontWeight: 700
                      }}>
                        {isModalUnpaid ? (selectedOrder.payment_status === 'failed' ? 'Payment Failed' : 'Pending Payment') : (trackingInfo?.current_status || selectedOrder.status)}
                      </span>
                    );
                  })()}
                </div>

                {selectedOrder.transaction_id && (
                  <span className="tx-ref-line">
                    Transaction Ref: <code>{selectedOrder.transaction_id}</code>
                  </span>
                )}
              </div>

              {/* STAGE 1 & 2: FABRICATION & LOGISTICS (ONLY IF PAID) OR PAYMENT AUTHORIZATION NOTICE */}
              {(() => {
                const isModalUnpaid = formatPaymentStatus(selectedOrder.payment_status).canRetryPayment || selectedOrder.payment_status === 'pending' || selectedOrder.payment_status === 'pending_payment' || selectedOrder.payment_status === 'failed';

                if (isModalUnpaid) {
                  const isFailed = selectedOrder.payment_status === 'failed';
                  return (
                    <div className="modal-section-card payment-authorization-card" style={{
                      textAlign: 'center',
                      padding: '32px 20px',
                      background: isFailed ? '#fff5f5' : '#fffbeb',
                      border: `1px solid ${isFailed ? '#fecaca' : '#fde68a'}`,
                      borderRadius: '12px',
                      margin: '16px 0'
                    }}>
                      <div style={{ fontSize: '38px', marginBottom: '12px' }}>
                        {isFailed ? '⚠️' : '⏳'}
                      </div>
                      <h4 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', color: isFailed ? '#991b1b' : '#92400e' }}>
                        {isFailed ? 'Payment Authorization Failed' : 'Payment Authorization Required'}
                      </h4>
                      <p style={{ fontSize: '14px', color: '#4b5563', maxWidth: '440px', margin: '0 auto 20px', lineHeight: '1.5' }}>
                        {isFailed
                          ? 'Your payment authorization attempt did not complete. Complete payment securely via Razorpay to confirm your order and enter the fabrication queue.'
                          : 'This order is currently pending payment authorization. Please complete payment using Razorpay to confirm your order and begin precision fabrication.'}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => handleRetryPayment(selectedOrder, e)}
                        disabled={retryingOrderId === selectedOrder.id}
                        className="btn btn-warning"
                        style={{ padding: '12px 28px', fontSize: '15px', fontWeight: 700, borderRadius: '8px' }}
                      >
                        {retryingOrderId === selectedOrder.id
                          ? 'Connecting Gateway...'
                          : isFailed
                            ? `Retry Payment (₹${Number(selectedOrder.total_amount).toLocaleString('en-IN')}) →`
                            : `Complete Payment (₹${Number(selectedOrder.total_amount).toLocaleString('en-IN')}) →`}
                      </button>
                    </div>
                  );
                }

                // If PAID, render production pipeline and courier logistics
                const isCustomForge = String(selectedOrder.order_number || selectedOrder.id).startsWith('CF-') || String(selectedOrder.status || '').includes('Print');
                const rawStatus = String(selectedOrder.status || '').toLowerCase();

                const realAwb = trackingInfo?.tracking_no || selectedOrder.tracking_no;
                const hasRealAwb = Boolean(realAwb && String(realAwb).trim() !== '');
                const courierName = trackingInfo?.courier || selectedOrder.courier || 'Velocity Air Express';
                const trackingUrl = getCarrierTrackingUrl(courierName, realAwb);
                const isDelivered = rawStatus.includes('deliver');
                const isShipped = isDelivered || rawStatus.includes('ship') || rawStatus.includes('transit');
                const orderDate = new Date(selectedOrder.created_at || Date.now());
                const estDelivery = new Date(orderDate.getTime() + (isShipped ? 3 : 5) * 24 * 60 * 60 * 1000);
                const estDateString = estDelivery.toLocaleDateString('en-IN', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short'
                });

                return (
                  <>
                    {/* Fabrication Pipeline */}
                    <div className="modal-section-card">
                      <div className="timeline-card-header">
                        <h4 className="modal-section-title">
                          {isCustomForge ? 'Custom Forge Fabrication Queue' : 'Order Fulfillment Progress'}
                        </h4>
                        {isCustomForge && <span className="cf-queue-pill">Live Farm Status</span>}
                      </div>

                      {isCustomForge ? (
                        <div className="cf-stages-timeline">
                          {[
                            { key: 'placed', label: 'Order Placed', desc: 'Parameters verified' },
                            { key: 'print', label: '3D Printing', desc: '0.12mm precision layer array' },
                            { key: 'post', label: 'Post Processing', desc: 'Curing & micro-finishing' },
                            { key: 'plate', label: 'Nameplate Fabrication', desc: 'Precision CNC/laser engraving' },
                            { key: 'qc', label: 'Quality Inspection', desc: 'Weight & balance verification' },
                            { key: 'ready', label: 'Ready to Ship', desc: 'Protective packaging & seal' },
                            { key: 'shipped', label: 'Dispatched', desc: 'Air courier transit' },
                            { key: 'delivered', label: 'Delivered', desc: 'Handed over to collector' }
                          ].map((stg, i) => {
                            const getStageIndex = (s) => {
                              if (s.includes('deliver') || s.includes('complete')) return 7;
                              if (s.includes('ship') || s.includes('transit') || s.includes('dispatch') || s.includes('out_for_delivery')) return 6;
                              if (s.includes('ready')) return 5;
                              if (s.includes('quality') || s.includes('qc') || s.includes('inspect')) return 4;
                              if (s.includes('nameplate') || s.includes('plate') || s.includes('fabricat')) return 3;
                              if (s.includes('post') || s.includes('cure') || s.includes('finish')) return 2;
                              if (s.includes('print') || s.includes('slic')) return 1;
                              return 0;
                            };
                            const currentIdx = getStageIndex(rawStatus);
                            const isDone = i < currentIdx;
                            const isCurrent = i === currentIdx;
                            return (
                              <div key={stg.key} className={`cf-timeline-node ${isDone ? 'node-done' : isCurrent ? 'node-current' : 'node-future'}`}>
                                <div className="node-marker">{isDone ? '✓' : isCurrent ? '●' : i + 1}</div>
                                <div className="node-details">
                                  <strong className="node-title">{stg.label}</strong>
                                  <span className="node-desc">{stg.desc}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="processing-steps-row">
                          <div className="process-step step-done">
                            <div className="step-marker">✓</div>
                            <div className="step-info">
                              <strong>Order Placed</strong>
                              <span>{orderDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                            </div>
                          </div>
                          <div className="process-step step-done">
                            <div className="step-marker">✓</div>
                            <div className="step-info">
                              <strong>Payment Confirmed</strong>
                              <span>Authorized</span>
                            </div>
                          </div>
                          <div className={`process-step ${rawStatus.includes('ready') || isShipped ? 'step-done' : 'step-current'}`}>
                            <div className="step-marker">{rawStatus.includes('ready') || isShipped ? '✓' : '●'}</div>
                            <div className="step-info">
                              <strong>Processing</strong>
                              <span>{rawStatus.includes('ready') || isShipped ? 'Completed' : 'Queued'}</span>
                            </div>
                          </div>
                          <div className={`process-step ${isShipped ? 'step-done' : rawStatus.includes('ready') ? 'step-current' : 'step-future'}`}>
                            <div className="step-marker">{isShipped ? '✓' : '4'}</div>
                            <div className="step-info">
                              <strong>Ready to Ship</strong>
                              <span>{isShipped ? 'Dispatched' : 'Pending'}</span>
                            </div>
                          </div>
                          <div className={`process-step ${isDelivered ? 'step-done' : isShipped ? 'step-current' : 'step-future'}`}>
                            <div className="step-marker">{isDelivered ? '✓' : '5'}</div>
                            <div className="step-info">
                              <strong>{isDelivered ? 'Delivered' : 'In Transit'}</strong>
                              <span>{isDelivered ? 'Delivered' : isShipped ? 'Air Express' : 'Pending'}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Logistics Tracking */}
                    <div className="modal-section-card">
                      <h4 className="modal-section-title">Logistics & Air Courier Tracking</h4>
                      {hasRealAwb ? (
                        <div className="courier-tracking-block">
                          <div className="carrier-status-summary">
                            <div>
                              <span className="courier-field-label">Courier: </span>
                              <strong className="courier-val">{courierName}</strong>
                            </div>
                            <div>
                              <span className="courier-field-label">Est. Delivery: </span>
                              <strong className="courier-val" style={{ color: '#15803d' }}>{estDateString}</strong>
                            </div>
                          </div>

                          <div className="awb-track-container">
                            <div className="awb-info-group">
                              <span className="awb-label">WAYBILL (AWB) NUMBER</span>
                              <div className="awb-code-row">
                                <span className="awb-code">{realAwb}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyAwb(realAwb)}
                                  className="copy-awb-btn"
                                  title="Copy AWB Number"
                                >
                                  {copiedAwb ? '✓ Copied' : 'Copy'}
                                </button>
                              </div>
                            </div>

                            {trackingUrl && (
                              <a
                                href={trackingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-primary btn-sm carrier-direct-link"
                              >
                                Track on Carrier Site ↗
                              </a>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="courier-pending-state">
                          <span className="pending-badge">⏳ DISPATCH IN PREPARATION</span>
                          <p>
                            Your artifact is undergoing precision fabrication and quality inspection. A waybill tracking number and direct courier link will appear here as soon as the piece is packaged for air dispatch.
                          </p>
                          <div className="courier-est-row">
                            <span>Standard Courier: <strong>Velocity Air Express</strong></span>
                            <span>Expected Delivery: <strong>{estDateString}</strong></span>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* Items in this Order */}
              <div className="modal-section-card">
                <h4 className="modal-section-title">Purchased Items & Specifications</h4>
                <div className="modal-items-list">
                  {(selectedOrder.items || []).map((item, idx) => {
                    const isCustom = Boolean(item.customization && (item.customization.name || item.customization.custom_mode_enabled));
                    const matName = item.nameplate_material || item.customization?.material || item.material;
                    const isWood = /mdf/i.test(matName) || /wood/i.test(matName);
                    const isPlastic = /plastic/i.test(matName) || /polymer/i.test(matName);
                    const hasCustomCharges = isCustom && (
                      item.nameplate_charge ||
                      item.material_charge ||
                      item.price === 3728 || item.price === 3748 || item.price === 6028 || item.price === 6048 ||
                      item.price === 3529 || item.price === 3579 || item.price === 5629 || item.price === 5679
                    );
                    const nameplateFee = item.nameplate_charge || 0;
                    const materialFee = item.material_charge || (hasCustomCharges ? (isWood ? 49 : isPlastic ? 29 : 0) : 0);
                    const baseUnit = item.base_price || (hasCustomCharges ? (item.price - nameplateFee - materialFee) : item.price);

                    return (
                      <div key={idx} className="modal-item-row">
                        <img
                          src={item.image_url || '/assets/placeholders/product-placeholder.svg'}
                          alt={item.name}
                          className="modal-item-thumb"
                        />
                        <div className="modal-item-details">
                          <strong className="item-name">{item.name}</strong>
                          <div className="item-meta-tags">
                            {item.finishing && <span>Edition: {item.finishing}</span>}
                            {matName && <span>Plinth: {isWood ? 'MFD Engraving (Wooden Board)' : isPlastic ? 'Precision Polymer (Plastic)' : 'Vinyl Sticker'}</span>}
                            <span>Quantity: {item.quantity}</span>
                          </div>

                          {item.customization?.name && (
                            <div className="modal-custom-detail">
                              <span className="custom-detail-title">Mounted Bespoke Nameplate:</span>
                              <p>Name: <strong>{item.customization.name}</strong></p>
                              {item.customization.designation && item.customization.designation.toUpperCase() !== 'NIL' && (
                                <p>Title: <strong>{item.customization.designation}</strong></p>
                              )}
                              {item.customization.second_name && (
                                <p>Person 2: <strong>{item.customization.second_name}</strong>{item.customization.second_designation && item.customization.second_designation.toUpperCase() !== 'NIL' ? ` (${item.customization.second_designation})` : ''}</p>
                              )}
                              <p>Material: <strong>{isWood ? 'MFD Engraving (Wooden Board) (+₹49)' : isPlastic ? 'Precision Polymer (Plastic) (+₹29)' : 'Vinyl Sticker (FREE)'}</strong></p>
                            </div>
                          )}

                          {hasCustomCharges && (
                            <div className="modal-price-breakdown">
                              <span>Base Edition: ₹{Number(baseUnit).toLocaleString('en-IN')}</span>
                              {nameplateFee > 0 && <span>+ Nameplate Personalization: ₹{nameplateFee}</span>}
                              {materialFee > 0 && <span>+ {isWood ? 'MFD Engraving' : 'Precision Polymer'}: ₹{materialFee}</span>}
                            </div>
                          )}
                        </div>
                        <div className="modal-item-price">
                          ₹{Number(item.price * item.quantity).toLocaleString('en-IN')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Financial Calculation Breakdown */}
              <div className="modal-section-card">
                <h4 className="modal-section-title">Order Cost Breakdown</h4>
                <div className="cost-breakdown-table">
                  <div className="cost-row">
                    <span>Merchandise Subtotal</span>
                    <span>₹{Number(selectedOrder.subtotal).toLocaleString('en-IN')}</span>
                  </div>
                  {selectedOrder.discount_amount > 0 && (
                    <div className="cost-row discount-row">
                      <span>Coupon Discount {selectedOrder.coupon_code ? `(${selectedOrder.coupon_code})` : ''}</span>
                      <span>−₹{Number(selectedOrder.discount_amount).toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  <div className="cost-row">
                    <span>Standard Air Delivery (Store 2 Flat)</span>
                    <span>₹{Number(selectedOrder.shipping_amount).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="cost-row grand-total-row">
                    <strong>Total Amount Payable</strong>
                    <strong className="grand-total">₹{Number(selectedOrder.total_amount).toLocaleString('en-IN')}</strong>
                  </div>
                </div>
              </div>

              {/* Shipping Coordinates */}
              {selectedOrder.shipping_address && (
                <div className="modal-section-card">
                  <h4 className="modal-section-title">Delivery Coordinates</h4>
                  <div className="shipping-address-detail">
                    <p><strong>{selectedOrder.shipping_address.name}</strong> • {selectedOrder.shipping_address.phone}</p>
                    <p>{selectedOrder.shipping_address.line1} {selectedOrder.shipping_address.line2}</p>
                    <p>{selectedOrder.shipping_address.city}, {selectedOrder.shipping_address.state} — {selectedOrder.shipping_address.postal_code || selectedOrder.shipping_address.postalCode}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" onClick={() => setSelectedOrder(null)} className="btn btn-outline">
                Close Tracking
              </button>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .orders-wrapper {
          max-width: 960px;
          margin: 0 auto;
        }

        .orders-filter-bar {
          display: flex;
          gap: 8px;
          margin-bottom: 24px;
          overflow-x: auto;
          padding-bottom: 4px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.08);
        }

        .filter-tab-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 16px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 600;
          color: #71717a;
          background: #fafafa;
          border: 1px solid rgba(0, 0, 0, 0.06);
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }

        .filter-tab-btn:hover {
          background: #f4f4f5;
          color: #18181b;
        }

        .filter-tab-btn.active {
          background: #09090b;
          color: #ffffff;
          border-color: #09090b;
        }

        .tab-count-badge {
          background: rgba(0, 0, 0, 0.08);
          color: #52525b;
          font-size: 11px;
          font-weight: 700;
          padding: 2px 6px;
          border-radius: 9999px;
        }

        .badge-active {
          background: rgba(255, 255, 255, 0.2);
          color: #ffffff;
        }

        .orders-feed-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
        }

        .orders-count-tag {
          font-size: 13px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #71717a;
        }

        .order-card-detailed {
          background: #ffffff;
          border: 1px solid rgba(0, 0, 0, 0.08);
          border-radius: 14px;
          margin-bottom: 20px;
          overflow: hidden;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.02);
          transition: border-color 0.15s ease;
        }

        .order-card-detailed:hover {
          border-color: rgba(0, 0, 0, 0.16);
        }

        .order-card-header {
          background: #fafafa;
          padding: 14px 20px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.06);
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
        }

        .order-id-group {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .order-label {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: #71717a;
        }

        .order-num {
          font-size: 15px;
          font-weight: 800;
          font-family: monospace;
          color: #09090b;
        }

        .order-date {
          font-size: 12px;
          color: #71717a;
        }

        .order-header-right {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .order-total {
          font-size: 16px;
          font-weight: 800;
          color: #09090b;
        }

        .order-items-list {
          padding: 16px 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .order-item-row {
          display: flex;
          gap: 16px;
          align-items: flex-start;
        }

        .order-item-thumb {
          width: 56px;
          height: 56px;
          border-radius: 8px;
          object-fit: cover;
          background: #f4f4f5;
          border: 1px solid rgba(0, 0, 0, 0.06);
          flex-shrink: 0;
        }

        .order-item-info {
          flex: 1;
        }

        .order-item-info .item-title {
          font-size: 15px;
          font-weight: 700;
          color: #09090b;
          margin: 0 0 4px 0;
        }

        .item-specs {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 12px;
          color: #52525b;
          margin-bottom: 6px;
        }

        .spec-pill {
          background: #f4f4f5;
          padding: 2px 6px;
          border-radius: 4px;
        }

        .item-customization-box {
          background: #fcfcfc;
          border: 1px solid rgba(0, 0, 0, 0.06);
          border-left: 3px solid #09090b;
          padding: 8px 12px;
          border-radius: 6px;
          margin-top: 6px;
        }

        .custom-box-label {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.08em;
          color: #71717a;
          display: block;
          margin-bottom: 4px;
        }

        .custom-box-content {
          display: flex;
          flex-direction: column;
          gap: 2px;
          font-size: 12px;
          color: #27272a;
        }

        .item-pricing-breakdown {
          font-size: 11px;
          color: #71717a;
          margin-top: 4px;
        }

        .add-fee {
          margin-left: 4px;
          color: #0284c7;
        }

        .order-card-footer {
          background: #fafafa;
          padding: 12px 20px;
          border-top: 1px solid rgba(0, 0, 0, 0.06);
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
        }

        .shipping-address-snippet {
          font-size: 12px;
          color: #52525b;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }

        .awb-quick-tag {
          background: #e0f2fe;
          color: #0369a1;
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 11px;
          font-weight: 600;
        }

        .coupon-used-badge {
          background: #f0fdf4;
          color: #15803d;
          padding: 2px 6px;
          border-radius: 4px;
          font-weight: 700;
        }

        .order-actions-cluster {
          display: flex;
          gap: 8px;
        }

        .track-order-action-btn {
          background: #09090b !important;
          color: #ffffff !important;
          font-weight: 700;
        }

        /* Modal Styles */
        .tracking-modal-backdrop {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.5);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          z-index: 1000;
        }

        .tracking-modal-card {
          background: #ffffff;
          border-radius: 16px;
          max-width: 680px;
          width: 100%;
          max-height: 90vh;
          overflow-y: auto;
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.2);
          display: flex;
          flex-direction: column;
        }

        .modal-header {
          padding: 20px 24px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.08);
          display: flex;
          justify-content: space-between;
          align-items: center;
          position: sticky;
          top: 0;
          background: #ffffff;
          z-index: 2;
        }

        .modal-eyebrow {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.12em;
          color: #71717a;
          text-transform: uppercase;
        }

        .modal-header h3 {
          font-size: 20px;
          font-weight: 800;
          font-family: monospace;
          margin: 2px 0 0 0;
          color: #09090b;
        }

        .close-btn {
          background: none;
          border: none;
          font-size: 20px;
          color: #71717a;
          cursor: pointer;
          padding: 4px;
        }

        .modal-body {
          padding: 24px;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .modal-section-card {
          background: #fafafa;
          border: 1px solid rgba(0, 0, 0, 0.06);
          border-radius: 12px;
          padding: 16px;
        }

        .modal-section-title {
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #52525b;
          margin: 0 0 12px 0;
        }

        /* Custom Forge Live Queue Timeline */
        .timeline-card-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 14px;
        }

        .cf-queue-pill {
          background: #eff6ff;
          color: #2563eb;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          padding: 2px 8px;
          border-radius: 9999px;
        }

        .cf-stages-timeline {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .cf-timeline-node {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 8px 12px;
          border-radius: 8px;
          background: #ffffff;
          border: 1px solid rgba(0, 0, 0, 0.05);
        }

        .cf-timeline-node.node-done {
          border-color: #bbf7d0;
          background: #f0fdf4;
        }

        .cf-timeline-node.node-done .node-marker {
          background: #15803d;
          color: #ffffff;
        }

        .cf-timeline-node.node-current {
          border-color: #bfdbfe;
          background: #eff6ff;
          box-shadow: 0 2px 8px rgba(37, 99, 235, 0.1);
        }

        .cf-timeline-node.node-current .node-marker {
          background: #2563eb;
          color: #ffffff;
        }

        .cf-timeline-node.node-future {
          opacity: 0.6;
        }

        .node-marker {
          width: 24px;
          height: 24px;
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

        .node-details {
          display: flex;
          flex-direction: column;
        }

        .node-title {
          font-size: 13px;
          font-weight: 700;
          color: #09090b;
        }

        .node-desc {
          font-size: 11px;
          color: #71717a;
        }

        /* Courier Logistics Box */
        .courier-tracking-block {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .carrier-status-summary {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          color: #3f3f46;
          flex-wrap: wrap;
          gap: 8px;
        }

        .courier-val {
          color: #09090b;
          font-weight: 700;
        }

        .awb-track-container {
          background: #ffffff;
          border: 1px solid rgba(0, 0, 0, 0.08);
          border-radius: 8px;
          padding: 12px 14px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }

        .awb-info-group {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .awb-label {
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: #71717a;
          text-transform: uppercase;
        }

        .awb-code-row {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .awb-code {
          font-family: monospace;
          font-size: 15px;
          font-weight: 800;
          color: #09090b;
        }

        .copy-awb-btn {
          background: #f4f4f5;
          border: 1px solid rgba(0, 0, 0, 0.1);
          border-radius: 4px;
          padding: 2px 6px;
          font-size: 10px;
          font-weight: 700;
          cursor: pointer;
          color: #27272a;
        }

        .carrier-direct-link {
          background: #09090b !important;
          color: #ffffff !important;
          padding: 8px 14px;
          font-size: 12px;
          font-weight: 700;
          text-decoration: none;
        }

        .courier-pending-state {
          background: #fefce8;
          border: 1px solid #fef08a;
          padding: 12px 14px;
          border-radius: 8px;
        }

        .pending-badge {
          font-size: 10px;
          font-weight: 800;
          color: #854d0e;
          display: block;
          margin-bottom: 4px;
        }

        .courier-pending-state p {
          font-size: 12px;
          color: #713f12;
          margin: 0 0 8px 0;
          line-height: 1.4;
        }

        .courier-est-row {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
          color: #854d0e;
        }

        .processing-steps-row {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
          gap: 8px;
        }

        .process-step {
          background: #ffffff;
          border: 1px solid rgba(0, 0, 0, 0.06);
          border-radius: 8px;
          padding: 10px;
          text-align: center;
        }

        .process-step.step-done {
          background: #f0fdf4;
          border-color: #bbf7d0;
        }

        .process-step.step-done .step-marker {
          background: #15803d;
          color: #ffffff;
        }

        .process-step.step-active {
          background: #eff6ff;
          border-color: #bfdbfe;
        }

        .process-step.step-active .step-marker {
          background: #2563eb;
          color: #ffffff;
        }

        .step-marker {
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
          margin: 0 auto 6px auto;
        }

        .step-info strong {
          display: block;
          font-size: 11px;
          font-weight: 700;
          color: #18181b;
        }

        .step-info span {
          font-size: 10px;
          color: #71717a;
        }

        .modal-items-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .modal-item-row {
          display: flex;
          gap: 12px;
          align-items: flex-start;
          background: #ffffff;
          padding: 10px;
          border-radius: 8px;
          border: 1px solid rgba(0, 0, 0, 0.05);
        }

        .modal-item-thumb {
          width: 48px;
          height: 48px;
          border-radius: 6px;
          object-fit: cover;
          background: #f4f4f5;
        }

        .modal-item-details {
          flex: 1;
        }

        .item-name {
          font-size: 13px;
          font-weight: 700;
          color: #09090b;
        }

        .item-meta-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 11px;
          color: #71717a;
          margin-top: 2px;
        }

        .modal-custom-detail {
          background: #fcfcfc;
          border-left: 2px solid #09090b;
          padding: 6px 8px;
          font-size: 11px;
          margin-top: 6px;
        }

        .modal-custom-detail p {
          margin: 2px 0;
        }

        .custom-detail-title {
          font-size: 10px;
          font-weight: 800;
          color: #71717a;
          display: block;
        }

        .cost-breakdown-table {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .cost-row {
          display: flex;
          justify-content: space-between;
          font-size: 12px;
          color: #52525b;
        }

        .grand-total-row {
          border-top: 1px solid rgba(0, 0, 0, 0.08);
          padding-top: 8px;
          margin-top: 4px;
          font-size: 14px;
          color: #09090b;
        }

        .grand-total {
          font-weight: 800;
          font-size: 15px;
        }

        .shipping-address-detail p {
          margin: 2px 0;
          font-size: 12px;
          color: #3f3f46;
        }

        .modal-footer {
          padding: 16px 24px;
          border-top: 1px solid rgba(0, 0, 0, 0.08);
          display: flex;
          justify-content: flex-end;
          background: #ffffff;
          position: sticky;
          bottom: 0;
        }

        .payment-tag {
          font-size: 10px;
          font-weight: 800;
          text-transform: uppercase;
          padding: 2px 8px;
          border-radius: 4px;
        }

        .payment-paid {
          background: #f0fdf4;
          color: #15803d;
        }

        .payment-pending {
          background: #fefce8;
          color: #854d0e;
        }

        .payment-failed {
          background: #fef2f2;
          color: #b91c1c;
        }

        .status-tag {
          font-size: 10px;
          font-weight: 800;
          text-transform: uppercase;
          padding: 2px 8px;
          border-radius: 4px;
          background: #eff6ff;
          color: #1d4ed8;
        }

        .orders-loading-wrap, .orders-guest-state, .orders-empty-state {
          text-align: center;
          padding: 60px 20px;
          background: #ffffff;
          border-radius: 16px;
          border: 1px solid rgba(0, 0, 0, 0.08);
        }

        .orders-box-icon {
          font-size: 40px;
          margin-bottom: 12px;
        }

        .guest-action-row, .empty-actions-row {
          display: flex;
          gap: 12px;
          justify-content: center;
          margin-top: 20px;
        }

        .spinner {
          width: 32px;
          height: 32px;
          border: 3px solid rgba(0, 0, 0, 0.1);
          border-top-color: #09090b;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
          margin: 0 auto 16px auto;
        }
      ` }} />
    </div>
  );
}
