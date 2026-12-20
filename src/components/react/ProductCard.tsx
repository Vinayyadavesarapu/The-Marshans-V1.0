import React, { useState, useEffect } from 'react';
import { addToCart } from '../../lib/api/cart';
import type { Product } from '../../lib/api/products';
import { resolveImageUrl } from '../../lib/utils/media';
import { isItemInWishlist, toggleWishlistItem } from '../../lib/utils/wishlist';

export interface ProductCardProps {
  product: Product;
  className?: string;
  /** First-row listing cards load eagerly; everything else stays lazy */
  imageLoading?: 'lazy' | 'eager';
}

export default function ProductCard({ product, className = '', imageLoading = 'lazy' }: ProductCardProps) {
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  useEffect(() => {
    if (product?.id != null) {
      setIsWishlisted(isItemInWishlist(product.id) || (product.slug ? isItemInWishlist(product.slug) : false));
    }

    const handleWishlistEvent = () => {
      if (product?.id != null) {
        setIsWishlisted(isItemInWishlist(product.id) || (product.slug ? isItemInWishlist(product.slug) : false));
      }
    };

    window.addEventListener('marshans:wishlist-updated', handleWishlistEvent);
    return () => window.removeEventListener('marshans:wishlist-updated', handleWishlistEvent);
  }, [product?.id, product?.slug]);

  const isOutOfStock = typeof product.stock === 'number' && product.stock <= 0;

  // Quick Add to Cart Handler
  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (adding || isOutOfStock) return;

    if (!product.price || product.price <= 0 || !product.id) {
      if (typeof window !== 'undefined') {
        window.location.href = productHref;
      }
      return;
    }

    setAdding(true);
    const res = await addToCart({
      productId: product.id,
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      price: product.price,
      quantity: 1,
      imageUrl: resolveImageUrl(product.primary_image_url || product.images?.[0]?.image_url),
      categoryName: product.category_name,
      material: product.materials?.[0]?.name,
      finishing: product.finishing_options?.[0]?.name
    });

    setAdding(false);

    if (res?.requiresLogin) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('marshans:auth-error', {
          detail: {
            message: 'Please sign in to add collectibles to your shopping bag.',
            redirect: window.location.pathname
          }
        }));
      }
      setShowLoginModal(true);
      return;
    }

    if (!res?.success) {
      console.warn('Add to cart failed:', res?.error);
      return;
    }

    setAdded(true);
    setTimeout(() => setAdded(false), 2200);
  };

  // Safe Wishlist Toggle
  const handleWishlistToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (product?.id != null) {
      const next = toggleWishlistItem(product.id);
      setIsWishlisted(next);
    } else {
      setIsWishlisted((prev) => !prev);
    }
  };

  // Format category badge text (spaced uppercase, e.g. L U M O)
  const formatBadgeText = (catName?: string) => {
    if (!catName) return 'M A R S H A N';
    return catName.split(' ')[0].toUpperCase();
  };

  // Format subtitle (e.g. C O L L E C T I B L E   S T A T U E)
  // Spaced-capital look comes from CSS letter-spacing, so words stay words (no collapsed gaps; readable by screen readers)
  const formatSubtitle = () => {
    const name = product.category_name?.toLowerCase() || '';
    if (name.includes('lumo')) return 'Ambient Illumination';
    if (name.includes('fandom')) return 'Collectible Statue';
    if (name.includes('mini')) return 'Pocket Diorama';
    if (name.includes('utility')) return 'Modular Desk Gear';
    if (name.includes('darshanam')) return 'Sacred Geometry';
    if (name.includes('custom')) return 'Custom Forge Artifact';
    return product.category_name || '3D Printed Artifact';
  };

  const imageUrl = resolveImageUrl(
    product.primary_image_url || product.images?.[0]?.image_url,
    '/assets/placeholders/product-placeholder.svg'
  );

  const productHref = `/product/${encodeURIComponent(product.slug || String(product.id))}/`;

  return (
    <article className={`marshans-product-card-wrap ${className}`}>
      {/* TOP: Image & Status Badges */}
      <div className="marshans-image-stage">
        <a href={productHref} className="marshans-image-link" aria-label={product.name} tabIndex={-1}>
          <img
            src={imageUrl}
            alt={product.name}
            width={600}
            height={630}
            loading={imageLoading}
            decoding="async"
            className="marshans-product-img"
          />
        </a>

        {/* Top-Left Category Badge */}
        <div className="marshans-badge-pill" aria-label={`Category: ${product.category_name}`}>
          {formatBadgeText(product.category_name)}
        </div>

        {/* Top-Right Wishlist Button */}
        <button
          type="button"
          className={`marshans-wishlist-btn ${isWishlisted ? 'is-active' : ''}`}
          onClick={handleWishlistToggle}
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill={isWishlisted ? '#e11d48' : 'none'}
            stroke={isWishlisted ? '#e11d48' : '#09090b'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
      </div>

      {/* BOTTOM: Information Panel */}
      <div className="marshans-info-panel">
        <div className="marshans-title-group">
          <h3 className="marshans-product-title">
            <a href={productHref} className="marshans-title-link">
              {product.name}
            </a>
          </h3>
          <span className="marshans-product-subtitle">{formatSubtitle()}</span>
        </div>

        <div className="marshans-bottom-row">
          {/* Price */}
          <div className="marshans-pricing-group">
            <div className="marshans-price-display">
              {product.price && product.price > 0 ? (
                <>
                  <span className="marshans-current-price">₹{Number(product.price).toLocaleString('en-IN')}</span>
                  {product.compare_at_price && product.compare_at_price > product.price && (
                    <span className="marshans-compare-price">₹{Number(product.compare_at_price).toLocaleString('en-IN')}</span>
                  )}
                </>
              ) : (
                <span className="marshans-current-price" style={{ fontSize: '12px', fontWeight: 700, color: '#526056', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Made to Order
                </span>
              )}
            </div>
          </div>

          {/* Glowing Circular Cart Button */}
          <button
            type="button"
            className={`marshans-cart-action-btn ${added ? 'is-added' : ''} ${isOutOfStock ? 'is-out-of-stock' : ''}`}
            onClick={handleAddToCart}
            disabled={isOutOfStock}
            aria-label={isOutOfStock ? `${product.name} is out of stock` : `Add ${product.name} to cart`}
          >
            {added ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="9" cy="21" r="1.5" />
                <circle cx="20" cy="21" r="1.5" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Login Required Modal */}
      {showLoginModal && (
        <div
          className="login-modal-backdrop"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setShowLoginModal(false);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div className="login-modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="login-modal-close"
              onClick={() => setShowLoginModal(false)}
              aria-label="Close"
            >
              ✕
            </button>
            <div className="login-modal-badge">COLLECTOR ACCESS REQUIRED</div>
            <h3 className="login-modal-title">Sign In to Continue</h3>
            <p className="login-modal-desc">
              Please sign in to add collectibles to your shopping bag and proceed with priority fulfillment.
            </p>
            <div className="login-modal-actions">
              <a
                href={`/login?redirect=${encodeURIComponent(typeof window !== 'undefined' ? window.location.pathname : `/product/${product.slug}`)}`}
                className="btn-modal-primary"
              >
                Login to Continue
              </a>
              <button
                type="button"
                className="btn-modal-secondary"
                onClick={() => setShowLoginModal(false)}
              >
                Continue Browsing
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .marshans-product-card-wrap {
          position: relative;
          width: 100%;
          background: var(--glass-surface-card);
          border-radius: 24px;
          overflow: hidden;
          border: var(--glass-rim);
          box-shadow: var(--glass-shadow-card);
          transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.28s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.28s ease;
          box-sizing: border-box;
        }

        .marshans-product-card-wrap:hover {
          transform: translateY(-5px);
          box-shadow: var(--glass-shadow-hover);
          border-color: rgba(255, 255, 255, 0.96);
        }

        .marshans-image-link {
          display: block;
          width: 100%;
          height: 100%;
          text-decoration: none;
        }

        .marshans-title-link {
          color: inherit;
          text-decoration: none;
        }

        .marshans-title-link:hover {
          text-decoration: underline;
        }

        .marshans-image-link:focus-visible,
        .marshans-title-link:focus-visible {
          outline: none;
        }

        .marshans-product-card-wrap:focus-within:has(.marshans-title-link:focus-visible),
        .marshans-product-card-wrap:focus-within:has(.marshans-image-link:focus-visible) {
          box-shadow: 0 0 0 3px #09090b, 0 22px 48px -12px rgba(0, 0, 0, 0.12);
        }

        .marshans-wishlist-btn:focus-visible,
        .marshans-cart-action-btn:focus-visible {
          outline: 2px solid #09090b;
          outline-offset: 3px;
        }

        /* Top Image Stage: whole product visible (no cropping) on white, ratio reserved against layout shift */
        .marshans-image-stage {
          position: relative;
          width: 100%;
          aspect-ratio: 1 / 1.05;
          background: #ffffff;
          overflow: hidden;
        }

        .marshans-product-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          padding: 6%;
          box-sizing: border-box;
          object-position: center;
          display: block;
          transition: transform 0.45s ease;
        }

        .marshans-product-card-wrap:hover .marshans-product-img {
          transform: scale(1.04);
        }

        /* Category Badge (Pill) */
        .marshans-badge-pill {
          white-space: nowrap;
          position: absolute;
          top: 16px;
          left: 16px;
          background: #ffffff;
          padding: 8px 18px;
          border-radius: 9999px;
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.42em;
          text-transform: uppercase;
          color: #09090b;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.09);
          z-index: 3;
          pointer-events: none;
        }

        /* Wishlist Circular Button */
        .marshans-wishlist-btn {
          position: absolute;
          top: 16px;
          right: 16px;
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: #ffffff;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.09);
          cursor: pointer;
          z-index: 4;
          transition: transform 0.2s ease, background-color 0.2s ease;
        }

        .marshans-wishlist-btn:hover {
          transform: scale(1.08);
          background: #fcfcfc;
        }

        /* Bottom Info Panel */
        .marshans-info-panel {
          position: relative;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, #F4F0E8 100%);
          border-top: 1px solid rgba(216, 209, 198, 0.7);
          border-top-left-radius: 20px;
          border-top-right-radius: 20px;
          margin-top: -14px;
          z-index: 2;
          padding: 20px 18px 18px 18px;
          display: flex;
          flex-direction: column;
          flex-grow: 1;
          justify-content: space-between;
          gap: 14px;
          box-sizing: border-box;
        }

        .marshans-title-group {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .marshans-product-title {
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 20px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          color: #171820;
          line-height: 1.25;
          margin: 0;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }

        .marshans-product-subtitle {
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.4em;
          text-transform: uppercase;
          color: #545666;
        }

        .marshans-bottom-row {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 10px;
          margin-top: auto;
          min-width: 0;
        }

        .marshans-pricing-group {
          display: flex;
          flex-direction: column;
          min-width: 0;
          flex: 1;
        }

        .marshans-price-display {
          display: flex;
          align-items: baseline;
          flex-wrap: wrap;
          gap: 6px;
        }

        .marshans-current-price {
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 23px;
          font-weight: 800;
          color: #09090b;
          letter-spacing: -0.01em;
          line-height: 1;
        }

        .marshans-compare-price {
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 500;
          color: #a1a1aa;
          text-decoration: line-through;
        }

        /* Tactile Circular Cart Button */
        .marshans-cart-action-btn {
          width: 52px;
          height: 52px;
          border-radius: 50%;
          background: var(--cc-btn-primary-bg);
          border: 1px solid rgba(255, 255, 255, 0.24);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          box-shadow: var(--cc-btn-primary-shadow);
          transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease, background 0.2s ease;
        }

        .marshans-cart-action-btn:hover {
          transform: scale(1.06);
          background: var(--cc-btn-primary-hover);
          box-shadow:
            0 12px 26px -6px rgba(89, 70, 210, 0.6),
            inset 0 1px 0 rgba(255, 255, 255, 0.28);
        }

        .marshans-cart-action-btn:active:not(:disabled) {
          transform: scale(0.96);
          box-shadow:
            0 3px 8px -2px rgba(89, 70, 210, 0.4),
            inset 0 2px 5px rgba(23, 24, 32, 0.3);
        }

        .marshans-cart-action-btn.is-added {
          background: #15803d;
          box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.36), 0 8px 20px -4px rgba(21, 128, 61, 0.42);
          transform: scale(1.04);
        }

        .marshans-cart-action-btn:disabled,
        .marshans-cart-action-btn.is-out-of-stock {
          opacity: 0.45;
          cursor: not-allowed;
          box-shadow: none;
          transform: none;
        }

        @media (max-width: 480px) {
          .marshans-product-card-wrap {
            border-radius: 20px;
          }
          .marshans-badge-pill {
            top: 10px;
            left: 10px;
            padding: 5px 10px;
            font-size: 9px;
            letter-spacing: 0.22em;
          }
          .marshans-wishlist-btn {
            top: 10px;
            right: 10px;
            width: 34px;
            height: 34px;
          }
          .marshans-info-panel {
            padding: 12px 10px 10px 10px;
            border-top-left-radius: 16px;
            border-top-right-radius: 16px;
            gap: 8px;
          }
          .marshans-product-title {
            font-size: 13.5px;
            letter-spacing: 0.06em;
          }
          .marshans-product-subtitle {
            font-size: 8.5px;
            letter-spacing: 0.14em;
          }
          .marshans-bottom-row {
            gap: 6px;
          }
          .marshans-price-display {
            gap: 2px 5px;
          }
          .marshans-current-price {
            font-size: 16px;
          }
          .marshans-compare-price {
            font-size: 11px;
          }
          .marshans-cart-action-btn {
            width: 38px;
            height: 38px;
          }
        }

        .login-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(20, 37, 26, 0.42);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          z-index: 9999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          animation: modalFadeIn 0.2s ease-out;
        }

        .login-modal-card {
          position: relative;
          background: var(--glass-surface-elevated);
          backdrop-filter: var(--glass-blur-lg);
          -webkit-backdrop-filter: var(--glass-blur-lg);
          border: var(--glass-rim);
          border-radius: 24px;
          padding: 36px 32px;
          max-width: 440px;
          width: 100%;
          text-align: center;
          box-shadow: var(--glass-shadow);
          animation: modalScaleUp 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .login-modal-close {
          position: absolute;
          top: 14px;
          right: 14px;
          background: transparent;
          border: none;
          font-size: 16px;
          color: #71717a;
          cursor: pointer;
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          transition: background-color 0.15s ease;
        }

        .login-modal-close:hover {
          background: #f4f4f5;
          color: #09090b;
        }

        .login-modal-badge {
          display: inline-block;
          font-family: var(--font-display, "Bebas Neue", sans-serif);
          font-size: 13px;
          letter-spacing: 0.12em;
          color: #71717a;
          margin-bottom: 12px;
        }

        .login-modal-title {
          font-family: var(--font-display, "Bebas Neue", sans-serif);
          font-size: 32px;
          line-height: 1.1;
          color: #09090b;
          margin: 0 0 12px 0;
          letter-spacing: 0.02em;
        }

        .login-modal-desc {
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 14px;
          line-height: 1.5;
          color: #52525b;
          margin: 0 0 24px 0;
        }

        .login-modal-actions {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .btn-modal-primary {
          display: block;
          width: 100%;
          background: #09090b;
          color: #ffffff;
          padding: 14px 20px;
          border-radius: 4px;
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          text-decoration: none;
          text-align: center;
          transition: background-color 0.2s ease;
          box-sizing: border-box;
        }

        .btn-modal-primary:hover {
          background: #27272a;
        }

        .btn-modal-secondary {
          background: transparent;
          border: 1px solid #e4e4e7;
          color: #71717a;
          padding: 12px 20px;
          border-radius: 4px;
          font-family: var(--font-sans, -apple-system, sans-serif);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .btn-modal-secondary:hover {
          background: #f4f4f5;
          color: #09090b;
        }

        @keyframes modalFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes modalScaleUp {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </article>
  );
}
