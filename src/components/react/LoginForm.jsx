import React, { useState } from 'react';
import { loginWithGoogle } from '../../lib/firebase/client';
import { syncCustomerSession } from '../../lib/api/customer';
import { addToCart } from '../../lib/api/cart';
import { getSafeRedirect } from '../../lib/auth/safeRedirect';
import { PENDING_CART_ITEM_KEY } from '../../lib/session/cache';

export default function LoginForm() {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const getRedirect = () => {
    if (typeof window === 'undefined') return '/account';
    const params = new URLSearchParams(window.location.search);
    return getSafeRedirect(params.get('redirect'));
  };

  const postLoginRedirect = async (user) => {
    if (user) {
      await syncCustomerSession(user).catch(() => {});
    }

    if (typeof window !== 'undefined') {
      try {
        const pendingRaw = sessionStorage.getItem(PENDING_CART_ITEM_KEY);
        if (pendingRaw) {
          const pendingItem = JSON.parse(pendingRaw);
          sessionStorage.removeItem(PENDING_CART_ITEM_KEY);
          await addToCart(pendingItem);
          window.location.href = '/cart';
          return;
        }
      } catch (err) {
        console.warn('Pending cart restoration notice:', err);
      }
    }
    window.location.href = getRedirect();
  };

  const handleGoogleLogin = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const user = await loginWithGoogle();
      await postLoginRedirect(user);
    } catch (err) {
      console.error('Google sign-in error:', err);
      if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
        setError(err.message || 'Google sign-in encountered an issue. Please try again.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="auth-card">
      <div className="auth-card-header">
        <span className="auth-badge">COLLECTOR ACCESS</span>
        <h2 className="auth-title">SIGN IN OR REGISTER</h2>
        <p className="auth-sub">
          Sign in with your Google account to inspect order dispatches, live 3D print queues, and saved delivery addresses.
        </p>
      </div>

      {error && (
        <div className="auth-alert alert-error" role="alert">
          <span className="alert-icon">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {/* Google Authentication Button */}
      <div className="google-auth-wrapper">
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={googleLoading}
          className="google-btn"
          aria-label="Continue with Google"
        >
          <svg width="20" height="20" viewBox="0 0 24 24">
            <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z"/>
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z"/>
            <path fill="#FBBC05" d="M5.6 14.8c-.3-.8-.4-1.8-.4-2.8 0-1 .1-1.9.4-2.8L1.9 6.3C.7 8.7 0 10.3 0 12s.7 3.3 1.9 5.7l3.7-2.9z"/>
            <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z"/>
          </svg>
          <span className="google-btn-text">
            {googleLoading ? 'Connecting to Google...' : 'Continue with Google'}
          </span>
        </button>
      </div>

      <div className="auth-features-list">
        <div className="auth-feature-item">
          <span className="feature-icon">⚡</span>
          <span>Instant single-click collector authentication</span>
        </div>
        <div className="auth-feature-item">
          <span className="feature-icon">📦</span>
          <span>Live manufacturing queue & courier tracking</span>
        </div>
        <div className="auth-feature-item">
          <span className="feature-icon">🔒</span>
          <span>Store 2 isolated & secure customer session</span>
        </div>
      </div>

      <div className="auth-card-footer">
        <span className="auth-secure-note">
          Signing in automatically creates or links your Marshan Collector ID.
        </span>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .auth-card {
          background: #ffffff;
          border-radius: 16px;
          border: 1px solid rgba(0, 0, 0, 0.08);
          padding: clamp(28px, 5vw, 44px);
          max-width: 460px;
          margin: 0 auto;
          box-shadow: 0 16px 40px rgba(0, 0, 0, 0.05);
          text-align: center;
        }

        .auth-card-header {
          margin-bottom: 24px;
        }

        .auth-badge {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.16em;
          color: #71717a;
          text-transform: uppercase;
          display: block;
          margin-bottom: 8px;
        }

        .auth-title {
          font-family: var(--font-display, Impact, sans-serif);
          font-size: 28px;
          letter-spacing: 0.05em;
          color: #09090b;
          margin: 0 0 8px 0;
          text-transform: uppercase;
        }

        .auth-sub {
          font-size: 13px;
          color: #71717a;
          margin: 0;
          line-height: 1.5;
        }

        .auth-alert {
          padding: 12px 16px;
          border-radius: 8px;
          font-size: 13px;
          line-height: 1.4;
          margin-bottom: 20px;
          display: flex;
          align-items: flex-start;
          gap: 10px;
          text-align: left;
        }

        .alert-icon {
          font-size: 15px;
          line-height: 1;
        }

        .alert-error {
          background-color: #fef2f2;
          color: #b91c1c;
          border: 1px solid #fecaca;
        }

        .google-auth-wrapper {
          margin: 8px 0 24px 0;
        }

        .google-btn {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 14px 20px;
          background: #ffffff;
          border: 1px solid rgba(0, 0, 0, 0.18);
          border-radius: 10px;
          font-size: 15px;
          font-weight: 700;
          color: #18181b;
          cursor: pointer;
          transition: all 0.15s ease;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.04);
        }

        .google-btn:hover:not(:disabled) {
          background: #f8fafc;
          border-color: #09090b;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
        }

        .google-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .google-btn-text {
          letter-spacing: 0.02em;
        }

        .auth-features-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: #fafafa;
          border: 1px solid rgba(0, 0, 0, 0.05);
          border-radius: 10px;
          padding: 14px 16px;
          text-align: left;
          margin-bottom: 20px;
        }

        .auth-feature-item {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 12px;
          color: #52525b;
          font-weight: 500;
        }

        .feature-icon {
          font-size: 14px;
        }

        .auth-card-footer {
          padding-top: 16px;
          border-top: 1px solid rgba(0, 0, 0, 0.06);
        }

        .auth-secure-note {
          font-size: 11px;
          color: #71717a;
          font-weight: 500;
        }
      ` }} />
    </div>
  );
}
