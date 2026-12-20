import React, { useState, useEffect } from 'react';
import {
  getLocalCart,
  updateCartQuantity,
  removeFromCart,
  getCartSummary,
  getBackendCart,
  syncCustomForgeCartPrices,
  isCustomerAuthenticated,
  getShippingPolicy,
  getCachedShippingPolicy,
  calculateShipping
} from '../../lib/api/cart';
import { onAuthStateChange } from '../../lib/firebase/client';
import { resolveImageUrl } from '../../lib/utils/media';
import { isCustomForgeOnly } from '../../config/launchMode';
import {
  getAppliedCoupon,
  saveAppliedCoupon,
  clearAppliedCoupon,
  validateCouponApi,
  calculateCouponDiscount,
  normalizeCoupon
} from '../../lib/api/coupons';

function getNameplateMaterialLabel(material) {
  if (material === 'MDF') return 'MFD Engraving (Wooden Board) (+₹49)';
  if (material === 'Plastic') return 'Precision Polymer (Plastic) (+₹29)';
  return 'Vinyl Sticker (FREE)';
}

function EmptyCartState({ title, description, primaryHref, primaryLabel, secondaryHref, secondaryLabel }) {
  return (
    <div className="cart-empty-shell">
      <div className="cart-empty-container">
        <div className="empty-cart-emblem" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#171820" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
        </div>
        <span className="empty-cart-kicker">THE MARSHANS EDITION</span>
        <h2 className="empty-cart-title">{title}</h2>
        <p className="empty-cart-desc">{description}</p>
        <div className="empty-cart-actions">
          <a href={primaryHref} className="empty-btn-primary">
            {primaryLabel}
          </a>
          {secondaryHref && secondaryLabel && (
            <a href={secondaryHref} className="empty-btn-secondary">
              {secondaryLabel}
            </a>
          )}
        </div>
      </div>
      <CartViewStyles />
    </div>
  );
}

