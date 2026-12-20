import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getProducts, type Product } from '../../lib/api/products';
import { addToCart } from '../../lib/api/cart';
import { resolveImageUrl, DEFAULT_PRODUCT_PLACEHOLDER } from '../../lib/utils/media';

/**
 * THE MARSHANS — Homepage editorial showcase (3D Depth Carousel)
 *
 * Real Store 2 products only. Products flagged `featured` in Admin are shown as "Featured"; otherwise the newest
 * products are shown as "New Arrivals" (no invented rankings, ratings or popularity). Best sellers have their own
 * section (HomeBestSellers) driven by the separate `is_best_seller` flag.
 * Strict maximum capacity: 6 products at the showcase display layer without altering API calls.
 */

export const MAX_SHOWCASE_ITEMS = 6;
export const SHOWCASE_AUTOPLAY_MS = 3000;
const MAX_ITEMS = MAX_SHOWCASE_ITEMS;

// End stops are deep enough that, with the card's lower scrim, white card text meets WCAG AA (≥ 4.5:1) everywhere.
const CATEGORY_PALETTES: Record<string, { a: string; b: string }> = {
  lumo: { a: '#7cc8f5', b: '#1f4fc0' },
  'fandom-tribe': { a: '#c7b6fb', b: '#5a2fc2' },
  minitales: { a: '#f7b2cf', b: '#b01f5e' },
  'utility-co': { a: '#9be3ae', b: '#14633a' },
  darshanam: { a: '#fcd27a', b: '#ad3f0a' },
  'custom-3d': { a: '#d9d9de', b: '#4b4b55' },
  'custom-forge': { a: '#d9d9de', b: '#4b4b55' }
};
const DEFAULT_PALETTE = { a: '#d8d2c8', b: '#4a443b' };

// Per-slot choreography (cycled): float period (s), float amplitude (px), resting tilt (deg), phase delay (s),
// light-sweep delay (s). Deliberately irregular so the cards never move in unison.
const CHOREO = [
  { dur: 6.4, amp: 14, tilt: -1.6, delay: 0, sweep: 2.2 },
  { dur: 5.1, amp: 9, tilt: 2.1, delay: 0.9, sweep: 5.4 },
  { dur: 7.3, amp: 11, tilt: -2.4, delay: 0.35, sweep: 3.6 },
  { dur: 4.7, amp: 7, tilt: 1.3, delay: 1.5, sweep: 6.8 },
  { dur: 6.9, amp: 12, tilt: -1.1, delay: 0.6, sweep: 4.3 },
  { dur: 5.8, amp: 10, tilt: 1.7, delay: 1.1, sweep: 7.5 }
];

type CartState = 'idle' | 'adding' | 'added' | 'error';

export function pickShowcase(products: Product[]): { mode: 'featured' | 'new'; items: Product[] } {
  if (!Array.isArray(products) || products.length === 0) return { mode: 'new', items: [] };
  const featured = products.filter((p) => p.featured);
  if (featured.length > 0) return { mode: 'featured', items: featured.slice(0, MAX_ITEMS) };
  return { mode: 'new', items: products.slice(0, MAX_ITEMS) };
}

/** Signed shortest offset around the active center card for circular 3D coverflow symmetry. */
export function getCoverflowOffset(rank: number, activeIndex: number, count: number): number {
  if (count <= 1) return 0;
  let offset = ((rank - activeIndex) % count + count) % count;
  if (offset > count / 2) offset -= count;
  return offset;
}

/** Desktop order: lead product in the centre, the rest alternating left/right outward. */
export function desktopOrder(count: number): number[] {
  const slots: number[] = [0];
  for (let rank = 1; rank < count; rank++) {
    if (rank % 2 === 1) slots.unshift(rank);
    else slots.push(rank);
  }
  const order: number[] = [];
  slots.forEach((rank, position) => { order[rank] = position + 1; });
  return order;
}

const formatPrice = (rupees: number) => `₹${Number(rupees || 0).toLocaleString('en-IN')}`;
const productHref = (p: Product) => `/product/${encodeURIComponent(p.slug || String(p.id))}/`;

export interface HomeShowcaseProps {
  initialProducts?: Product[];
}

