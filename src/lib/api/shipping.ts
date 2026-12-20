/**
 * THE MARSHANS — Customer Shipping Service Layer (Store 2)
 *
 * Source of truth: Backend store settings & shipping policy (/api/settings).
 * Strictly consumes backend calculation. Does NOT hardcode fees, thresholds, or rules.
 *
 * Architecture is cleanly separated so future delivery-partner calculations
 * can replace or extend the backend policy without touching UI components.
 */

import { apiClient } from './client';

export interface ShippingPolicy {
  storeId: number;
  standardFee: number; // in rupees
  codFee?: number; // in rupees
  freeShippingEnabled: boolean;
  freeShippingThreshold: number; // in rupees (0 if none)
  freeShippingCalculation?: string;
  source: 'api' | 'cache' | 'default';
}

export interface ShippingCalculation {
  subtotal: number;
  shipping: number; // in rupees
  total: number; // in rupees
  isFreeShipping: boolean;
  freeShippingEnabled: boolean;
  freeShippingThreshold: number;
  amountNeededForFreeShipping: number;
  progressPercent: number;
}

const LEGACY_SHIPPING_POLICY_STORAGE_KEY = 'marshans_shipping_policy';
const SHIPPING_POLICY_STORAGE_KEY = 'marshans_shipping_policy_v2';

// In-memory cache
let inMemoryPolicy: ShippingPolicy | null = null;
let activeFetchPromise: Promise<ShippingPolicy> | null = null;

/**
 * Returns currently cached shipping policy synchronously (for instant UI render).
 * Evicts legacy v1 sessionStorage cache that may hold stale ₹50 defaults.
 */
export function getCachedShippingPolicy(): ShippingPolicy {
  if (inMemoryPolicy) return inMemoryPolicy;

  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(LEGACY_SHIPPING_POLICY_STORAGE_KEY);
      const raw = sessionStorage.getItem(SHIPPING_POLICY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.standardFee === 'number') {
          const cachedPolicy: ShippingPolicy = { ...parsed, source: 'cache' };
          inMemoryPolicy = cachedPolicy;
          return cachedPolicy;
        }
      }
    } catch {}
  }

  return {
    storeId: 2,
    standardFee: 80,
    codFee: 40,
    freeShippingEnabled: false,
    freeShippingThreshold: 0,
    source: 'default'
  };
}

/**
 * Saves policy to memory, sessionStorage, and emits event if changed.
 */
function setCachedPolicy(policy: ShippingPolicy): void {
  inMemoryPolicy = policy;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(SHIPPING_POLICY_STORAGE_KEY, JSON.stringify(policy));
      window.dispatchEvent(new CustomEvent('marshans:shipping-policy-updated', { detail: policy }));
    } catch {}
  }
}

/**
 * Fetches authoritative shipping policy from backend /api/settings.
 * Single source of truth across shopping bag and checkout.
 */
export async function getShippingPolicy(forceRefresh = false): Promise<ShippingPolicy> {
  if (!forceRefresh && inMemoryPolicy && inMemoryPolicy.source === 'api') {
    return inMemoryPolicy;
  }

  if (!forceRefresh && activeFetchPromise) {
    return activeFetchPromise;
  }

  activeFetchPromise = (async () => {
    try {
      const res = await apiClient<any>('/settings');
      if (res && res.success && res.data?.settings) {
        const s = res.data.settings;

        // Resolve standard fee in rupees (paise conversion if needed)
        const feeRupees = typeof s.shipping_fee_rupees === 'number'
          ? s.shipping_fee_rupees
          : (typeof s.shipping_fee === 'number' ? Math.round(s.shipping_fee / 100) : 80);

        const codFeeRupees = typeof s.cod_fee_rupees === 'number'
          ? s.cod_fee_rupees
          : (typeof s.cod_fee === 'number' ? Math.round(s.cod_fee / 100) : 40);

        // Resolve free shipping threshold in rupees
        const thresholdRupees = typeof s.free_shipping_threshold_rupees === 'number'
          ? s.free_shipping_threshold_rupees
          : (typeof s.free_shipping_threshold === 'number' ? Math.round(s.free_shipping_threshold / 100) : 0);

        // Free shipping is enabled ONLY when backend says enabled AND threshold > 0
        const freeEnabled = Boolean(s.free_shipping_enabled && thresholdRupees > 0);

        const policy: ShippingPolicy = {
          storeId: Number(s.store_id) || 2,
          standardFee: feeRupees,
          codFee: codFeeRupees,
          freeShippingEnabled: freeEnabled,
          freeShippingThreshold: thresholdRupees,
          freeShippingCalculation: s.free_shipping_calculation || 'gross_subtotal',
          source: 'api'
        };

        setCachedPolicy(policy);
        return policy;
      }
    } catch (err) {
      console.warn('[Shipping] Failed to load store shipping settings from API:', err);
    }

    const fallback = getCachedShippingPolicy();
    return fallback;
  })();

  try {
    return await activeFetchPromise;
  } finally {
    activeFetchPromise = null;
  }
}