export default function CartView() {
  const [items, setItems] = useState([]);
  const [shippingPolicy, setShippingPolicy] = useState(getCachedShippingPolicy());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState(getAppliedCoupon());
  const [promoCode, setPromoCode] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState('');

  const isLaunch = isCustomForgeOnly();

  useEffect(() => {
    setItems(getLocalCart());
    setIsAuthenticated(isCustomerAuthenticated());
    setAppliedCoupon(getAppliedCoupon());

    syncCustomForgeCartPrices().then((res) => {
      if (res && res.hasChanged) {
        setItems(res.items);
      }
    }).catch(() => {});

    getShippingPolicy(true).then((policy) => {
      if (policy) setShippingPolicy(policy);
    }).catch(console.error);

    const handlePolicyUpdate = (e) => {
      if (e.detail) setShippingPolicy(e.detail);
    };
    window.addEventListener('marshans:shipping-policy-updated', handlePolicyUpdate);

    const unsub = onAuthStateChange((user) => {
      setIsAuthenticated(Boolean(user));
      if (user) {
        getBackendCart().then((res) => {
          if (res && res.items) {
            setItems(res.items);
          }
        }).catch(console.error);
      }
    });

    const handleCouponUpdate = (e) => {
      setAppliedCoupon(e.detail ? normalizeCoupon(e.detail) : null);
    };
    window.addEventListener('marshans:coupon-updated', handleCouponUpdate);

    const handleUpdate = (e) => {
      setItems(e.detail?.items || getLocalCart());
    };
    window.addEventListener('marshans:cart-updated', handleUpdate);

    return () => {
      unsub();
      window.removeEventListener('marshans:cart-updated', handleUpdate);
      window.removeEventListener('marshans:shipping-policy-updated', handlePolicyUpdate);
      window.removeEventListener('marshans:coupon-updated', handleCouponUpdate);
    };
  }, []);

  const summary = getCartSummary(items, shippingPolicy);
  const shippingCalc = calculateShipping(summary.subtotal, shippingPolicy);
  const grossSubtotal = Math.max(0, Number(summary.subtotal) || 0);
  const couponDiscount = calculateCouponDiscount(appliedCoupon, grossSubtotal);
  const shippingFee = Math.max(0, Number(summary.shipping) || 0);
  const netMerchandise = Math.max(0, grossSubtotal - couponDiscount);
  const finalTotal = Math.max(0, netMerchandise + shippingFee);

  useEffect(() => {
    if (
      appliedCoupon &&
      Number(appliedCoupon.minOrderValueRupees) > 0 &&
      grossSubtotal > 0 &&
      grossSubtotal < appliedCoupon.minOrderValueRupees
    ) {
      const minVal = appliedCoupon.minOrderValueRupees;
      clearAppliedCoupon();
      setAppliedCoupon(null);
      setPromoError(`Coupon ${appliedCoupon.code} removed: minimum order of ₹${minVal.toLocaleString('en-IN')} required.`);
    }
  }, [grossSubtotal, appliedCoupon]);

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    setPromoError('');
    const code = promoCode.trim().toUpperCase();
    if (!code) {
      setPromoError('Please enter a coupon code.');
      return;
    }

    setPromoLoading(true);
    const result = await validateCouponApi(code, grossSubtotal);
    setPromoLoading(false);
    if (result.success && result.coupon) {
      setAppliedCoupon(result.coupon);
      saveAppliedCoupon(result.coupon);
      setPromoCode('');
      setPromoError('');
    } else {
      setPromoError(result.error || 'Invalid promotion code.');
    }
  };

  const handleRemovePromo = () => {
    setAppliedCoupon(null);
    clearAppliedCoupon();
    setPromoError('');
  };

  if (items.length === 0) {
    if (isLaunch) {
      return (
        <EmptyCartState
          title="YOUR BAG IS EMPTY"
          description="Your bespoke gallery vault currently has no reserved pieces. Explore our sculpted Lady Justice editions to configure yours."
          primaryHref="/product/lady-justice/"
          primaryLabel="Explore Lady Justice"
        />
      );
    }

    if (!isAuthenticated) {
      return (
        <EmptyCartState
          title="SIGN IN TO ACCESS YOUR BAG"
          description="Sign in to view your saved pieces, estimate courier serviceability, and continue to priority dispatch."
          primaryHref="/login?redirect=/cart"
          primaryLabel="Sign In to Continue"
          secondaryHref="/shop"
          secondaryLabel="Discover Artifacts"
        />
      );
    }

    return (
      <EmptyCartState
        title="YOUR BAG IS EMPTY"
        description="You haven't curated any sculpted pieces or bespoke editions into your shopping bag yet."
        primaryHref="/shop"
        primaryLabel="Explore Collection"
        secondaryHref="/product/lady-justice/"
        secondaryLabel="Discover Lady Justice"
      />
    );
  }

  return (
    <div className="cart-view-layout">
      {/* Left Column: Shipping Notice + Item Cards */}
      <div className="cart-items-column">
        <div className="shipping-estimate-card">
          {shippingPolicy.freeShippingEnabled && shippingPolicy.freeShippingThreshold > 0 ? (
            <>
              <div className="shipping-progress-text">
                {shippingCalc.isFreeShipping ? (
                  <span className="unlocked-msg"><strong>FREE PAN-INDIA DELIVERY UNLOCKED</strong></span>
                ) : (
                  <span>
                    Add <strong>₹{shippingCalc.amountNeededForFreeShipping.toLocaleString('en-IN')}</strong> more to unlock <strong>Free Delivery</strong>
                  </span>
                )}
              </div>
              <div className="shipping-bar-track">
                <div
                  className="shipping-bar-fill"
                  style={{
                    width: `${shippingCalc.progressPercent}%`,
                    backgroundColor: shippingCalc.isFreeShipping ? '#15803d' : '#5946D2'
                  }}
                />
              </div>
            </>
          ) : (
            <div className="shipping-progress-text">
              <span className="shipping-dot" aria-hidden="true" />
              {summary.shipping === 0 ? (
                <span className="unlocked-msg"><strong>FREE PAN-INDIA DELIVERY</strong></span>
              ) : (
                <span>
                  Shipping (Prepaid Estimate): <strong>₹{summary.shipping}</strong> across India
                  {Number(shippingPolicy?.codFee || 0) > 0 ? ` (+₹${shippingPolicy.codFee} for COD if eligible)` : ''}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="cart-items-feed">
          {items.map((item) => {
            const unitPrice = Math.max(0, Number(item.price) || 0);
            const qty = Math.max(1, Number(item.quantity) || 1);
            const lineTotal = unitPrice * qty;
            const detailHref = item.options?.is_custom_forge
              ? '/product/lady-justice/'
              : `/product/${encodeURIComponent(item.slug || item.productId)}/`;

            const optionChips = [];
            if (!item.options?.is_custom_forge) {
              if (item.color || item.options?.Color) optionChips.push(`Color: ${item.color || item.options?.Color}`);
              if (item.size || item.options?.Size) optionChips.push(`Size: ${item.size || item.options?.Size}`);
              if (item.material || item.options?.Material) optionChips.push(`Material: ${item.material || item.options?.Material}`);
              if (item.finishing || item.options?.Finish) optionChips.push(`Finish: ${item.finishing || item.options?.Finish}`);
            }

            return (
              <article key={item.id} className="cart-item-row">
                <a href={detailHref} className="item-thumb-link">
                  <img
                    src={resolveImageUrl(item.imageUrl)}
                    alt={item.name}
                    className="cart-item-img"
                  />
                </a>

                <div className="cart-item-main">
                  <div className="cart-item-headings">
                    <div className="cart-item-top-meta">
                      <span className="cart-item-cat">{item.categoryName || 'Artifact'}</span>
                      <span className="cart-unit-price-pill">Unit: ₹{unitPrice.toLocaleString('en-IN')}</span>
                    </div>

                    <a href={detailHref} className="cart-item-name-link">
                      <h3>{item.name}</h3>
                    </a>

                    {item.options?.is_custom_forge ? (
                      <div className="cf-cart-spec-box">
                        <span className="cf-spec-edition">
                          Edition: {item.options.size_label || '1 Foot'} ({item.options.height_mm ? `${item.options.height_mm}mm` : '305mm'})
                        </span>

                        {item.options.custom_mode_enabled ? (
                          <div className="cf-custom-mounted-badge">
                            <span className="cf-mount-tag">Personalized Nameplate</span>
                            <span className="cf-mount-line"><strong>Name:</strong> {item.options.custom_name}</span>
                            {item.options.custom_designation && item.options.custom_designation !== 'NIL' && (
                              <span className="cf-mount-line"><strong>Title:</strong> {item.options.custom_designation}</span>
                            )}
                            {item.options.custom_second_name && (
                              <span className="cf-mount-line">
                                <strong>Person 2:</strong> {item.options.custom_second_name}
                                {item.options.custom_second_designation && item.options.custom_second_designation !== 'NIL'
                                  ? ` (${item.options.custom_second_designation})`
                                  : ''}
                              </span>
                            )}
                            <span className="cf-mount-line">
                              <strong>Material:</strong> {getNameplateMaterialLabel(item.options.nameplate_material)}
                            </span>
                          </div>
                        ) : (
                          <div className="cf-custom-mounted-badge is-standard">
                            <span className="cf-standard-tag">Standard Edition (No Personalization)</span>
                            {item.options.nameplate_material === 'MDF' && (
                              <span className="cf-mount-line"><strong>Material:</strong> MFD Engraving (Wooden Board) (+₹49)</span>
                            )}
                          </div>
                        )}
                      </div>
                    ) : optionChips.length > 0 ? (
                      <div className="cart-item-options">
                        {optionChips.map((chip) => (
                          <span key={chip} className="spec-badge">{chip}</span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="cart-item-side">
                  <div className="cart-item-pricing">
                    <span className="line-total-label">Line Total</span>
                    <span className="line-total-price">₹{lineTotal.toLocaleString('en-IN')}</span>
                    <span className="each-price">
                      ₹{unitPrice.toLocaleString('en-IN')} × {qty}
                    </span>
                  </div>

                  <div className="cart-item-actions-row">
                    <div className="qty-stepper-small" role="group" aria-label={`Quantity for ${item.name}`}>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.id, -1, qty)}
                        disabled={qty <= 1}
                        className="qty-btn"
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <span className="qty-count" aria-live="polite">{qty}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.id, 1, qty)}
                        className="qty-btn"
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      className="remove-item-btn"
                      aria-label={`Remove ${item.name}`}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        <path d="M10 11v6" />
                        <path d="M14 11v6" />
                      </svg>
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Right Column: Sticky Luxury Order Summary */}
      <aside className="cart-summary-column" aria-label="Order summary">
        <div className="order-summary-box">
          <div className="summary-header">
            <span className="summary-kicker">VALUATION</span>
            <h3 className="summary-title">ORDER SUMMARY</h3>
          </div>

          <div className="summary-breakdown">
            <div className="summary-line">
              <span>Product Subtotal ({summary.itemCount} {summary.itemCount === 1 ? 'item' : 'items'})</span>
              <strong>₹{grossSubtotal.toLocaleString('en-IN')}</strong>
            </div>

            {appliedCoupon && couponDiscount > 0 && (
              <div className="summary-line promo-line">
                <div className="promo-applied-inline">
                  <span className="promo-code-chip">{appliedCoupon.code}</span>
                  <span>
                    {appliedCoupon.discountType === 'percent'
                      ? `Discount (${appliedCoupon.discountValue}%)`
                      : 'Discount'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="promo-inline-remove"
                    aria-label="Remove coupon"
                  >
                    Remove
                  </button>
                </div>
                <strong className="discount-val">−₹{couponDiscount.toLocaleString('en-IN')}</strong>
              </div>
            )}

            <div className="summary-line">
              <span>Shipping (Prepaid Estimate)</span>
              <strong>{shippingFee === 0 ? <span className="free-text">FREE</span> : `₹${shippingFee}`}</strong>
            </div>
          </div>

          <div className="summary-divider" />

          <div className="summary-total-row">
            <span className="total-label">Final Payable</span>
            <span className="total-val">₹{finalTotal.toLocaleString('en-IN')}</span>
          </div>
          <span className="summary-gst-note">Inclusive of all taxes & transit insurance</span>

          {appliedCoupon && couponDiscount > 0 && (
            <div className="coupon-savings-pill">
              You save <strong>₹{couponDiscount.toLocaleString('en-IN')}</strong> on this order
            </div>
          )}

          <div className="summary-cta-group">
            <a href="/checkout" className="checkout-action-btn">
              <span>Proceed to Checkout</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </a>

            <a href={isLaunch ? '/product/lady-justice/' : '/shop'} className="continue-shopping-btn">
              ← Continue Exploring
            </a>
          </div>

          {appliedCoupon ? (
            <div className="applied-coupon-banner">
              <div className="applied-coupon-info">
                <strong>{appliedCoupon.code}</strong>
                <span>
                  {appliedCoupon.discountType === 'percent'
                    ? `${appliedCoupon.discountValue}% OFF`
                    : `₹${appliedCoupon.discountRupees.toLocaleString('en-IN')} OFF`}
                </span>
              </div>
              <button type="button" onClick={handleRemovePromo} className="applied-coupon-remove">
                Remove
              </button>
            </div>
          ) : (
            <form onSubmit={handleApplyPromo} className="promo-form">
              <input
                type="text"
                placeholder="Promo code (e.g. MARS105)"
                value={promoCode}
                onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setPromoError(''); }}
                className="promo-input"
                disabled={promoLoading}
                autoComplete="off"
                spellCheck="false"
                aria-label="Promo code"
              />
              <button
                type="submit"
                className="promo-apply-btn"
                disabled={promoLoading || !promoCode.trim()}
              >
                {promoLoading ? 'Applying...' : 'Apply'}
              </button>
            </form>
          )}
          {promoError && <span className="promo-error-msg">{promoError}</span>}

          <div className="cart-trust-points">
            <div className="trust-point">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5946D2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>100% Secure Checkout with Razorpay / UPI</span>
            </div>
            <div className="trust-point">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5946D2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              </svg>
              <span>Crash-Resistant Triple-Wall Archival Packaging</span>
            </div>
            <div className="trust-point">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5946D2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
              <span>Direct Dispatches from Our Bangalore Studio</span>
            </div>
          </div>
        </div>
      </aside>

      <CartViewStyles />
    </div>
  );
}

function CartViewStyles() {
  return (
    <style dangerouslySetInnerHTML={{ __html: `
      .cart-view-layout {
        display: grid;
        grid-template-columns: minmax(0, 1.55fr) minmax(320px, 1fr);
        gap: 36px;
        align-items: start;
        font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
      }

      .cart-items-column {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 18px;
      }

      /* Empty State */
      .cart-empty-shell {
        display: flex;
        justify-content: center;
        padding: 12px 0 48px;
      }

      .cart-empty-container {
        width: 100%;
        max-width: 580px;
        text-align: center;
        padding: 52px 32px;
        background: #FFFFFF;
        border: 1px solid rgba(23, 24, 32, 0.08);
        border-radius: 26px;
        box-shadow: 0 20px 50px rgba(23, 24, 32, 0.06);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
      }

      .empty-cart-emblem {
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background: #F4F0E8;
        border: 1px solid #D8D1C6;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 4px;
      }

      .empty-cart-kicker {
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.16em;
        color: #5946D2;
        text-transform: uppercase;
      }

      .empty-cart-title {
        margin: 0;
        font-family: var(--font-display, 'Bebas Neue', sans-serif);
        font-size: 36px;
        font-weight: 400;
        letter-spacing: 0.03em;
        color: #171820;
        line-height: 1;
      }

      .empty-cart-desc {
        margin: 0 0 8px;
        font-size: 14.5px;
        line-height: 1.6;
        color: #545666;
        max-width: 42ch;
      }

      .empty-cart-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        justify-content: center;
        width: 100%;
        margin-top: 6px;
      }

      .empty-btn-primary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 14px 28px;
        border-radius: 9999px;
        background: #5946D2;
        color: #FFFFFF;
        text-decoration: none;
        font-size: 13px;
        font-weight: 800;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        box-shadow: 0 10px 24px rgba(89, 70, 210, 0.25);
        transition: transform 0.18s ease, background-color 0.18s ease;
      }

      .empty-btn-primary:hover {
        background: #4836B8;
        transform: translateY(-1px);
      }

      .empty-btn-secondary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 14px 26px;
        border-radius: 9999px;
        background: #F4F0E8;
        color: #171820;
        border: 1px solid #D8D1C6;
        text-decoration: none;
        font-size: 13px;
        font-weight: 700;
        transition: background-color 0.18s ease;
      }

      .empty-btn-secondary:hover {
        background: #EBE5DA;
      }

      /* Shipping Notice Card */
      .shipping-estimate-card {
        background: #FFFFFF;
        border: 1px solid rgba(23, 24, 32, 0.08);
        border-radius: 16px;
        padding: 14px 20px;
        box-shadow: 0 6px 20px rgba(23, 24, 32, 0.03);
      }

      .shipping-progress-text {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 13px;
        color: #3f3f46;
      }

      .shipping-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #5946D2;
        flex-shrink: 0;
      }

      .unlocked-msg {
        color: #15803d;
      }

      .shipping-bar-track {
        height: 6px;
        background: #EFECE5;
        border-radius: 99px;
        overflow: hidden;
        margin-top: 10px;
      }

      .shipping-bar-fill {
        height: 100%;
        transition: width 0.4s ease;
      }

      /* Cart Item Card */
      .cart-items-feed {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .cart-item-row {
        display: grid;
        grid-template-columns: 112px minmax(0, 1fr) auto;
        gap: 20px;
        align-items: center;
        background: #FFFFFF;
        border: 1px solid rgba(23, 24, 32, 0.08);
        border-radius: 22px;
        padding: 20px;
        box-shadow: 0 10px 30px rgba(23, 24, 32, 0.04);
      }

      .item-thumb-link {
        width: 112px;
        height: 112px;
        border-radius: 16px;
        background: #F4F0E8;
        border: 1px solid rgba(23, 24, 32, 0.06);
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 8px;
      }

      .cart-item-img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      .cart-item-main {
        min-width: 0;
      }

      .cart-item-headings {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .cart-item-top-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .cart-item-cat {
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.12em;
        color: #5946D2;
        text-transform: uppercase;
      }

      .cart-unit-price-pill {
        font-size: 11px;
        font-weight: 700;
        color: #545666;
        background: #F4F0E8;
        padding: 2px 8px;
        border-radius: 999px;
      }

      .cart-item-name-link {
        text-decoration: none;
        color: #171820;
      }

      .cart-item-name-link h3 {
        margin: 0;
        font-size: 16px;
        font-weight: 800;
        color: #171820;
        line-height: 1.3;
        letter-spacing: -0.01em;
      }

      .cf-cart-spec-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 2px;
      }

      .cf-spec-edition {
        display: inline-block;
        width: fit-content;
        font-size: 11.5px;
        font-weight: 700;
        color: #171820;
        background: #F4F0E8;
        border: 1px solid #D8D1C6;
        padding: 3px 10px;
        border-radius: 6px;
      }

      .cf-custom-mounted-badge {
        display: flex;
        flex-direction: column;
        gap: 3px;
        background: #F6F4FF;
        border: 1px solid rgba(89, 70, 210, 0.22);
        border-radius: 10px;
        padding: 8px 11px;
        font-size: 12px;
      }

      .cf-custom-mounted-badge.is-standard {
        background: #FBF9F5;
        border: 1px dashed #D8D1C6;
      }

      .cf-mount-tag {
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #5946D2;
      }

      .cf-standard-tag {
        font-size: 11px;
        font-weight: 600;
        color: #71717a;
      }

      .cf-mount-line {
        color: #27272a;
        line-height: 1.35;
      }

      .cart-item-options {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 2px;
      }

      .spec-badge {
        font-size: 11.5px;
        font-weight: 600;
        color: #3f3f46;
        background: #F4F0E8;
        padding: 3px 9px;
        border-radius: 6px;
      }

      /* Right Side Pricing & Stepper Controls beside item */
      .cart-item-side {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        justify-content: space-between;
        gap: 14px;
        padding-left: 16px;
        border-left: 1px solid rgba(23, 24, 32, 0.07);
        min-width: 158px;
      }

      .cart-item-pricing {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
      }

      .line-total-label {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #71717a;
      }

      .line-total-price {
        font-size: 20px;
        font-weight: 800;
        color: #171820;
        line-height: 1.1;
      }

      .each-price {
        font-size: 11px;
        font-weight: 600;
        color: #71717a;
      }

      .cart-item-actions-row {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
      }

      .qty-stepper-small {
        display: inline-flex;
        align-items: center;
        border: 1px solid #D8D1C6;
        border-radius: 9999px;
        height: 36px;
        background: #FBF9F5;
        padding: 0 4px;
        gap: 2px;
      }

      .qty-btn {
        background: transparent;
        border: none;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        font-size: 16px;
        font-weight: 700;
        color: #171820;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background-color 0.15s ease;
      }

      .qty-btn:hover:not(:disabled) {
        background: #FFFFFF;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
      }

      .qty-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }

      .qty-count {
        font-size: 13px;
        font-weight: 800;
        min-width: 24px;
        text-align: center;
        color: #171820;
      }

      .remove-item-btn {
        background: transparent;
        border: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12px;
        font-weight: 700;
        color: #71717a;
        cursor: pointer;
        padding: 4px 6px;
        border-radius: 6px;
        transition: color 0.15s ease, background-color 0.15s ease;
      }

      .remove-item-btn:hover {
        color: #dc2626;
        background: #fef2f2;
      }

      /* Sticky Order Summary */
      .cart-summary-column {
        position: sticky;
        top: 96px;
        min-width: 0;
      }

      .order-summary-box {
        background: #FFFFFF;
        border: 1px solid rgba(23, 24, 32, 0.09);
        border-radius: 24px;
        padding: 28px;
        box-shadow: 0 20px 50px rgba(23, 24, 32, 0.06);
      }

      .summary-header {
        margin-bottom: 20px;
      }

      .summary-kicker {
        display: block;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.16em;
        color: #5946D2;
        text-transform: uppercase;
        margin-bottom: 4px;
      }

      .summary-title {
        margin: 0;
        font-family: var(--font-display, 'Bebas Neue', sans-serif);
        font-size: 30px;
        font-weight: 400;
        letter-spacing: 0.03em;
        line-height: 1;
        color: #171820;
      }

      .summary-breakdown {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .summary-line {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        font-size: 14px;
        color: #545666;
      }

      .summary-line strong {
        color: #171820;
        font-weight: 700;
      }

      .free-text {
        color: #15803d;
        font-weight: 800;
      }

      .promo-applied-inline {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .promo-code-chip {
        font-family: monospace;
        font-size: 11px;
        font-weight: 800;
        color: #166534;
        background: #dcfce7;
        border: 1px solid #86efac;
        border-radius: 5px;
        padding: 1px 6px;
      }

      .promo-inline-remove {
        background: none;
        border: none;
        color: #dc2626;
        cursor: pointer;
        font-size: 11.5px;
        font-weight: 700;
        padding: 0;
        text-decoration: underline;
      }

      .discount-val {
        color: #15803d !important;
      }

      .summary-divider {
        height: 1px;
        background: #EFECE5;
        margin: 18px 0;
      }

      .summary-total-row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 12px;
        margin-bottom: 4px;
      }

      .total-label {
        display: block;
        font-size: 15px;
        font-weight: 800;
        color: #171820;
      }

      .summary-gst-note {
        display: block;
        font-size: 11.5px;
        color: #71717a;
        margin-bottom: 18px;
      }

      .total-val {
        font-size: 26px;
        font-weight: 800;
        color: #171820;
        line-height: 1.05;
      }

      .coupon-savings-pill {
        background: #f0fdf4;
        border: 1px solid #bbf7d0;
        border-radius: 10px;
        padding: 8px 12px;
        margin-bottom: 16px;
        font-size: 12px;
        color: #166534;
        text-align: center;
      }

      .summary-cta-group {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .checkout-action-btn {
        width: 100%;
        height: 52px;
        border-radius: 9999px;
        background: #5946D2;
        color: #FFFFFF;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        font-size: 13.5px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        box-shadow: 0 12px 26px rgba(89, 70, 210, 0.25);
        transition: transform 0.18s ease, background-color 0.18s ease;
      }

      .checkout-action-btn:hover {
        background: #4836B8;
        transform: translateY(-1px);
      }

      .continue-shopping-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 44px;
        border-radius: 9999px;
        background: #F4F0E8;
        border: 1px solid #D8D1C6;
        color: #171820;
        text-decoration: none;
        font-size: 12.5px;
        font-weight: 700;
        transition: background-color 0.15s ease;
      }

      .continue-shopping-btn:hover {
        background: #EBE5DA;
      }

      .applied-coupon-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: #f0fdf4;
        border: 1px solid #bbf7d0;
        border-radius: 12px;
        padding: 10px 14px;
        margin-top: 16px;
      }

      .applied-coupon-info {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        color: #15803d;
        font-weight: 600;
      }

      .applied-coupon-info strong {
        font-family: monospace;
        font-size: 13px;
        color: #166534;
      }

      .applied-coupon-remove {
        background: none;
        border: none;
        color: #dc2626;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }

      .promo-form {
        display: flex;
        gap: 8px;
        margin-top: 16px;
      }

      .promo-input {
        flex: 1;
        min-width: 0;
        height: 40px;
        padding: 0 14px;
        border: 1px solid #D8D1C6;
        border-radius: 9999px;
        font-size: 12.5px;
        text-transform: uppercase;
        background: #FBF9F5;
        color: #171820;
        font-family: inherit;
      }

      .promo-apply-btn {
        height: 40px;
        padding: 0 18px;
        border-radius: 9999px;
        border: 1px solid #171820;
        background: #FFFFFF;
        color: #171820;
        font-size: 12px;
        font-weight: 800;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        cursor: pointer;
        flex-shrink: 0;
      }

      .promo-apply-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .promo-error-msg {
        display: block;
        font-size: 12px;
        color: #dc2626;
        margin-top: 6px;
        font-weight: 600;
      }

      .cart-trust-points {
        border-top: 1px solid #EFECE5;
        margin-top: 20px;
        padding-top: 16px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .trust-point {
        display: flex;
        align-items: center;
        gap: 9px;
        font-size: 12px;
        color: #545666;
        font-weight: 500;
      }

      @media (max-width: 960px) {
        .cart-view-layout {
          grid-template-columns: 1fr;
          gap: 24px;
        }

        .cart-summary-column {
          position: static;
        }
      }

      @media (max-width: 768px) {
        .cart-item-row {
          grid-template-columns: 84px minmax(0, 1fr);
          gap: 14px;
          padding: 16px;
          align-items: start;
        }

        .item-thumb-link {
          width: 84px;
          height: 84px;
          border-radius: 12px;
        }

        .cart-item-side {
          grid-column: 1 / -1;
          flex-direction: row-reverse;
          align-items: center;
          justify-content: space-between;
          border-left: none;
          border-top: 1px solid #EFECE5;
          padding-left: 0;
          padding-top: 14px;
          min-width: 0;
        }

        .cart-item-pricing {
          align-items: flex-end;
        }

        .cart-item-actions-row {
          flex-direction: row;
          align-items: center;
          gap: 10px;
        }

        .order-summary-box {
          padding: 20px;
          border-radius: 20px;
        }

        .cart-empty-container {
          padding: 36px 22px;
          border-radius: 20px;
        }
      }
    `}} />
  );
}
