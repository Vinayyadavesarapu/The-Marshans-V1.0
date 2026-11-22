/**
 * THE MARSHANS — Shared Firebase Customer Authentication (chipakk-77b99)
 *
 * Safe client-side Firebase Auth handling.
 * Primary login: Phone Number OTP (SMS) + Google Sign-In.
 * Email/password options are removed from the customer interface.
 * Shares the exact same customer identity ecosystem with CHIPAKK with Store 2 scoping.
 */

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { clearMarshansCustomerCache } from '../session/cache';
import {
  getAuth,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  PhoneAuthProvider,
  linkWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  type Auth,
  type User,
  type ConfirmationResult
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.PUBLIC_FIREBASE_API_KEY || "AIzaSyB_0DEb67iAWglUi9a1XCbyOTQ6g2eVDzY",
  authDomain: import.meta.env.PUBLIC_FIREBASE_AUTH_DOMAIN || "chipakk-77b99.firebaseapp.com",
  projectId: import.meta.env.PUBLIC_FIREBASE_PROJECT_ID || "chipakk-77b99",
  storageBucket: import.meta.env.PUBLIC_FIREBASE_STORAGE_BUCKET || "chipakk-77b99.firebasestorage.app",
  messagingSenderId: import.meta.env.PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "869954620444",
  appId: import.meta.env.PUBLIC_FIREBASE_APP_ID || "1:869954620444:web:d12ace45869ad233ace3d9",
  measurementId: import.meta.env.PUBLIC_FIREBASE_MEASUREMENT_ID || "G-EQBMDTE656"
};

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

export function getFirebaseClient(): { app: FirebaseApp; auth: Auth } {
  if (typeof window === 'undefined') {
    throw new Error('Firebase Auth is only accessible in browser environment');
  }

  if (!app) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    auth = getAuth(app);
  }

  return { app, auth: auth! };
}

/**
 * Initialize RecaptchaVerifier for Phone Auth (invisible or visible badge)
 */
export function createRecaptchaVerifier(
  containerIdOrElement: string | HTMLElement,
  options?: {
    size?: 'invisible' | 'normal' | 'compact';
    callback?: (response: any) => void;
    'expired-callback'?: () => void;
  }
): RecaptchaVerifier {
  const { auth } = getFirebaseClient();
  return new RecaptchaVerifier(auth, containerIdOrElement, {
    size: 'invisible',
    ...options
  });
}

/**
 * Send SMS OTP to phone number using Firebase Phone Authentication
 * @param phoneNumber Formatted E.164 phone number (e.g. "+919876543210")
 * @param appVerifier Configured RecaptchaVerifier instance
 */
export async function sendPhoneOtp(
  phoneNumber: string,
  appVerifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  const { auth } = getFirebaseClient();
  return await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
}

/**
 * Verify 6-digit SMS OTP and sign in customer
 */
export async function verifyPhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  const credential = await confirmationResult.confirm(otpCode);
  return credential.user;
}

/**
 * Safely link phone verification to existing Google user without creating duplicate accounts
 */
export async function linkPhoneToCurrentAccount(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  const { auth } = getFirebaseClient();
  if (auth.currentUser) {
    const cred = PhoneAuthProvider.credential(confirmationResult.verificationId, otpCode);
    const linked = await linkWithCredential(auth.currentUser, cred);
    return linked.user;
  }
  const result = await confirmationResult.confirm(otpCode);
  return result.user;
}

/**
 * Sign in using Google OAuth Popup
 */
export async function loginWithGoogle(): Promise<User> {
  const { auth } = getFirebaseClient();
  const provider = new GoogleAuthProvider();
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

/**
 * Sign out customer and wipe local customer cache (cart, address)
 */
export async function logoutCustomer(): Promise<void> {
  const { auth } = getFirebaseClient();
  await signOut(auth);
  clearMarshansCustomerCache();
}

/* Legacy stubs retained for backwards test compatibility only (removed from customer UI) */
export async function loginWithEmail(email: string, pass: string): Promise<User> {
  const { auth } = getFirebaseClient();
  const credential = await signInWithEmailAndPassword(auth, email, pass);
  return credential.user;
}

export async function registerWithEmail(email: string, pass: string): Promise<User> {
  const { auth } = getFirebaseClient();
  const credential = await createUserWithEmailAndPassword(auth, email, pass);
  return credential.user;
}

export async function sendResetPassword(email: string): Promise<void> {
  const { auth } = getFirebaseClient();
  await sendPasswordResetEmail(auth, email);
}

let authInitPromise: Promise<User | null> | null = null;

export function waitForAuthInit(): Promise<User | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if ((window as any).__MOCK_AUTH_USER !== undefined) {
    return Promise.resolve((window as any).__MOCK_AUTH_USER);
  }
  const { auth } = getFirebaseClient();
  if (auth.currentUser) return Promise.resolve(auth.currentUser);

  if (!authInitPromise) {
    authInitPromise = new Promise((resolve) => {
      let resolved = false;
      const done = (u: User | null) => {
        if (!resolved) {
          resolved = true;
          resolve(u);
        }
      };

      if (typeof (auth as any).authStateReady === 'function') {
        (auth as any).authStateReady().then(() => {
          done(auth.currentUser);
        }).catch(() => {
          done(auth.currentUser);
        });
      } else {
        try {
          const unsub = onAuthStateChanged(auth, (user) => {
            try { unsub(); } catch {}
            done(user);
          });
        } catch {
          done(auth.currentUser);
        }
      }

      // Safety timeout so stubbed test runners and disconnected clients never hang
      setTimeout(() => done(auth.currentUser), 150);
    });
  }
  return authInitPromise;
}

export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  if ((window as any).__MOCK_AUTH_USER !== undefined) {
    cb((window as any).__MOCK_AUTH_USER);
    return () => {};
  }
  try {
    const { auth } = getFirebaseClient();
    return onAuthStateChanged(auth, cb);
  } catch (err) {
    console.warn('[Firebase Auth] Initialization deferred:', err);
    return () => {};
  }
}

export async function getCurrentIdToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if ((window as any).__MOCK_AUTH_USER !== undefined) {
    return (window as any).__MOCK_AUTH_USER?.idToken || 'mock_token';
  }
  try {
    const { auth } = getFirebaseClient();
    if (!auth.currentUser) {
      await waitForAuthInit();
    }
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export const onAuthStateChange = subscribeToAuth;
export const logOut = logoutCustomer;