/**
 * Authoritative client shipping calculation using backend-provided policy.
 * Used identically by Shopping Bag, Checkout, and Order confirmation.
 */
export function calculateShipping(
  subtotal: number,
  policy: ShippingPolicy = getCachedShippingPolicy()
): ShippingCalculation {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);

  if (safeSubtotal === 0) {
    return {
      subtotal: 0,
      shipping: 0,
      total: 0,
      isFreeShipping: false,
      freeShippingEnabled: policy.freeShippingEnabled,
      freeShippingThreshold: policy.freeShippingThreshold,
      amountNeededForFreeShipping: policy.freeShippingThreshold,
      progressPercent: 0
    };
  }

  // Qualifies for free delivery if backend enabled it and subtotal meets threshold,
  // or if standard fee is configured as 0.
  const qualifiesForFree =
    (policy.freeShippingEnabled && policy.freeShippingThreshold > 0 && safeSubtotal >= policy.freeShippingThreshold) ||
    policy.standardFee === 0;

  const shipping = qualifiesForFree ? 0 : policy.standardFee;
  const total = safeSubtotal + shipping;

  const amountNeeded = (policy.freeShippingEnabled && policy.freeShippingThreshold > 0)
    ? Math.max(0, policy.freeShippingThreshold - safeSubtotal)
    : 0;

  const progressPercent = (policy.freeShippingEnabled && policy.freeShippingThreshold > 0)
    ? Math.min(100, Math.round((safeSubtotal / policy.freeShippingThreshold) * 100))
    : 0;

  return {
    subtotal: safeSubtotal,
    shipping,
    total,
    isFreeShipping: qualifiesForFree,
    freeShippingEnabled: policy.freeShippingEnabled,
    freeShippingThreshold: policy.freeShippingThreshold,
    amountNeededForFreeShipping: amountNeeded,
    progressPercent
  };
}

export type ServiceabilityStatus = 'serviceable' | 'not_serviceable' | 'unavailable' | 'invalid_pin';

export const SERVICEABILITY_MESSAGES: Record<ServiceabilityStatus, string> = {
  serviceable: 'Delivery is available for this PIN code.',
  not_serviceable: 'Delivery is not available for this PIN code.',
  unavailable: 'Shipping serviceability is temporarily unavailable. Please try again later.',
  invalid_pin: 'Please enter a valid 6-digit PIN code.'
};

/** Exactly six numeric digits. */
export function isValidPincode(pincode: string): boolean {
  return /^\d{6}$/.test(String(pincode || '').trim());
}

/** Keeps only digits and caps the value at six characters (for the PIN input). */
export function sanitizePincodeInput(value: string): string {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}

export interface ShiprocketQuote {
  success: boolean;
  available?: boolean;
  pincode: string;
  serviceable: boolean;
  shipping_fee_paise: number;
  shipping_fee_rupees: number;
  cod_available: boolean;
  cod_fee_paise: number;
  cod_fee_rupees: number;
  cod_unavailable_reason?: string | null;
  cod_max_amount_rupees?: number | null;
  courier_name?: string | null;
  etd?: string | null;
  rate_source?: string;
  error_type?: 'invalid_pin' | 'not_serviceable' | 'unavailable';
  error?: string;
}

