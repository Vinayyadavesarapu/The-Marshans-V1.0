import React, { useState, useEffect } from 'react';
import { onAuthStateChange, logOut } from '../../lib/firebase/client';

export default function HeaderUserNav() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChange((currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleSignOut = async () => {
    try {
      await logOut();
      setMenuOpen(false);
      window.location.href = '/';
    } catch (err) {
      console.error('Sign out failed', err);
    }
  };

  if (loading) {
    return (
      <>
        <div className="header-user-placeholder" aria-hidden="true" />
        <style dangerouslySetInnerHTML={{ __html: `
          .header-user-placeholder {
            width: 96px;
            height: 38px;
            border-radius: 9999px;
            background: rgba(255, 255, 255, 0.32);
            border: 1px solid rgba(23, 24, 32, 0.08);
            box-sizing: border-box;
          }
          @media (max-width: 768px) {
            .header-user-placeholder {
              width: 44px;
              height: 44px;
            }
          }
        ` }} />
      </>
    );
  }

  if (!user) {
    return (
      <a href="/login" className="header-user-btn" aria-label="Sign In">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
        <span className="user-btn-label">Sign In</span>
        <style dangerouslySetInnerHTML={{ __html: `
          .header-user-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 8px 14px;
            border-radius: 9999px;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            color: #18181b;
            background: rgba(0, 0, 0, 0.04);
            border: 1px solid rgba(0, 0, 0, 0.06);
            transition: all 0.15s ease;
          }
          .header-user-btn:hover {
            background: rgba(0, 0, 0, 0.08);
            border-color: rgba(0, 0, 0, 0.12);
          }
          @media (max-width: 640px) {
            .user-btn-label {
              display: none;
            }
            .header-user-btn {
              padding: 10px;
              width: 38px;
              height: 38px;
              justify-content: center;
            }
          }
        ` }} />
      </a>
    );
  }

  const initial = (user.displayName || user.phoneNumber || user.email || 'M').charAt(0).toUpperCase();

  return (
    <div className="user-menu-container">
      <button
        type="button"
        onClick={() => setMenuOpen(!menuOpen)}
        className="user-avatar-btn"
        aria-label="User menu"
      >
        <span className="user-initial">{initial}</span>
      </button>

      {menuOpen && (
        <>
          <div className="user-menu-backdrop" onClick={() => setMenuOpen(false)} />
          <div className="user-dropdown">
            <div className="user-dropdown-header">
              <span className="user-name">{user.displayName || user.phoneNumber || 'Marshan Collector'}</span>
              <span className="user-email">{user.phoneNumber || user.email}</span>
            </div>
            <div className="user-dropdown-divider" />
            <a href="/account" className="user-dropdown-item" onClick={() => setMenuOpen(false)}>
              My Account
            </a>
            <a href="/account/orders" className="user-dropdown-item" onClick={() => setMenuOpen(false)}>
              Orders & Tracking
            </a>
            <a href="/account/profile" className="user-dropdown-item" onClick={() => setMenuOpen(false)}>
              Shipping Addresses
            </a>
            <div className="user-dropdown-divider" />
            <button type="button" onClick={handleSignOut} className="user-dropdown-item signout-item">
              Sign Out
            </button>
          </div>
        </>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .user-menu-container {
          position: relative;
        }

        .user-avatar-btn {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          background: linear-gradient(180deg, #6452DC 0%, #5946D2 100%);
          color: #FFFFFF;
          border: 1.5px solid rgba(255, 255, 255, 0.9);
          box-shadow:
            0 6px 14px -4px rgba(89, 70, 210, 0.42),
            inset 0 1px 0 rgba(255, 255, 255, 0.25);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: transform 0.15s ease, box-shadow 0.2s ease;
        }

        .user-avatar-btn:hover {
          transform: translateY(-1px) scale(1.03);
        }

        .user-initial {
          font-family: var(--font-display, Impact, sans-serif);
          font-size: 16px;
          line-height: 1;
        }

        .user-menu-backdrop {
          position: fixed;
          inset: 0;
          z-index: 100;
        }

        .user-dropdown {
          position: absolute;
          top: calc(100% + 10px);
          right: 0;
          width: 232px;
          max-width: calc(100vw - 24px);
          background: linear-gradient(155deg, rgba(255, 255, 255, 0.95) 0%, rgba(244, 240, 232, 0.9) 100%);
          backdrop-filter: blur(20px) saturate(165%);
          -webkit-backdrop-filter: blur(20px) saturate(165%);
          border: 1px solid rgba(216, 209, 198, 0.85);
          border-radius: 20px;
          box-shadow:
            0 18px 40px -10px rgba(23, 24, 32, 0.18),
            0 4px 12px -2px rgba(23, 24, 32, 0.08),
            inset 0 1px 0 #ffffff;
          z-index: 101;
          padding: 8px;
          display: flex;
          flex-direction: column;
        }

        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
          .user-dropdown {
            background: #FFFFFF;
          }
        }

        .user-dropdown-header {
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
        }

        .user-name {
          font-weight: 800;
          font-size: 13px;
          color: #171820;
        }

        .user-email {
          font-size: 11px;
          color: #545666;
          margin-top: 2px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .user-dropdown-divider {
          height: 1px;
          background: rgba(23, 24, 32, 0.09);
          margin: 6px 8px;
        }

        .user-dropdown-item {
          padding: 9px 12px;
          border-radius: 12px;
          font-size: 13px;
          font-weight: 600;
          color: #171820;
          text-align: left;
          background: none;
          border: none;
          cursor: pointer;
          text-decoration: none;
          display: block;
          transition: background-color 0.15s ease, color 0.15s ease;
        }

        .user-dropdown-item:hover {
          background-color: rgba(89, 70, 210, 0.08);
          color: #5946D2;
        }

        .signout-item {
          color: #DC2626;
          font-weight: 700;
        }

        .signout-item:hover {
          background-color: rgba(220, 38, 38, 0.09);
          color: #B91C1C;
        }
      ` }} />
    </div>
  );
}