export default function HomeShowcase({ initialProducts = [] }: HomeShowcaseProps) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [armed, setArmed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [interactionTick, setInteractionTick] = useState(0);
  const [cartState, setCartState] = useState<Record<number, CartState>>({});
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const sectionRef = useRef<HTMLElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const prevActiveRef = useRef(0);
  const dragStartRef = useRef<{ x: number; y: number; active: boolean; moved: boolean; pointerId: number | null }>({
    x: 0,
    y: 0,
    active: false,
    moved: false,
    pointerId: null
  });
  const suppressClickUntilRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const wheelLockUntilRef = useRef(0);

  // Live Store 2 data replaces build-time data whenever the API answers
  useEffect(() => {
    let active = true;
    getProducts({ limit: 50 }).then((res) => {
      if (active && res.ok) setProducts(res.products);
    });
    return () => { active = false; };
  }, []);

  // Reveal choreography: only "arm" (hide) the cards if the section is still below the fold, so content that is
  // already on screen never flashes out, and server-rendered markup stays visible without JavaScript.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || el.getBoundingClientRect().top < window.innerHeight * 0.9) {
      setVisible(true);
      return;
    }
    setArmed(true);
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        io.disconnect();
      }
    }, { rootMargin: '0px' }); // reveal as soon as the carousel enters the viewport
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const { mode, items } = useMemo(() => pickShowcase(products), [products]);
  const count = items.length;
  const safeActive = count > 0 ? ((activeIndex % count) + count) % count : 0;
  const prevActive = count > 0 ? ((prevActiveRef.current % count) + count) % count : 0;

  useEffect(() => {
    if (activeIndex >= count && count > 0) setActiveIndex(0);
  }, [count, activeIndex]);

  useEffect(() => {
    prevActiveRef.current = safeActive;
  }, [safeActive]);

  // Single managed 3000ms autoplay interval on desktop 3D Coverflow: restarts after manual interaction,
  // pauses during drags, hidden tabs, and prefers-reduced-motion, and cleans up on unmount/rerender.
  useEffect(() => {
    if (typeof window === 'undefined' || count <= 1 || isDragging) return;
    const desktopQuery = window.matchMedia('(min-width: 1024px)');
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timerId: number | null = null;

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const startFreshTimer = () => {
      clearTimer();
      if (document.hidden || reducedQuery.matches || !desktopQuery.matches) return;
      timerId = window.setInterval(() => {
        setActiveIndex((cur) => (cur + 1) % count);
      }, SHOWCASE_AUTOPLAY_MS);
    };

    startFreshTimer();

    const handleVisibility = () => {
      if (document.hidden) clearTimer();
      else startFreshTimer();
    };
    const handlePolicyChange = () => startFreshTimer();

    document.addEventListener('visibilitychange', handleVisibility);
    reducedQuery.addEventListener('change', handlePolicyChange);
    desktopQuery.addEventListener('change', handlePolicyChange);

    return () => {
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedQuery.removeEventListener('change', handlePolicyChange);
      desktopQuery.removeEventListener('change', handlePolicyChange);
    };
  }, [count, interactionTick, isDragging]);

  if (count === 0) return null;

  const bumpInteraction = () => setInteractionTick((t) => t + 1);

  const stepBy = (delta: number) => {
    if (count <= 1) return;
    bumpInteraction();
    setActiveIndex((cur) => ((cur + delta) % count + count) % count);
  };

  const focusCenterIndex = (idx: number) => {
    if (idx < 0 || idx >= count) return;
    bumpInteraction();
    setActiveIndex(idx);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      active: true,
      moved: false,
      pointerId: e.pointerId
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (!ds.active) return;
    const dx = e.clientX - ds.x;
    const dy = e.clientY - ds.y;
    if (!ds.moved && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy)) {
      ds.moved = true;
      try {
        rowRef.current?.setPointerCapture?.(e.pointerId);
      } catch {}
    }
    if (ds.moved) {
      setDragX(Math.max(-130, Math.min(130, dx * 0.45)));
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (!ds.active) return;
    const dx = e.clientX - ds.x;
    const dy = e.clientY - ds.y;
    const didMove = ds.moved;
    ds.active = false;
    ds.moved = false;
    setIsDragging(false);
    setDragX(0);
    try {
      if (ds.pointerId !== null) rowRef.current?.releasePointerCapture?.(ds.pointerId);
    } catch {}
    if (didMove && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
      suppressClickUntilRef.current = Date.now() + 250;
      stepBy(dx < 0 ? 1 : -1);
    } else if (didMove) {
      suppressClickUntilRef.current = Date.now() + 200;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    if (count <= 1) return;
    // Respond only to deliberate horizontal trackpad swipes; never block vertical scrolling
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2 || Math.abs(e.deltaX) < 10) return;
    e.preventDefault();
    const now = Date.now();
    if (now < wheelLockUntilRef.current) return;
    wheelAccumRef.current += e.deltaX;
    if (Math.abs(wheelAccumRef.current) >= 34) {
      stepBy(wheelAccumRef.current > 0 ? 1 : -1);
      wheelAccumRef.current = 0;
      wheelLockUntilRef.current = now + 420;
    }
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBy(-1);
    }
  };

  const handleAdd = async (product: Product) => {
    if (cartState[product.id] === 'adding') return;
    setCartState((s) => ({ ...s, [product.id]: 'adding' }));
    const res = await addToCart({
      productId: product.id,
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      price: product.price,
      quantity: 1,
      imageUrl: resolveImageUrl(product.primary_image_url || product.images?.[0]?.image_url),
      material: product.materials?.[0]?.name,
      finishing: product.finishing_options?.[0]?.name
    });
    if (res?.requiresLogin) {
      // addToCart has stored the pending item; the existing login flow adds it after sign-in
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    setCartState((s) => ({ ...s, [product.id]: res?.success ? 'added' : 'error' }));
    setTimeout(() => setCartState((s) => ({ ...s, [product.id]: 'idle' })), 2400);
  };

  const title = mode === 'featured' ? 'Featured' : 'New Arrivals';

  return (
    <section
      ref={sectionRef}
      id="home-showcase"
      className={`mh-show ${armed ? 'is-armed' : ''} ${visible ? 'is-visible' : ''}`}
      aria-labelledby="home-showcase-title"
    >
      <span className="mh-show__backword" aria-hidden="true">{mode === 'featured' ? 'FEATURED' : 'NEW ARRIVALS'}</span>

      <div className="mh-show__inner">
        <header className="mh-show__head">
          <div className="mh-show__head-row">
            <div className="mh-show__tabs">
              <h2 id="home-showcase-title" className="mh-show__title">{title}</h2>
              <a href="/shop" className="mh-show__tab-link">Shop all</a>
            </div>
            {count > 1 && (
              <div className="mh-show__controls" aria-label="New Arrivals carousel controls">
                <button
                  type="button"
                  className="mh-show__nav-btn"
                  onClick={() => stepBy(-1)}
                  aria-label="Previous product"
                  data-showcase-prev
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
                </button>
                <span className="mh-show__counter" aria-live="polite">
                  {String(safeActive + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  className="mh-show__nav-btn"
                  onClick={() => stepBy(1)}
                  aria-label="Next product"
                  data-showcase-next
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
                </button>
              </div>
            )}
          </div>
          <p className="mh-show__sub">
            {mode === 'featured'
              ? 'Pieces our studio is spotlighting right now.'
              : 'The latest artifacts to leave our print studio.'}
          </p>
        </header>

        <div
          ref={rowRef}
          className={`mh-show__row ${isDragging ? 'is-dragging' : ''}`}
          role="list"
          style={{ '--drag-x': `${dragX}px` } as React.CSSProperties}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onWheel={handleWheel}
          onKeyDown={handleStageKeyDown}
        >
          {items.map((product, rank) => {
            const choreo = CHOREO[rank % CHOREO.length];
            const palette = CATEGORY_PALETTES[product.category_slug] || DEFAULT_PALETTE;
            const offset = getCoverflowOffset(rank, safeActive, count);
            const prevOffset = getCoverflowOffset(rank, prevActive, count);
            const isCenter = offset === 0;
            const isWrapping = count >= 4 && Math.abs(offset - prevOffset) > Math.floor(count / 2);
            const absOffset = Math.abs(offset);
            const state = cartState[product.id] || 'idle';
            const src = failedImages[product.id]
              ? DEFAULT_PRODUCT_PLACEHOLDER
              : resolveImageUrl(product.primary_image_url || product.images?.[0]?.image_url);
            const style = {
              '--offset': offset,
              '--o-mob': rank + 1,
              '--card-a': palette.a,
              '--card-b': palette.b,
              '--float-dur': `${choreo.dur}s`,
              '--float-amp': `${choreo.amp}px`,
              '--tilt': `${choreo.tilt}deg`,
              '--phase': `${choreo.delay}s`,
              '--sweep-delay': `${choreo.sweep}s`,
              '--enter-delay': `${rank * 80}ms`
            } as React.CSSProperties;

            const handleCardClick = (e: React.MouseEvent<HTMLElement>) => {
              if (Date.now() < suppressClickUntilRef.current) {
                e.preventDefault();
                return;
              }
              if ((e.target as HTMLElement)?.closest('.mh-card__cart')) return;
              if (typeof window !== 'undefined' && window.innerWidth >= 1024 && !isCenter) {
                e.preventDefault();
                focusCenterIndex(rank);
              }
            };

            return (
              <article
                key={product.id}
                role="listitem"
                data-showcase-card
                data-rank={rank}
                data-offset={offset}
                data-depth={Math.min(3, absOffset)}
                onClick={handleCardClick}
                className={`mh-card ${isCenter ? 'is-featured' : ''} ${rank === 0 ? 'is-lead' : ''} ${isWrapping ? 'is-wrapping' : ''}`}
                style={style}
              >
                <a className="mh-card__media" href={productHref(product)} tabIndex={-1} aria-hidden="true">
                  <span className="mh-card__pedestal" />
                  <span className="mh-card__shadow" />
                  <span className="mh-card__window">
                    <img
                      src={src}
                      alt=""
                      width={600}
                      height={600}
                      draggable={false}
                      loading="eager"
                      decoding="async"
                      onError={() => setFailedImages((f) => ({ ...f, [product.id]: true }))}
                    />
                    <span className="mh-card__sweep" />
                  </span>
                </a>

                <div className="mh-card__body">
                  <span className="mh-card__eyebrow">{product.category_name}</span>
                  <h3 className="mh-card__name">
                    <a href={productHref(product)}>{product.name}</a>
                  </h3>
                  <div className="mh-card__foot">
                    <span className="mh-card__price">
                      {formatPrice(product.price)}
                      {product.compare_at_price && product.compare_at_price > product.price && (
                        <s className="mh-card__compare">{formatPrice(product.compare_at_price)}</s>
                      )}
                    </span>
                    <button
                      type="button"
                      className={`mh-card__cart is-${state}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAdd(product);
                      }}
                      disabled={state === 'adding'}
                      aria-label={`Add ${product.name} to cart`}
                    >
                      {state === 'added' ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="9" cy="21" r="1.4" /><circle cx="20" cy="21" r="1.4" />
                          <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                        </svg>
                      )}
                    </button>
                  </div>
                  <span className="mh-card__status" role="status" aria-live="polite">
                    {state === 'added' ? 'Added to your bag' : state === 'error' ? 'Could not add — please try again' : ''}
                  </span>
                </div>
              </article>
            );
          })}
        </div>

        {count > 1 && (
          <div className="mh-show__dots" role="tablist" aria-label="Select featured product">
            {items.map((product, idx) => (
              <button
                key={product.id}
                type="button"
                role="tab"
                aria-selected={idx === safeActive}
                aria-label={`Center ${product.name}`}
                className={`mh-show__dot ${idx === safeActive ? 'is-active' : ''}`}
                onClick={() => focusCenterIndex(idx)}
              />
            ))}
          </div>
        )}
      </div>

      <style>{`
        .mh-show {
          --mh-cream: #F4F0E8;
          --mh-indigo: #5946D2;
          position: relative;
          overflow: hidden;
          padding: clamp(8px, 2vw, 28px) 0 clamp(56px, 8vw, 110px);
          background:
            radial-gradient(62% 52% at 50% 60%, rgba(89, 70, 210, 0.08), transparent 70%),
            radial-gradient(45% 42% at 84% 25%, rgba(185, 168, 245, 0.14), transparent 72%),
            linear-gradient(to bottom, #f6eee4 0%, rgba(244, 240, 232, 0.65) 55%, rgba(244, 240, 232, 0) 100%);
        }

        .mh-show__backword {
          position: absolute;
          left: 50%;
          top: clamp(64px, 9vw, 120px);
          translate: -50% 0;
          font-family: 'Bebas Neue', Impact, sans-serif;
          font-size: clamp(88px, 17vw, 260px);
          line-height: 0.85;
          letter-spacing: 0.02em;
          white-space: nowrap;
          color: transparent;
          -webkit-text-stroke: 1.5px rgba(89, 70, 210, 0.16);
          pointer-events: none;
          user-select: none;
        }

        /* Full-bleed section: heading keeps readable column; 3D coverflow stage spans full width */
        .mh-show__inner {
          position: relative;
          width: 100%;
        }

        .mh-show__head {
          max-width: 1360px;
          margin: 0 auto clamp(8px, 1vw, 16px);
          padding: 0 clamp(16px, 3vw, 32px);
        }

        .mh-show__head-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
        }

        .mh-show__tabs {
          display: flex;
          align-items: baseline;
          gap: clamp(18px, 3vw, 40px);
          flex-wrap: wrap;
        }

        .mh-show__controls {
          display: inline-flex;
          align-items: center;
          gap: 10px;
        }

        .mh-show__nav-btn {
          width: 42px;
          height: 42px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.88);
          background: linear-gradient(160deg, rgba(255, 255, 255, 0.86) 0%, rgba(244, 240, 232, 0.78) 100%);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          color: #171820;
          box-shadow: 0 6px 16px -4px rgba(23, 24, 32, 0.12), inset 0 1px 0 #ffffff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.18s ease, color 0.18s ease, transform 0.16s ease, box-shadow 0.2s ease;
        }

        .mh-show__nav-btn:hover {
          background: #5946D2;
          border-color: #5946D2;
          color: #FFFFFF;
          transform: translateY(-1px);
          box-shadow: 0 10px 22px -6px rgba(89, 70, 210, 0.45);
        }

        .mh-show__nav-btn:focus-visible,
        .mh-show__dot:focus-visible {
          outline: 2px solid #5946D2;
          outline-offset: 3px;
        }

        .mh-show__counter {
          font-family: var(--font-display, 'Bebas Neue', Impact, sans-serif);
          font-size: 18px;
          letter-spacing: 0.08em;
          color: #171820;
          min-width: 46px;
          text-align: center;
        }

        .mh-show__dots {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          margin-top: 8px;
        }

        .mh-show__dot {
          width: 8px;
          height: 8px;
          padding: 0;
          border-radius: 999px;
          border: 0;
          background: rgba(23, 24, 32, 0.22);
          cursor: pointer;
          transition: width 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), background-color 0.2s ease;
        }

        .mh-show__dot.is-active {
          width: 26px;
          background: #5946D2;
        }

        .mh-show__title {
          margin: 0;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: clamp(30px, 4.4vw, 56px);
          font-weight: 800;
          letter-spacing: -0.03em;
          color: #171820;
        }

        .mh-show__tab-link {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: clamp(13px, 1.3vw, 15px);
          font-weight: 700;
          letter-spacing: 0.04em;
          color: #545666;
          text-decoration: none;
          padding: 7px 16px;
          border-radius: 9999px;
          background: rgba(255, 255, 255, 0.78);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          border: 1px solid rgba(216, 209, 198, 0.85);
          box-shadow: 0 4px 10px -2px rgba(23, 24, 32, 0.07);
          transition: color 0.18s ease, background 0.18s ease, transform 0.16s ease, border-color 0.18s ease;
        }

        .mh-show__tab-link:hover {
          color: #FFFFFF;
          background: #5946D2;
          border-color: #5946D2;
          transform: translateY(-1px);
        }

        .mh-show__sub {
          margin: 8px 0 0;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 15px;
          color: #545666;
        }

        /* Desktop >= 1024px: 3D Depth Coverflow Stage */
        .mh-show__row {
          container-type: inline-size;
          width: 100%;
          position: relative;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          box-sizing: border-box;
        }

        @media (min-width: 1024px) {
          .mh-show__row {
            display: block;
            height: clamp(500px, 42cqw, 610px);
            perspective: 1450px;
            perspective-origin: 50% 48%;
            transform-style: preserve-3d;
            touch-action: pan-y;
            cursor: grab;
            user-select: none;
            -webkit-user-select: none;
          }

          .mh-show__row.is-dragging {
            cursor: grabbing;
          }

          .mh-show__row .mh-card {
            --card-w: clamp(232px, 19cqw, 295px);
            position: absolute;
            left: 50%;
            bottom: clamp(46px, 4.2vw, 68px);
            width: var(--card-w);
            transform-style: preserve-3d;
            transform-origin: 50% 70%;
            transition:
              transform 0.62s cubic-bezier(0.22, 1, 0.36, 1),
              opacity 0.48s ease,
              box-shadow 0.48s ease;
          }

          .mh-show__row.is-dragging .mh-card {
            transition: transform 0.08s linear, opacity 0.25s ease;
          }

          /* Center card: dominant, elevated, crisp, zero angle */
          .mh-show__row .mh-card[data-offset='0'] {
            z-index: 6;
            opacity: 1;
            transform: translate3d(calc(-50% + var(--drag-x, 0px)), -14px, 90px) rotateY(0deg) scale(1.08);
          }

          /* Immediate left & right: subtle 3D coverflow rotation + reduced depth */
          .mh-show__row .mh-card[data-offset='-1'] {
            z-index: 5;
            opacity: 0.96;
            cursor: pointer;
            transform: translate3d(calc(-50% - clamp(200px, 16.5vw, 255px) + var(--drag-x, 0px)), 4px, 10px) rotateY(15deg) scale(0.86);
          }

          .mh-show__row .mh-card[data-offset='1'] {
            z-index: 5;
            opacity: 0.96;
            cursor: pointer;
            transform: translate3d(calc(-50% + clamp(200px, 16.5vw, 255px) + var(--drag-x, 0px)), 4px, 10px) rotateY(-15deg) scale(0.86);
          }

          /* Further depth cards (-2, +2) */
          .mh-show__row .mh-card[data-offset='-2'] {
            z-index: 4;
            opacity: 0.88;
            cursor: pointer;
            transform: translate3d(calc(-50% - clamp(360px, 30vw, 460px) + var(--drag-x, 0px)), 18px, -70px) rotateY(24deg) scale(0.73);
          }

          .mh-show__row .mh-card[data-offset='2'] {
            z-index: 4;
            opacity: 0.88;
            cursor: pointer;
            transform: translate3d(calc(-50% + clamp(360px, 30vw, 460px) + var(--drag-x, 0px)), 18px, -70px) rotateY(-24deg) scale(0.73);
          }

          /* 6th outer card when MAX_ITEMS === 6 */
          .mh-show__row .mh-card[data-offset='3'] {
            z-index: 3;
            opacity: 0.78;
            cursor: pointer;
            transform: translate3d(calc(-50% + clamp(490px, 41vw, 620px) + var(--drag-x, 0px)), 28px, -140px) rotateY(-30deg) scale(0.61);
          }

          /* Any card wrapping across the opposite edge slips smoothly behind foreground cards */
          .mh-show__row .mh-card.is-wrapping {
            z-index: 1;
          }

          /* Gentle interactive lift only on hover */
          .mh-show__row .mh-card[data-offset='0']:hover {
            transform: translate3d(calc(-50% + var(--drag-x, 0px)), -22px, 104px) rotateY(0deg) scale(1.095);
          }
          .mh-show__row .mh-card[data-offset='-1']:hover {
            opacity: 1;
            transform: translate3d(calc(-50% - clamp(200px, 16.5vw, 255px) + var(--drag-x, 0px)), -4px, 24px) rotateY(12deg) scale(0.89);
          }
          .mh-show__row .mh-card[data-offset='1']:hover {
            opacity: 1;
            transform: translate3d(calc(-50% + clamp(200px, 16.5vw, 255px) + var(--drag-x, 0px)), -4px, 24px) rotateY(-12deg) scale(0.89);
          }
        }

        /* ---------- Card (Preserved Individual Palette & Content Design) ---------- */
        .mh-card {
          --card-w: 17.6cqw;
          order: var(--o-desk, 1);
          position: relative;
          flex: 0 0 var(--card-w);
          display: flex;
          flex-direction: column;
          padding: calc(var(--card-w) * 0.62) 16px 16px;
          border-radius: 34px 34px 30px 30px;
          background: linear-gradient(160deg, var(--card-a) 0%, var(--card-b) 92%);
          border: 1px solid rgba(255, 255, 255, 0.36);
          box-shadow:
            0 22px 42px -18px color-mix(in srgb, var(--card-b) 70%, transparent),
            inset 0 1px 0 rgba(255, 255, 255, 0.48),
            inset 0 -1px 0 rgba(0, 0, 0, 0.16);
          color: #ffffff;
          transition: transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.45s ease, opacity 0.6s ease;
        }

        /* Lower scrim: keeps white text legible (AA) on the light ends of the category gradients */
        .mh-card::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          background: linear-gradient(180deg, rgba(12, 10, 8, 0) 40%, rgba(12, 10, 8, 0.45) 100%);
          pointer-events: none;
        }

        .mh-card.is-featured::before {
          display: none;
        }

        .mh-card.is-featured {
          padding-top: calc(var(--card-w) * 0.64);
          border-radius: 40px 40px 34px 34px;
          border: 1px solid rgba(185, 168, 245, 0.28);
          background:
            radial-gradient(90% 60% at 30% 10%, rgba(89, 70, 210, 0.32), transparent 70%),
            linear-gradient(165deg, #20222E 0%, #171820 100%);
          box-shadow: 0 34px 60px -22px rgba(23, 24, 32, 0.68);
        }

        .mh-show.is-armed:not(.is-visible) .mh-card {
          opacity: 0;
        }

        .mh-show.is-armed.is-visible .mh-card {
          transition-delay: var(--enter-delay);
        }

        .mh-show.is-armed.is-visible .mh-card:hover {
          transition-delay: 0s;
        }

        /* Media: window floats above the card top; pedestal + shadow sit beneath and move independently */
        .mh-card__media {
          z-index: 2;
          position: absolute;
          left: 50%;
          top: calc(var(--card-w) * -0.28);
          width: calc(var(--card-w) * 0.82);
          aspect-ratio: 1 / 1;
          translate: -50% 0;
          display: block;
        }

        .mh-card__window {
          position: absolute;
          inset: 0;
          display: block;
          overflow: hidden;
          border-radius: 26px;
          background: #ffffff;
          box-shadow: 0 18px 30px -16px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.6) inset;
          transform-origin: 50% 90%;
          animation: mh-float var(--float-dur) ease-in-out var(--phase) infinite;
          will-change: transform;
        }

        .mh-card.is-featured .mh-card__window {
          border-radius: 32px;
        }

        .mh-card__window img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          padding: 8%;
          box-sizing: border-box;
          display: block;
          background: transparent;
          transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
        }

        .mh-card:hover .mh-card__window img {
          transform: scale(1.05);
        }

        .mh-card__sweep {
          position: absolute;
          inset: -40% -60%;
          background: linear-gradient(105deg, transparent 42%, rgba(255, 255, 255, 0.55) 50%, transparent 58%);
          transform: translateX(-60%);
          animation: mh-sweep 9s ease-in-out var(--sweep-delay) infinite;
          pointer-events: none;
          mix-blend-mode: soft-light;
        }

        .mh-card__pedestal {
          position: absolute;
          left: 50%;
          bottom: -14%;
          width: 78%;
          height: 16%;
          translate: -50% 0;
          border-radius: 50%;
          background: radial-gradient(closest-side, rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0) 100%);
          animation: mh-pedestal calc(var(--float-dur) * 1.6) ease-in-out var(--phase) infinite;
        }

        .mh-card__shadow {
          position: absolute;
          left: 50%;
          bottom: -9%;
          width: 62%;
          height: 9%;
          translate: -50% 0;
          border-radius: 50%;
          background: radial-gradient(closest-side, rgba(0, 0, 0, 0.32), rgba(0, 0, 0, 0));
          animation: mh-shadow var(--float-dur) ease-in-out var(--phase) infinite;
        }

        @keyframes mh-float {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(var(--tilt)); }
          50% { transform: translate3d(0, calc(var(--float-amp) * -1), 0) rotate(calc(var(--tilt) * -0.6)); }
        }

        @keyframes mh-shadow {
          0%, 100% { transform: scale(1); opacity: 0.85; }
          50% { transform: scale(0.74); opacity: 0.45; }
        }

        @keyframes mh-pedestal {
          0%, 100% { opacity: 0.55; transform: scaleX(1); }
          50% { opacity: 0.9; transform: scaleX(1.08); }
        }

        @keyframes mh-sweep {
          0%, 70% { transform: translateX(-60%); }
          100% { transform: translateX(60%); }
        }

        /* Body */
        .mh-card__body {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
        }

        .mh-card__eyebrow {
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          opacity: 0.85;
        }

        .mh-card__name {
          margin: 0;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          text-transform: none;
          font-size: clamp(14px, 1.05cqw, 20px);
          font-weight: 800;
          line-height: 1.25;
          letter-spacing: -0.01em;
        }

        .mh-card.is-featured .mh-card__name {
          font-size: clamp(19px, 1.6cqw, 30px);
        }

        .mh-card__name a {
          color: inherit;
          text-decoration: none;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }

        .mh-card__name a::after {
          content: '';
          position: absolute;
          inset: 0;
        }

        .mh-card__name a:focus-visible {
          outline: none;
        }

        .mh-card:has(.mh-card__name a:focus-visible) {
          outline: 3px solid #fde68a;
          outline-offset: 4px;
        }

        .mh-card__foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-top: 10px;
        }

        .mh-card__price {
          position: relative;
          display: inline-flex;
          align-items: baseline;
          gap: 6px;
          padding: 9px 14px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.16);
          border: 1px solid rgba(255, 255, 255, 0.22);
          font-size: 14px;
          font-weight: 800;
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
        }

        .mh-card.is-featured .mh-card__price {
          font-size: 18px;
          padding: 12px 18px;
        }

        .mh-card__compare {
          font-size: 11px;
          font-weight: 600;
          opacity: 0.7;
        }

        .mh-card__cart {
          position: relative;
          z-index: 1;
          flex: 0 0 auto;
          width: 44px;
          height: 44px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.85);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(180deg, #ffffff 0%, #f6eee4 100%);
          color: #14251a;
          box-shadow:
            0 8px 18px -6px rgba(0, 0, 0, 0.42),
            inset 0 1px 0 #ffffff;
          transition: transform 0.2s ease, background-color 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
        }

        .mh-card__cart:hover { transform: scale(1.08); }
        .mh-card__cart:active {
          transform: scale(0.95);
          box-shadow: inset 2px 3px 6px rgba(20, 37, 26, 0.22);
        }
        .mh-card__cart:focus-visible { outline: 3px solid #fde68a; outline-offset: 3px; }
        .mh-card__cart:disabled { cursor: progress; opacity: 0.75; }
        .mh-card__cart.is-added { background: #22c55e; color: #ffffff; }
        .mh-card__cart.is-error { background: #fee2e2; color: #b91c1c; }

        .mh-card.is-featured .mh-card__cart {
          width: 52px;
          height: 52px;
          background: #facc15;
          color: #1f2a1a;
        }

        .mh-card__status {
          min-height: 1em;
          font-size: 11px;
          font-weight: 600;
          opacity: 0.9;
        }

        /* ---------- Tablet & mobile: horizontal, snap-scrolling row in rank order ---------- */
        @media (max-width: 1023px) {
          .mh-show__row {
            justify-content: flex-start;
            overflow-x: auto;
            overscroll-behavior-x: contain;
            scroll-snap-type: x mandatory;
            /* full-bleed scroller; top padding leaves room for the product window breaking out of the card top */
            gap: 16px;
            padding: 96px 6vw 28px;
            margin: 0;
            scroll-padding-inline: 6vw;
            scrollbar-width: none;
          }

          .mh-show__row::-webkit-scrollbar { display: none; }

          .mh-card {
            order: var(--o-mob);
            --card-w: clamp(190px, 44vw, 240px);
            scroll-snap-align: center;
          }

          .mh-card.is-featured {
            --card-w: clamp(240px, 64vw, 300px);
          }

          .mh-show__head {
            margin-bottom: 12px;
          }

          .mh-show__controls,
          .mh-show__dots {
            display: none;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .mh-show__row .mh-card,
          .mh-card,
          .mh-card__window img {
            transition: none;
          }
          .mh-card__window,
          .mh-card__shadow,
          .mh-card__pedestal,
          .mh-card__sweep {
            animation: none;
          }
        }
      `}</style>
    </section>
  );
}