/**
 * Fetch live Shiprocket shipping rate, courier serviceability & COD eligibility for Store 2.
 * Works cleanly for both Guest and Logged-In buyers.
 */
export async function fetchShiprocketQuote(params: {
  pincode: string;
  state?: string;
  items?: Array<{ product_id: number; quantity: number; price?: number }>;
  customForgeItems?: Array<Record<string, any>>;
  subtotalPaise?: number;
  weightGrams?: number;
  allowCod?: boolean;
}): Promise<ShiprocketQuote> {
  const cleanPin = sanitizePincodeInput(params.pincode);
  if (!isValidPincode(cleanPin)) {
    return {
      success: false,
      available: false,
      pincode: cleanPin,
      serviceable: false,
      shipping_fee_paise: 0,
      shipping_fee_rupees: 0,
      cod_available: false,
      cod_fee_paise: 0,
      cod_fee_rupees: 0,
      error_type: 'invalid_pin',
      error: SERVICEABILITY_MESSAGES.invalid_pin
    };
  }

  try {
    const res = await apiClient<any>('/marshans/shipping/quote', {
      method: 'POST',
      body: JSON.stringify({
        pincode: cleanPin,
        state: params.state || '',
        items: params.items,
        custom_forge_items: params.customForgeItems,
        subtotal_paise: params.subtotalPaise,
        weight_grams: params.weightGrams,
        allow_cod: params.allowCod !== false
      })
    });

    if (res && res.success && res.data) {
      const rateSource = res.data.rate_source || 'shiprocket';
      const providerUnavailable =
        res.data.available === false ||
        rateSource === 'shiprocket_unavailable' ||
        rateSource === 'shiprocket_unconfigured' ||
        rateSource === 'shiprocket_auth_failed' ||
        rateSource === 'shiprocket_timeout';

      if (providerUnavailable) {
        return {
          success: false,
          available: false,
          pincode: cleanPin,
          serviceable: false,
          shipping_fee_paise: 0,
          shipping_fee_rupees: 0,
          cod_available: false,
          cod_fee_paise: 0,
          cod_fee_rupees: 0,
          rate_source: rateSource,
          error_type: 'unavailable',
          error: res.data.error || res.message || SERVICEABILITY_MESSAGES.unavailable
        };
      }

      const isSvc = Boolean(res.data.serviceable);
      return {
        success: true,
        available: true,
        pincode: cleanPin,
        serviceable: isSvc,
        shipping_fee_paise: Number(res.data.shipping_fee_paise) || 0,
        shipping_fee_rupees: Number(res.data.shipping_fee_rupees) || 0,
        cod_available: Boolean(res.data.cod_available),
        cod_fee_paise: Number(res.data.cod_fee_paise) || 0,
        cod_fee_rupees: Number(res.data.cod_fee_rupees) || 0,
        cod_unavailable_reason: res.data.cod_unavailable_reason || null,
        cod_max_amount_rupees: res.data.cod_max_amount_rupees || null,
        courier_name: res.data.courier_name || null,
        etd: res.data.etd || null,
        rate_source: rateSource,
        ...(isSvc ? {} : {
          error_type: 'not_serviceable',
          error: `Delivery is not available for PIN code ${cleanPin}.`
        })
      };
    }

    return {
      success: false,
      available: false,
      pincode: cleanPin,
      serviceable: false,
      shipping_fee_paise: 0,
      shipping_fee_rupees: 0,
      cod_available: false,
      cod_fee_paise: 0,
      cod_fee_rupees: 0,
      rate_source: res?.data?.rate_source || 'shiprocket_unavailable',
      error_type: 'unavailable',
      error: res?.error || SERVICEABILITY_MESSAGES.unavailable
    };
  } catch (err: any) {
    return {
      success: false,
      available: false,
      pincode: cleanPin,
      serviceable: false,
      shipping_fee_paise: 0,
      shipping_fee_rupees: 0,
      cod_available: false,
      cod_fee_paise: 0,
      cod_fee_rupees: 0,
      rate_source: 'shiprocket_unavailable',
      error_type: 'unavailable',
      error: err?.message || SERVICEABILITY_MESSAGES.unavailable
    };
  }
}
