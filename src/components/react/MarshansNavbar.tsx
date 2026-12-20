import React, { useState, useEffect } from 'react';
import SearchModal from './SearchModal.jsx';
import HeaderUserNav from './HeaderUserNav.jsx';
import CartBadge from './CartBadge.jsx';
import {
  RETAIL_NAV_ITEMS,
  getDesktopNavItems,
  getLogoHref,
  isCustomForgeOnly,
  type NavItem
} from '../../config/launchMode';

export type { NavItem } from '../../config/launchMode';
export const MAIN_NAV_ITEMS: NavItem[] = RETAIL_NAV_ITEMS;

export interface MarshansNavbarProps {
  /** Ignored: every page renders the same pill navbar. Kept so older call sites still type-check. */
  variant?: 'default' | 'pill';
}

export default function MarshansNavbar(_props: MarshansNavbarProps) {
  const [currentPath, setCurrentPath] = useState('');

  const isLaunch = isCustomForgeOnly();
  const logoHref = getLogoHref();
  const navItems = getDesktopNavItems();

  useEffect(() => {
    setCurrentPath(window.location.pathname.replace(/\/+$/, '') || '/');
  }, []);

  const isActive = (href: string) => {
    const clean = href.replace(/\/+$/, '') || '/';
    return currentPath !== '' && (clean === '/' ? currentPath === '/' : currentPath === clean || currentPath.startsWith(clean + '/'));
  };

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const isTargetPage = logoHref === '/'
      ? (window.location.pathname === '/' || window.location.pathname === '')
      : window.location.pathname.startsWith(logoHref);

    if (isTargetPage) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <header className={`marshans-navbar navbar--pill ${isLaunch ? 'is-launch-nav' : ''}`}>
      <div className="navbar-container">
        {/* LEFT: ORIGINAL MARSHANS LOGO + VERTICAL DIVIDER (RETAIL) */}
        <div className="navbar-left">
          <a
            href={logoHref}
            onClick={handleLogoClick}
            className="navbar-brand"
            aria-label={isLaunch ? 'THE MARSHANS Custom Forge' : 'THE MARSHANS Home'}
          >
            <span className="navbar-logo-badge">
              <img
                src="/assets/brand/the-marshans-logo.png"
                alt="THE MARSHANS"
                className="navbar-logo-img"
                width="180"
                height="34"
              />
            </span>
          </a>
          {!isLaunch && <span className="navbar-divider" aria-hidden="true" />}
        </div>

        {/* CENTER: UNIFIED DESKTOP LINKS (SHOP, LUMO, DARSHANAM, CUSTOM) */}
        <nav className="navbar-center" aria-label="Main Navigation">
          <ul className="nav-links-list">
            {navItems.map((item) => (
              <li key={item.label} className="nav-item">
                <a
                  href={item.href}
                  className={`nav-link ${isActive(item.href) ? 'is-active' : ''}`}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* RIGHT: SEARCH, SIGN IN & CART UTILITIES INSIDE CAPSULE */}
        <div className="navbar-right">
          <div className="action-item search-wrap">
            <SearchModal />
          </div>

          <div className="action-item user-wrap">
            <HeaderUserNav />
          </div>

          <div className="action-item cart-wrap">
            <CartBadge />
          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .marshans-navbar {
          position: static;
          width: 100%;
          height: var(--site-nav-h, 82px);
          background: transparent;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
        }

        .navbar-container {
          max-width: 1180px;
          margin: 0 auto;
          height: 100%;
          padding: 0 clamp(14px, 3vw, 28px);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
        }

        /* =========================================================
           PILL NAVBAR (Unified Liquid Glass on Desktop, Preserved Compact Bar on Mobile)
           ========================================================= */
        .navbar--pill {
          position: static;
          height: auto;
          padding: 14px clamp(16px, 3vw, 36px);
          background: transparent;
          border-bottom: none;
          box-shadow: none;
          --ink: #171820;
          --ink-soft: #2B2D3A;
          --glass-control-bg: rgba(255, 255, 255, 0.44);
          --glass-control-hover: rgba(255, 255, 255, 0.84);
          --glass-control-rim: rgba(23, 24, 32, 0.14);
          --glass-rim-focus: rgba(89, 70, 210, 0.45);
          --surface: rgba(244, 240, 232, 0.82);
          --surface-hover: rgba(255, 255, 255, 0.96);
          --rim: rgba(216, 209, 198, 0.86);
        }

        /* Desktop >= 769px: ONE Unified Warm Crystal Liquid Glass Capsule */
        @media (min-width: 769px) {
          .navbar--pill .navbar-container {
            pointer-events: auto;
            width: 100%;
            max-width: 1160px;
            height: 60px;
            padding: 0 14px 0 24px;
            border-radius: 9999px;
            background-color: rgba(250, 247, 242, 0.68);
            background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.32) 0%, rgba(255, 255, 255, 0) 48%);
            backdrop-filter: blur(22px) saturate(145%);
            -webkit-backdrop-filter: blur(22px) saturate(145%);
            border: 1px solid rgba(255, 255, 255, 0.66);
            box-shadow:
              0 12px 32px -12px rgba(31, 28, 24, 0.11),
              0 3px 10px -4px rgba(31, 28, 24, 0.05),
              inset 0 1px 0 rgba(255, 255, 255, 0.88),
              inset 0 -1px 0 rgba(31, 28, 24, 0.04);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: clamp(10px, 1.5vw, 22px);
            transition: background-color 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
          }

          @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
            .navbar--pill .navbar-container {
              background-image: linear-gradient(180deg, #FAF7F2 0%, #F4F0E8 100%);
              background-color: #FAF7F2;
            }
          }
        }

        .navbar--pill .navbar-left {
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }

        .navbar--pill .navbar-brand {
          display: inline-flex;
          align-items: center;
          text-decoration: none;
        }

        .navbar--pill .navbar-logo-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: transparent;
          border: none;
          padding: 0;
          height: auto;
          box-shadow: none;
          transition: opacity 0.18s ease, transform 0.18s ease;
        }

        .navbar--pill .navbar-logo-badge:hover {
          transform: translateY(-0.5px);
        }

        .navbar--pill .navbar-logo-img {
          height: 24px;
          width: auto;
          max-width: none;
          object-fit: contain;
          mix-blend-mode: multiply;
          display: block;
        }

        .navbar--pill .navbar-divider {
          display: inline-block;
          width: 1px;
          height: 24px;
          margin-left: 18px;
          background: linear-gradient(180deg, rgba(23, 24, 32, 0) 0%, rgba(23, 24, 32, 0.24) 24%, rgba(23, 24, 32, 0.24) 76%, rgba(23, 24, 32, 0) 100%);
          flex-shrink: 0;
        }

        .navbar--pill .navbar-brand:focus-visible,
        .navbar--pill .nav-link:focus-visible,
        .navbar--pill .navbar-right a:focus-visible,
        .navbar--pill .navbar-right button:focus-visible {
          outline: 2px solid #5946D2;
          outline-offset: 3px;
          border-radius: 999px;
        }

        .navbar--pill .navbar-center {
          display: flex;
          align-items: center;
          justify-content: center;
          flex: 1 1 auto;
          min-width: 0;
        }

        .navbar--pill .nav-links-list {
          display: inline-flex;
          align-items: center;
          gap: clamp(4px, 1.4vw, 22px);
          padding: 0;
          border-radius: 0;
          background: transparent;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
          border: none;
          box-shadow: none;
          list-style: none;
          margin: 0;
        }

        .navbar--pill .nav-item {
          display: inline-flex;
          align-items: center;
          margin: 0;
          padding: 0;
        }

        .navbar--pill .nav-link {
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 8px 14px;
          border: 1px solid transparent;
          border-radius: 9999px;
          background: transparent;
          color: var(--ink-soft);
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 12.5px;
          font-weight: 600;
          letter-spacing: 0.09em;
          text-transform: uppercase;
          line-height: 1.2;
          text-decoration: none;
          white-space: nowrap;
          transition: color 0.18s ease, background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.2s ease;
        }

        .navbar--pill .nav-link::after {
          content: '';
          position: absolute;
          left: 50%;
          bottom: 4px;
          width: 16px;
          height: 2px;
          border-radius: 999px;
          background: #5946D2;
          transform: translateX(-50%) scaleX(0);
          opacity: 0;
          transition: transform 0.2s ease, opacity 0.2s ease;
        }

        .navbar--pill .nav-link:hover {
          color: var(--ink);
          background-color: rgba(255, 255, 255, 0.56);
        }

        .navbar--pill .nav-link.is-active {
          color: var(--ink);
          font-weight: 700;
          background: rgba(255, 255, 255, 0.72);
          border-color: rgba(255, 255, 255, 0.85);
          box-shadow:
            0 2px 10px -2px rgba(89, 70, 210, 0.12),
            inset 0 1px 0 rgba(255, 255, 255, 0.96);
        }

        .navbar--pill .nav-link.is-active::after {
          transform: translateX(-50%) scaleX(1);
          opacity: 1;
        }

        .navbar--pill .navbar-right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }

        .navbar--pill .header-icon-btn {
          color: var(--ink);
          background: var(--glass-control-bg);
          border: 1px solid var(--glass-control-rim);
          border-radius: 9999px;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.82),
            0 1px 3px rgba(23, 24, 32, 0.04);
          width: 38px;
          min-width: 38px;
          height: 38px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 0;
          box-sizing: border-box;
          text-decoration: none;
          transition: transform 0.15s ease, box-shadow 0.2s ease, background-color 0.2s ease, border-color 0.2s ease;
        }

        .navbar--pill .header-user-btn,
        .navbar--pill .user-avatar-btn {
          color: var(--ink);
          background: var(--glass-control-bg);
          border: 1px solid var(--glass-control-rim);
          border-radius: 9999px;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.82),
            0 1px 3px rgba(23, 24, 32, 0.04);
          height: 38px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          padding: 0 15px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 11.5px;
          font-weight: 600;
          letter-spacing: 0.07em;
          text-transform: uppercase;
          white-space: nowrap;
          box-sizing: border-box;
          text-decoration: none;
          transition: transform 0.15s ease, box-shadow 0.2s ease, background-color 0.2s ease, border-color 0.2s ease;
        }

        .navbar--pill .user-avatar-btn {
          width: 38px;
          min-width: 38px;
          padding: 0;
          background: linear-gradient(180deg, #6452DC 0%, #5946D2 100%);
          color: #FFFFFF;
          border: 1.5px solid rgba(255, 255, 255, 0.92);
        }

        .navbar--pill .header-icon-btn:hover,
        .navbar--pill .header-user-btn:hover {
          background-color: var(--glass-control-hover);
          border-color: var(--glass-rim-focus);
          transform: translateY(-1px);
          box-shadow:
            0 4px 12px -2px rgba(23, 24, 32, 0.10),
            inset 0 1px 0 #FFFFFF;
        }

        .navbar--pill .user-avatar-btn:hover {
          transform: translateY(-1px) scale(1.03);
          border-color: #FFFFFF;
        }

        .navbar--pill .header-icon-btn:active,
        .navbar--pill .header-user-btn:active,
        .navbar--pill .user-avatar-btn:active {
          transform: translateY(0);
        }

        .navbar--pill .navbar-right svg {
          stroke: currentColor;
          flex-shrink: 0;
        }

        .navbar--pill .user-btn-label,
        .navbar--pill .user-name {
          color: var(--ink);
        }

        .navbar--pill .cart-count-badge {
          background-color: #5946D2;
          color: #FFFFFF;
          box-shadow: 0 3px 8px rgba(89, 70, 210, 0.38);
          font-size: 10px;
          min-width: 17px;
          height: 17px;
          top: -3px;
          right: -3px;
        }

        /* Narrower desktop widths (769px - 1080px): preserve unified capsule spacing without overlap or clipping */
        @media (min-width: 769px) and (max-width: 1080px) {
          .navbar--pill {
            padding: 10px 18px 8px;
          }
          .navbar--pill .navbar-container {
            padding: 0 10px 0 18px;
            gap: 10px;
          }
          .navbar--pill .navbar-divider {
            margin-left: 12px;
          }
          .navbar--pill .nav-links-list {
            gap: 2px;
          }
          .navbar--pill .nav-link {
            padding: 7px 11px;
            font-size: 11.5px;
            letter-spacing: 0.06em;
          }
          .navbar--pill .navbar-right {
            gap: 6px;
          }
          .navbar--pill .header-user-btn {
            padding: 0 12px;
            font-size: 11px;
          }
        }

        @media (min-width: 769px) and (max-width: 860px) {
          .navbar--pill .navbar-container {
            height: 56px;
            padding: 0 8px 0 14px;
            gap: 6px;
          }
          .navbar--pill .navbar-logo-img {
            height: 20px;
          }
          .navbar--pill .navbar-divider {
            margin-left: 10px;
            height: 18px;
          }
          .navbar--pill .nav-link {
            padding: 6px 9px;
            font-size: 11px;
            letter-spacing: 0.05em;
          }
          .navbar--pill .header-icon-btn,
          .navbar--pill .user-avatar-btn {
            width: 34px;
            min-width: 34px;
            height: 34px;
          }
          .navbar--pill .header-user-btn {
            height: 34px;
            padding: 0 10px;
            gap: 5px;
            font-size: 10.5px;
          }
        }

        /* Mobile <= 768px: UNCHANGED compact top bar (Logo + Search + Account + Cart); primary nav sits in floating bottom dock */
        @media (max-width: 768px) {
          .navbar--pill {
            padding: 10px 14px;
          }
          .navbar--pill .navbar-container {
            padding: 0;
            height: 44px;
            gap: 8px;
            background: transparent;
          }
          .navbar--pill .navbar-divider,
          .navbar--pill .navbar-center {
            display: none;
          }
          .navbar--pill .navbar-logo-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: linear-gradient(155deg, rgba(255, 255, 255, 0.96) 0%, rgba(244, 240, 232, 0.9) 100%);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            border: 1px solid var(--rim);
            border-radius: 14px;
            height: 40px;
            padding: 0 11px;
            box-shadow:
              0 4px 14px -4px rgba(23, 24, 32, 0.1),
              inset 0 1px 0 rgba(255, 255, 255, 0.98);
          }
          .navbar--pill .navbar-logo-img {
            height: 20px;
            width: auto;
            max-width: 52px;
          }
          .navbar--pill .header-icon-btn,
          .navbar--pill .user-avatar-btn,
          .navbar--pill .header-user-btn {
            min-width: 44px;
            width: 44px;
            height: 44px;
            padding: 0;
            border-radius: 14px;
            background: linear-gradient(160deg, rgba(255, 255, 255, 0.92) 0%, rgba(244, 240, 232, 0.82) 100%);
            border: 1px solid var(--rim);
            box-shadow:
              0 4px 12px -2px rgba(23, 24, 32, 0.08),
              inset 0 1px 0 rgba(255, 255, 255, 0.96);
          }
          .navbar--pill .header-user-btn {
            border-radius: 999px;
          }
          .navbar--pill .user-avatar-btn {
            border-radius: 999px;
            background: linear-gradient(180deg, #6452DC 0%, #5946D2 100%);
            color: #FFFFFF;
          }
          .navbar--pill .user-btn-label {
            display: none;
          }
          .navbar--pill .navbar-right {
            gap: 6px;
          }
        }

        /* Preserved live launch navbar styling (https://themarshans.shop/) */
        .navbar--pill.is-launch-nav {
          --ink: #1f1c18;
          --ink-soft: #4a453f;
          --surface: rgba(255, 255, 255, 0.7);
          --surface-hover: #ffffff;
          --rim: rgba(20, 31, 23, 0.08);
          --rim-strong: rgba(20, 31, 23, 0.18);
          padding: 14px clamp(12px, 2.5vw, 32px);
          height: auto;
        }
        .navbar--pill.is-launch-nav .navbar-container {
          height: 48px;
          max-width: 1360px;
          padding: 0;
          border-radius: 0;
          background: transparent;
          background-image: none;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
          border: none;
          box-shadow: none;
        }
        .navbar--pill.is-launch-nav .navbar-logo-badge {
          background: var(--surface);
          border: 1px solid var(--rim);
          border-radius: 12px;
          height: 38px;
          padding: 0 12px;
          box-shadow: none;
        }
        .navbar--pill.is-launch-nav .navbar-logo-img {
          height: 22px;
          max-width: 58px;
        }
        .navbar--pill.is-launch-nav .nav-links-list {
          gap: 2px;
          padding: 4px;
          border-radius: 999px;
          background: var(--surface);
          border: 1px solid var(--rim);
          box-shadow: none;
        }
        .navbar--pill.is-launch-nav .nav-link {
          padding: 6px 16px;
          font-size: 13.5px;
          font-weight: 500;
          letter-spacing: normal;
          text-transform: none;
          color: var(--ink-soft);
        }
        .navbar--pill.is-launch-nav .nav-link::after {
          display: none;
        }
        .navbar--pill.is-launch-nav .nav-link:hover {
          background: rgba(31, 28, 24, 0.04);
          color: var(--ink);
        }
        .navbar--pill.is-launch-nav .nav-link.is-active {
          color: var(--ink);
          font-weight: 600;
          background: var(--surface-hover);
          border-color: var(--rim-strong);
          box-shadow: none;
        }
        .navbar--pill.is-launch-nav .header-icon-btn {
          background: var(--surface);
          border: 1px solid var(--rim);
          border-radius: 12px;
          box-shadow: none;
        }
        .navbar--pill.is-launch-nav .header-user-btn,
        .navbar--pill.is-launch-nav .user-avatar-btn {
          background: var(--surface);
          border: 1px solid var(--rim);
          box-shadow: none;
          color: var(--ink);
        }
        .navbar--pill.is-launch-nav .cart-count-badge {
          background-color: var(--ink);
          color: #ffffff;
          box-shadow: none;
        }
        @media (max-width: 768px) {
          .navbar--pill.is-launch-nav {
            padding: 10px 12px;
          }
          .navbar--pill.is-launch-nav .navbar-container {
            height: 42px;
            gap: 6px;
          }
          .navbar--pill.is-launch-nav .navbar-logo-badge {
            height: 36px;
            padding: 0 10px;
          }
          .navbar--pill.is-launch-nav .header-icon-btn,
          .navbar--pill.is-launch-nav .header-user-btn {
            width: 36px;
            min-width: 36px;
            height: 36px;
          }
        }
      ` }} />
    </header>
  );
}
