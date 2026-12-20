import React, { useState, useEffect, useRef } from 'react';

export interface GalleryItem {
  id: string | number;
  image_url: string;
  is_primary?: boolean | number;
  is_video?: boolean;
  video_url?: string;
  thumbnail_url?: string;
}

interface ProductGalleryProps {
  images?: GalleryItem[];
  variantImages?: Record<string, GalleryItem[]>;
  initialVariant?: string;
  videoUrl?: string | null;
  productName: string;
  categoryName?: string;
  badge?: string | null;
  selectedColorImage?: string | null;
  enableSwipe?: boolean;
}

export default function ProductGallery({
  images = [],
  variantImages,
  initialVariant = '1 foot',
  videoUrl = null,
  productName,
  categoryName,
  badge,
  selectedColorImage,
  enableSwipe = false
}: ProductGalleryProps) {
  const [activeVariantKey, setActiveVariantKey] = useState<string>(initialVariant);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const swipeTrackRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    lockedAxis: 'x' | 'y' | null;
  } | null>(null);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Synchronize with Custom Forge size/variant selection events
  useEffect(() => {
    const handleVariantChanged = (e: any) => {
      const detail = e?.detail;
      const label = detail?.sizeLabel || (detail?.variantId === 'cf-lj-6in' ? '6 inches' : '1 foot');
      setActiveVariantKey(label);
      setSelectedIndex(0); // Immediately reset to front view of newly selected variant
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('marshans:cf-variant-changed', handleVariantChanged);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('marshans:cf-variant-changed', handleVariantChanged);
      }
    };
  }, []);

  // Compute active image set based on selected variant
  const currentImages: GalleryItem[] = React.useMemo(() => {
    if (!variantImages) return images;
    const normalized = (activeVariantKey || '').trim().toLowerCase();
    if (normalized.includes('6') || normalized.includes('6in')) {
      return variantImages['6 inches'] || images;
    }
    if (normalized.includes('1.5') || normalized.includes('1.5ft')) {
      return variantImages['1.5 feet'] || variantImages['1 foot'] || images;
    }
    if (normalized.includes('2') || normalized.includes('2ft')) {
      return variantImages['2 feet'] || variantImages['1 foot'] || images;
    }
    return variantImages['1 foot'] || variantImages['2 feet'] || images;
  }, [variantImages, activeVariantKey, images]);

  // Combine images and optional video item
  const allMedia: GalleryItem[] = [...currentImages];
  if (videoUrl && !allMedia.some((m) => m.is_video)) {
    allMedia.push({
      id: 'product-video-main',
      image_url: currentImages[0]?.image_url || '/assets/placeholders/product-placeholder.svg',
      is_video: true,
      video_url: videoUrl,
    });
  }

  // When selected color changes and has an associated image, jump to it
  useEffect(() => {
    if (!selectedColorImage) return;
    const matchIdx = allMedia.findIndex((m) => m.image_url === selectedColorImage);
    if (matchIdx > -1) {
      setSelectedIndex(matchIdx);
    }
  }, [selectedColorImage]);

  // Handle escape key for fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  const activeMedia = allMedia[selectedIndex] || allMedia[0] || {
    id: 'placeholder',
    image_url: '/assets/placeholders/product-placeholder.svg',
    is_video: false
  };

  // Sync active thumbnail into view when swiping on mobile
  useEffect(() => {
    if (!enableSwipe) return;
    const activeThumb = thumbRefs.current[selectedIndex];
    if (activeThumb && typeof activeThumb.scrollIntoView === 'function') {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [selectedIndex, enableSwipe]);

  const canSwipe = enableSwipe && allMedia.length > 1;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canSwipe) return;
    // Do not hijack multi-touch pinch zoom
    if (e.touches.length !== 1) {
      swipeTrackRef.current = null;
      setIsDragging(false);
      setSwipeOffsetX(0);
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, video')) return;

    const touch = e.touches[0];
    swipeTrackRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastX: touch.clientX,
      lockedAxis: null
    };
    setSwipeOffsetX(0);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = swipeTrackRef.current;
    if (!canSwipe || !state) return;
    if (e.touches.length !== 1) {
      swipeTrackRef.current = null;
      setIsDragging(false);
      setSwipeOffsetX(0);
      return;
    }

    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    state.lastX = touch.clientX;

    if (!state.lockedAxis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        state.lockedAxis = 'y';
        setIsDragging(false);
        setSwipeOffsetX(0);
        return;
      }
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        state.lockedAxis = 'x';
        setIsDragging(true);
      } else {
        return;
      }
    }

    if (state.lockedAxis === 'x') {
      const clamped = Math.max(-72, Math.min(72, dx * 0.45));
      setSwipeOffsetX(clamped);
    }
  };

  const finishSwipe = () => {
    const state = swipeTrackRef.current;
    swipeTrackRef.current = null;
    setIsDragging(false);
    setSwipeOffsetX(0);

    if (!canSwipe || !state || state.lockedAxis !== 'x') return;
    const dx = state.lastX - state.startX;
    const elapsed = Date.now() - state.startTime;
    const isIntentionalSwipe = Math.abs(dx) >= 40 || (Math.abs(dx) >= 24 && elapsed < 260);
    if (!isIntentionalSwipe) return;

    if (dx < 0) {
      // Swipe left -> next image
      setSelectedIndex((prev) => (prev + 1) % allMedia.length);
    } else {
      // Swipe right -> previous image
      setSelectedIndex((prev) => (prev - 1 + allMedia.length) % allMedia.length);
    }
  };

  return (
    <div className="marshans-master-gallery">
      {/* LEFT: VERTICAL THUMBNAIL TRACK (DESKTOP) / HORIZONTAL (MOBILE) */}
      {allMedia.length > 1 && (
        <div className="gallery-thumbnail-rail" role="tablist" aria-label="Media thumbnails">
          {allMedia.map((item, idx) => (
            <button
              key={item.id || idx}
              ref={(el) => { thumbRefs.current[idx] = el; }}
              type="button"
              role="tab"
              aria-selected={selectedIndex === idx}
              aria-label={`View item ${idx + 1}`}
              onClick={() => setSelectedIndex(idx)}
              className={`thumbnail-btn ${selectedIndex === idx ? 'active' : ''} ${item.is_video ? 'is-video-thumb' : ''}`}
            >
              <img src={item.thumbnail_url || item.image_url} alt="" className="thumb-img" />
              {item.is_video && (
                <div className="video-thumb-badge" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="#ffffff">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* RIGHT/MAIN: PRIMARY DISPLAY STAGE */}
      <div
        className={`gallery-primary-stage ${canSwipe ? 'has-swipe' : ''}`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishSwipe}
        onTouchCancel={finishSwipe}
      >
        {canSwipe ? (
          <div
            className="gallery-swipe-track"
            style={{
              transform: `translate3d(calc(-${selectedIndex * 100}% + ${swipeOffsetX}px), 0, 0)`,
              transition: isDragging ? 'none' : 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)'
            }}
          >
            {allMedia.map((item, idx) => (
              <div key={item.id || idx} className="gallery-swipe-slide" aria-hidden={selectedIndex !== idx}>
                {item.is_video && item.video_url ? (
                  <div className="video-player-container">
                    <video
                      src={item.video_url}
                      controls
                      playsInline
                      className="gallery-active-video"
                    />
                  </div>
                ) : (
                  <div className="image-viewport-wrapper">
                    <img
                      src={item.image_url}
                      alt={`${productName} curated frame ${idx + 1}`}
                      className="gallery-active-image"
                      loading="eager"
                      draggable={false}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : activeMedia.is_video && activeMedia.video_url ? (
          <div className="video-player-container">
            <video
              src={activeMedia.video_url}
              controls
              autoPlay
              playsInline
              className="gallery-active-video"
            />
          </div>
        ) : (
          <div className="image-viewport-wrapper">
            <img
              key={activeMedia.image_url}
              src={activeMedia.image_url}
              alt={`${productName} curated frame ${selectedIndex + 1}`}
              className="gallery-active-image"
              loading="eager"
            />
          </div>
        )}

        {/* Editorial Pill Badges */}
        <div className="stage-overlay-badges">
          {badge && (
            <span className="curated-badge-tag">{badge}</span>
          )}
          {categoryName && !badge && (
            <span className="curated-category-tag">{categoryName}</span>
          )}
        </div>

        {/* Fullscreen Expand Action */}
        {!activeMedia.is_video && (
          <button
            type="button"
            className="stage-expand-btn"
            onClick={() => setIsFullscreen(true)}
            aria-label="Expand image fullscreen"
            title="View Fullscreen"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
        )}
      </div>

      {/* FULLSCREEN LIGHTBOX MODAL */}
      {isFullscreen && (
        <div
          className="fullscreen-lightbox-backdrop"
          onClick={() => setIsFullscreen(false)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            className="lightbox-close-btn"
            onClick={() => setIsFullscreen(false)}
            aria-label="Close fullscreen"
          >
            ✕
          </button>
          <div className="lightbox-content-box" onClick={(e) => e.stopPropagation()}>
            <img
              src={activeMedia.image_url}
              alt={productName}
              className="lightbox-full-img"
            />
          </div>
        </div>
      )}

      <style>{`
        .marshans-master-gallery {
          display: flex;
          align-items: flex-start;
          gap: 20px;
          width: 100%;
          box-sizing: border-box;
          user-select: none;
        }

        /* Vertical Thumbnail Rail on Desktop */
        .gallery-thumbnail-rail {
          display: flex;
          flex-direction: column;
          gap: 12px;
          flex-shrink: 0;
          max-height: 520px;
          overflow-y: auto;
          scrollbar-width: none;
        }

        .gallery-thumbnail-rail::-webkit-scrollbar {
          display: none;
        }

        .thumbnail-btn {
          position: relative;
          width: 70px;
          height: 70px;
          border-radius: 12px;
          background: #fafaf9;
          border: 2px solid rgba(20, 37, 26, 0.08);
          padding: 0;
          cursor: pointer;
          overflow: hidden;
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          flex-shrink: 0;
        }

        .thumbnail-btn:hover {
          border-color: rgba(89, 70, 210, 0.45);
          transform: translateY(-2px);
        }

        .thumbnail-btn.active {
          border-color: #5946D2;
          box-shadow: 0 4px 12px rgba(89, 70, 210, 0.18);
        }

        .thumb-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          padding: 4px;
          box-sizing: border-box;
          display: block;
        }

        .video-thumb-badge {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(0, 0, 0, 0.45);
          border-radius: 10px;
        }

        /* Primary Image/Video Stage */
        .gallery-primary-stage {
          position: relative;
          flex: 1;
          min-width: 0;
          min-height: 0;
          height: 520px;
          max-height: 540px;
          background: #ffffff;
          border-radius: 20px;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 1px solid rgba(20, 37, 26, 0.08);
          box-shadow: 0 4px 20px rgba(20, 37, 26, 0.04);
        }

        .gallery-primary-stage.has-swipe {
          touch-action: pan-y pinch-zoom;
        }

        .gallery-swipe-track {
          display: flex;
          width: 100%;
          height: 100%;
          will-change: transform;
        }

        .gallery-swipe-slide {
          flex: 0 0 100%;
          width: 100%;
          min-width: 100%;
          height: 100%;
        }

        @media (prefers-reduced-motion: reduce) {
          .gallery-swipe-track {
            transition: none !important;
          }
        }

        .image-viewport-wrapper {
          width: 100%;
          height: 100%;
          min-width: 0;
          min-height: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1.5rem 1.25rem;
          box-sizing: border-box;
        }

        .gallery-active-image {
          max-width: 100%;
          max-height: 100%;
          width: 100%;
          height: 100%;
          object-fit: contain;
          object-position: center;
          display: block;
          transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .gallery-primary-stage:hover .gallery-active-image {
          transform: scale(1.025);
        }

        .video-player-container {
          width: 100%;
          height: 100%;
          background: #000000;
        }

        .gallery-active-video {
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: block;
        }

        /* Badges */
        .stage-overlay-badges {
          position: absolute;
          top: 20px;
          left: 20px;
          display: flex;
          gap: 8px;
          z-index: 2;
          pointer-events: none;
        }

        .curated-badge-tag {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          background: #C8E66B;
          border: 1px solid rgba(23, 24, 32, 0.14);
          color: #171820;
          padding: 6px 14px;
          border-radius: 9999px;
          box-shadow: 0 4px 12px rgba(23, 24, 32, 0.1);
        }

        .curated-category-tag {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          background: var(--glass-surface-strong);
          backdrop-filter: var(--glass-blur-sm);
          -webkit-backdrop-filter: var(--glass-blur-sm);
          border: var(--glass-rim);
          color: var(--mh-forest-deep);
          padding: 6px 14px;
          border-radius: 9999px;
          box-shadow: 0 4px 12px rgba(20, 37, 26, 0.08);
        }

        /* Expand Button */
        .stage-expand-btn {
          position: absolute;
          bottom: 20px;
          right: 20px;
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: var(--glass-surface-strong);
          backdrop-filter: var(--glass-blur-sm);
          -webkit-backdrop-filter: var(--glass-blur-sm);
          border: var(--glass-rim);
          color: var(--mh-forest-deep);
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: var(--neo-shadow-sm);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          z-index: 2;
        }

        .stage-expand-btn:hover {
          background: #ffffff;
          transform: scale(1.08);
          box-shadow: var(--neo-shadow-md);
        }

        /* Lightbox */
        .fullscreen-lightbox-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(20, 37, 26, 0.86);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          z-index: 9999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          box-sizing: border-box;
          animation: fadeIn 0.2s ease;
        }

        .lightbox-close-btn {
          position: absolute;
          top: 24px;
          right: 24px;
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.15);
          border: none;
          color: #ffffff;
          font-size: 18px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.2s ease;
        }

        .lightbox-close-btn:hover {
          background: rgba(255, 255, 255, 0.3);
        }

        .lightbox-content-box {
          max-width: 90vw;
          max-height: 90vh;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .lightbox-full-img {
          max-width: 100%;
          max-height: 90vh;
          object-fit: contain;
          border-radius: 12px;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
        }

        /* Mobile Layout */
        @media (max-width: 767px) {
          .marshans-master-gallery {
            flex-direction: column-reverse;
            gap: 16px;
          }
          .gallery-thumbnail-rail {
            flex-direction: row;
            width: 100%;
            overflow-x: auto;
            max-height: none;
            padding-bottom: 4px;
          }
          .thumbnail-btn {
            width: 64px;
            height: 64px;
            border-radius: 12px;
          }
          .gallery-primary-stage {
            border-radius: 16px;
            height: 480px;
            max-height: 500px;
            aspect-ratio: auto;
          }
          .stage-overlay-badges {
            top: 14px;
            left: 14px;
          }
          .curated-badge-tag, .curated-category-tag {
            font-size: 9px;
            padding: 5px 12px;
          }
          .stage-expand-btn {
            bottom: 14px;
            right: 14px;
            width: 36px;
            height: 36px;
          }
        }
      `}</style>
    </div>
  );
}
