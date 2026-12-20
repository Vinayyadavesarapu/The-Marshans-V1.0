import React, { useEffect, useRef } from 'react';

export interface CartToastProps {
  visible: boolean;
  message?: string;
  onDismiss: () => void;
}

/**
 * Compact, accessible top-layer toast notification for shopping bag updates.
 * Uses popover="manual" with live-region politeness and never steals focus.
 */
export default function CartToast({
  visible,
  message = 'Added to your bag',
  onDismiss
}: CartToastProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const hoveredOrFocusedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleDismiss = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!visible || hoveredOrFocusedRef.current) return;
    timerRef.current = setTimeout(() => {
      onDismiss();
    }, 2800);
  };

  useEffect(() => {
    const el = popoverRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (visible) {
      try {
        if (el && typeof el.showPopover === 'function' && !el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch {
        // Fallback when Popover API is unavailable
      }
      scheduleDismiss();
    } else {
      if (timerRef.current) clearTimeout(timerRef.current);
      try {
        if (el && typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch {
        // Safe no-op
      }
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible, message]);

  return (
    <div
      ref={popoverRef}
      popover="manual"
      role="region"
      aria-label="Shopping bag notification"
      data-cart-toast="true"
      className={`marshans-cart-toast ${visible ? 'is-visible' : ''}`}
      onMouseEnter={() => {
        hoveredOrFocusedRef.current = true;
        if (timerRef.current) clearTimeout(timerRef.current);
      }}
      onMouseLeave={() => {
        hoveredOrFocusedRef.current = false;
        scheduleDismiss();
      }}
      onFocusCapture={() => {
        hoveredOrFocusedRef.current = true;
        if (timerRef.current) clearTimeout(timerRef.current);
      }}
      onBlurCapture={() => {
        hoveredOrFocusedRef.current = false;
        scheduleDismiss();
      }}
    >
      <span className="marshans-toast-dot" aria-hidden="true">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </span>
      <span className="marshans-toast-msg" role="status" aria-live="polite" aria-atomic="true">
        {visible ? message : ''}
      </span>
      <button
        type="button"
        className="marshans-toast-close"
        onClick={onDismiss}
        aria-label="Dismiss notification"
      >
        ×
      </button>

      <style>{`
        .marshans-cart-toast {
          position: fixed;
          inset: auto;
          bottom: 28px;
          right: 28px;
          left: auto;
          margin: 0;
          z-index: 9999;
          display: none;
          align-items: center;
          gap: 10px;
          padding: 10px 14px 10px 12px;
          border-radius: 9999px;
          background: rgba(23, 24, 32, 0.94);
          color: #F4F0E8;
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 14px 36px rgba(23, 24, 32, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.01em;
          pointer-events: auto;
        }

        .marshans-cart-toast.is-visible {
          display: inline-flex;
          animation: marshansToastIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        .marshans-cart-toast::backdrop {
          background: transparent;
        }

        .marshans-toast-dot {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: #C8E66B;
          color: #171820;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .marshans-toast-msg {
          white-space: nowrap;
        }

        .marshans-toast-close {
          background: transparent;
          border: none;
          color: rgba(244, 240, 232, 0.72);
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          font-size: 16px;
          line-height: 1;
          padding: 0;
          transition: background-color 0.15s ease, color 0.15s ease;
        }

        .marshans-toast-close:hover,
        .marshans-toast-close:focus-visible {
          background: rgba(255, 255, 255, 0.14);
          color: #FFFFFF;
        }

        @keyframes marshansToastIn {
          from {
            opacity: 0;
            transform: translateY(10px) scale(0.97);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @media (max-width: 768px) {
          .marshans-cart-toast {
            left: 50%;
            right: auto;
            bottom: calc(92px + env(safe-area-inset-bottom, 0px));
            transform: translateX(-50%);
            max-width: calc(100vw - 32px);
          }

          .marshans-cart-toast.is-visible {
            animation: marshansToastMobileIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
          }

          @keyframes marshansToastMobileIn {
            from {
              opacity: 0;
              transform: translateX(-50%) translateY(10px);
            }
            to {
              opacity: 1;
              transform: translateX(-50%) translateY(0);
            }
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .marshans-cart-toast.is-visible {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}
