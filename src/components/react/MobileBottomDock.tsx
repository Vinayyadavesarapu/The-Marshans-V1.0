import React, { useState, useEffect } from 'react';
import { onAuthStateChange } from '../../lib/firebase/client';

interface DockItem {
  label: string;
  href: string;
  match: (path: string) => boolean;
  icon: (active: boolean) => React.ReactNode;
}

export default function MobileBottomDock() {
  const [currentPath, setCurrentPath] = useState('');
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    setCurrentPath(window.location.pathname.replace(/\/+$/, '') || '/');
    const unsubscribe = onAuthStateChange((user) => {
      setIsSignedIn(Boolean(user));
    });
    return () => unsubscribe();
  }, []);

  const items: DockItem[] = [
    {
      label: 'Home',
      href: '/',
      match: (p) => p === '/',
      icon: (active) => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      )
    },
    {
      label: 'Shop',
      href: '/shop',
      match: (p) => p === '/shop' || p.startsWith('/shop/'),
      icon: (active) => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    },
    {
      label: 'LUMO',
      href: '/categories/lumo',
      match: (p) => p === '/categories/lumo' || p.startsWith('/categories/lumo/'),
      icon: (active) => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18h6" />
          <path d="M10 22h4" />
          <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
        </svg>
      )
    },
    {
      label: 'Darshanam',
      href: '/categories/darshanam',
      match: (p) => p === '/categories/darshanam' || p.startsWith('/categories/darshanam/'),
      icon: (active) => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2L4 8h16l-8-6z" />
          <path d="M6 8v11" />
          <path d="M18 8v11" />
          <path d="M10 21v-6a2 2 0 0 1 4 0v6" />
          <path d="M3 21h18" />
        </svg>
      )
    },
    {
      label: 'Account',
      href: isSignedIn ? '/account' : '/login',
      match: (p) => p.startsWith('/account') || p === '/login' || p === '/register',
      icon: (active) => (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      )
    }
  ];

  return (
    <nav className="mobile-bottom-dock" aria-label="Mobile Primary Navigation">
      {items.map((item) => {
        const active = currentPath !== '' && item.match(currentPath);
        return (
          <a
            key={item.label}
            href={item.href}
            className={`mobile-dock-link ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className="mobile-dock-icon">
              {item.icon(active)}
              {item.label === 'Account' && isSignedIn && <span className="dock-auth-dot" aria-hidden="true" />}
            </span>
            <span className="mobile-dock-label">{item.label}</span>
          </a>
        );
      })}

      <style dangerouslySetInnerHTML={{ __html: `
        .mobile-bottom-dock {
          display: none;
        }

        @media (max-width: 768px) {
          .mobile-bottom-dock {
            display: grid;
            grid-template-columns: repeat(5, minmax(0, 1fr));
            align-items: center;
            gap: 4px;
            position: fixed;
            left: max(12px, env(safe-area-inset-left, 0px));
            right: max(12px, env(safe-area-inset-right, 0px));
            bottom: max(10px, env(safe-area-inset-bottom, 0px));
            z-index: 95;
            padding: 6px;
            border-radius: 26px;
            background: linear-gradient(155deg, rgba(23, 24, 32, 0.94) 0%, rgba(32, 34, 46, 0.9) 100%);
            backdrop-filter: blur(20px) saturate(165%);
            -webkit-backdrop-filter: blur(20px) saturate(165%);
            border: 1px solid rgba(185, 168, 245, 0.24);
            box-shadow:
              0 18px 40px -10px rgba(23, 24, 32, 0.45),
              0 4px 12px -2px rgba(23, 24, 32, 0.22),
              inset 0 1px 0 rgba(255, 255, 255, 0.14);
          }

          @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
            .mobile-bottom-dock {
              background: #171820;
            }
          }

          .mobile-dock-link {
            position: relative;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
            min-height: 50px;
            padding: 6px 2px;
            border-radius: 20px;
            color: rgba(244, 240, 232, 0.76);
            text-decoration: none;
            font-family: var(--font-sans, 'Manrope', sans-serif);
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.01em;
            transition: background 0.18s ease, color 0.18s ease, transform 0.14s ease, box-shadow 0.18s ease;
          }

          .mobile-dock-link.is-active {
            background: #C8E66B;
            color: #171820;
            box-shadow:
              0 8px 18px -6px rgba(200, 230, 107, 0.48),
              inset 0 1px 0 rgba(255, 255, 255, 0.65);
          }

          .mobile-dock-link:not(.is-active):hover {
            background: rgba(255, 255, 255, 0.09);
            color: #FFFFFF;
          }

          .mobile-dock-link:active {
            transform: scale(0.95);
          }

          .mobile-dock-icon {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
          }

          .mobile-dock-icon svg {
            width: 20px;
            height: 20px;
          }

          .dock-auth-dot {
            position: absolute;
            top: -1px;
            right: -3px;
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #C8E66B;
            border: 1.5px solid #171820;
          }

          .mobile-dock-label {
            line-height: 1.1;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
          }
        }

        @media (max-width: 380px) {
          .mobile-bottom-dock {
            left: max(8px, env(safe-area-inset-left, 0px));
            right: max(8px, env(safe-area-inset-right, 0px));
            padding: 5px;
          }
          .mobile-dock-link {
            font-size: 9.5px;
            min-height: 48px;
          }
        }
      ` }} />
    </nav>
  );
}
