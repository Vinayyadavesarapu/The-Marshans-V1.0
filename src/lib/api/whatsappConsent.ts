import { apiClient } from './client';

export const WHATSAPP_TX_WORDING_VERSION = 'mrsh_wa_tx_v1_2026_12';
export const WHATSAPP_FB_WORDING_VERSION = 'mrsh_wa_fb_v1_2026_12';
export const WHATSAPP_TX_CONSENT_LABEL =
  'Send me order confirmation and delivery updates on WhatsApp (optional).';

export const GUEST_TOKEN_STORAGE_PREFIX = 'marshans_guest_token_';

export interface WhatsAppConsentPayload {
  order_updates: boolean;
  feedback: false;
  phone?: string;
  wording_version: typeof WHATSAPP_TX_WORDING_VERSION;
  feedback_wording_version: typeof WHATSAPP_FB_WORDING_VERSION;
}

export interface CustomerWhatsAppPreferences {
  success: boolean;
  phone_available?: boolean;
  masked_phone?: string | null;
  opted_out?: boolean;
  opted_out_at?: string | null;
  error?: string;
}

export interface WhatsAppOptOutResult {
  success: boolean;
  order_number?: string;
  opted_out?: boolean;
  outcome?: string;
  masked_phone?: string | null;
  error?: string;
  statusCode?: number;
}

/**
 * Mirrors Stickers backend whatsappConsentService.normalizeWhatsAppPhone:
 * normalizes valid Indian mobile numbers to "91XXXXXXXXXX" and returns null otherwise.
 */
export function normalizeConsentPhone(phone: string | number | null | undefined): string | null {
  if (phone === null || phone === undefined) return null;
  const digits = String(phone).replace(/\D+/g, '');
  if (!digits) return null;

  let local = '';
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    local = digits;
  } else if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    local = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    local = digits.slice(2);
  } else {
    return null;
  }

  return `91${local}`;
}

/**
 * Returns true if an existing bound consent phone is invalidated because the user
 * changed, cleared, or replaced the checkout phone number.
 */
export function hasConsentPhoneChanged(
  boundPhone: string | null | undefined,
  currentPhone: string | null | undefined
): boolean {
  const boundNormalized = normalizeConsentPhone(boundPhone);
  if (!boundNormalized) return false;
  const currentNormalized = normalizeConsentPhone(currentPhone);
  return !currentNormalized || boundNormalized !== currentNormalized;
}

/**
 * Serializes WhatsApp consent for Store 2 checkout endpoints.
 * Feedback consent stays strictly false & hidden until separately approved.
 */
export function buildWhatsAppConsentPayload(input: {
  orderUpdates?: boolean;
  phone?: string | null;
} = {}): WhatsAppConsentPayload {
  const normalizedPhone = normalizeConsentPhone(input.phone);
  const granted = Boolean(input.orderUpdates && normalizedPhone);

  return {
    order_updates: granted,
    feedback: false,
    ...(normalizedPhone ? { phone: normalizedPhone } : {}),
    wording_version: WHATSAPP_TX_WORDING_VERSION,
    feedback_wording_version: WHATSAPP_FB_WORDING_VERSION
  };
}

/**
 * For Razorpay Magic Checkout, checks whether the final customer phone returned
 * by Magic Checkout matches the phone number the user consented with pre-session.
 */
export function didMagicCheckoutConsentPhoneMatch(
  preSessionPhone: string | null | undefined,
  finalPhone: string | null | undefined
): { matched: boolean; preSessionNormalized: string | null; finalNormalized: string | null } {
  const preSessionNormalized = normalizeConsentPhone(preSessionPhone);
  const finalNormalized = normalizeConsentPhone(finalPhone);
  return {
    matched: Boolean(preSessionNormalized && finalNormalized && preSessionNormalized === finalNormalized),
    preSessionNormalized,
    finalNormalized
  };
}

/**
 * Strips any WhatsApp consent keys from Razorpay notes so client gateway notes
 * are never treated or transmitted as consent evidence.
 */
export function stripGuestNotesWhatsAppConsent(
  notes: Record<string, any> | null | undefined
): Record<string, any> | undefined {
  if (!notes || typeof notes !== 'object') return undefined;
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(notes)) {
    if (/whatsapp/i.test(key)) continue;
    cleaned[key] = value;
  }
  return cleaned;
}

export function storeGuestOrderToken(orderNumber: string, token: string): void {
  const cleanOrder = String(orderNumber || '').trim().toUpperCase();
  const cleanToken = String(token || '').trim();
  if (!cleanOrder || !cleanToken || typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(`${GUEST_TOKEN_STORAGE_PREFIX}${cleanOrder}`, cleanToken);
  } catch {}
}

export function getStoredGuestOrderToken(orderNumber: string): string {
  const cleanOrder = String(orderNumber || '').trim().toUpperCase();
  if (!cleanOrder || typeof window === 'undefined' || !window.sessionStorage) return '';
  try {
    return (
      window.sessionStorage.getItem(`${GUEST_TOKEN_STORAGE_PREFIX}${cleanOrder}`) ||
      window.sessionStorage.getItem(`${GUEST_TOKEN_STORAGE_PREFIX}${String(orderNumber || '').trim()}`) ||
      ''
    );
  } catch {
    return '';
  }
}

/**
 * Removes sensitive guestToken / token parameters from the current browser URL
 * without reloading the page, preventing exposure in analytics, Referer headers,
 * or browser history screenshots.
 */
export function stripGuestTokenFromCurrentUrl(): void {
  if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    let modified = false;
    for (const key of ['guestToken', 'guest_order_token', 'token']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        modified = true;
      }
    }
    if (modified) {
      const qs = url.searchParams.toString();
      const nextUrl = `${url.pathname}${qs ? `?${qs}` : ''}${url.hash || ''}`;
      window.history.replaceState(null, '', nextUrl);
    }
  } catch {}
}

export async function getCustomerWhatsAppPreferences(): Promise<CustomerWhatsAppPreferences> {
  try {
    const res = await apiClient<any>('/marshans/whatsapp/preferences');
    if (res && res.success && res.data) {
      return {
        success: true,
        phone_available: Boolean(res.data.phone_available),
        masked_phone: res.data.masked_phone ?? null,
        opted_out: Boolean(res.data.opted_out),
        opted_out_at: res.data.opted_out_at ?? null
      };
    }
    return {
      success: false,
      error: res?.error || 'Unable to load WhatsApp notification preferences.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unable to load WhatsApp notification preferences.'
    };
  }
}

export async function updateCustomerWhatsAppPreferences(
  optedOut: boolean
): Promise<CustomerWhatsAppPreferences> {
  try {
    const res = await apiClient<any>('/marshans/whatsapp/preferences', {
      method: 'PUT',
      body: JSON.stringify({ opted_out: Boolean(optedOut) })
    });
    if (res && res.success && res.data) {
      return {
        success: true,
        phone_available: true,
        masked_phone: res.data.masked_phone ?? null,
        opted_out: Boolean(res.data.opted_out)
      };
    }
    return {
      success: false,
      error: res?.error || 'Unable to update WhatsApp notification preferences.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unable to update WhatsApp notification preferences.'
    };
  }
}

export async function optOutGuestWhatsApp(params: {
  orderNumber: string;
  guestOrderToken?: string;
}): Promise<WhatsAppOptOutResult> {
  const cleanOrder = String(params.orderNumber || '').trim();
  const cleanToken = String(params.guestOrderToken || '').trim();
  if (!cleanOrder) {
    return { success: false, error: 'Order number is required to opt out of WhatsApp updates.' };
  }

  try {
    const headers: Record<string, string> = {};
    if (cleanToken) {
      headers['X-Guest-Order-Token'] = cleanToken;
    }
    const res = await apiClient<any>('/marshans/whatsapp/opt-out', {
      method: 'POST',
      headers,
      body: JSON.stringify({ order_number: cleanOrder })
    });

    if (res && res.success && res.data) {
      return {
        success: true,
        order_number: res.data.order_number || cleanOrder,
        opted_out: Boolean(res.data.opted_out ?? true),
        outcome: res.data.outcome,
        masked_phone: res.data.masked_phone ?? null
      };
    }

    return {
      success: false,
      error: res?.error || 'Unable to process WhatsApp opt-out for this order.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unable to process WhatsApp opt-out for this order.'
    };
  }
}
