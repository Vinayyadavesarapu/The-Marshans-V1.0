/**
 * THE MARSHANS — Customer Payment Service Layer (Razorpay Integration)
 *
 * Interacts with backend payment endpoints:
 *   POST /api/payments/create  -> Authoritative Razorpay order initiation
 *   POST /api/payments/verify  -> Cryptographic signature verification
 *   GET  /api/payments/status  -> Payment status query
 *
 * Enforces:
 * - Public key only in the browser (RAZORPAY_KEY_SECRET never in frontend)
 * - Authoritative backend totals and paise calculations
 * - Idempotent, safe payment state handling
 */

import { apiClient } from './client';
import {
  buildWhatsAppConsentPayload,
  didMagicCheckoutConsentPhoneMatch,
  stripGuestNotesWhatsAppConsent
} from './whatsappConsent';

export interface PaymentOrderInitResult {
  success: boolean;
  already_paid?: boolean;
  key_id?: string;
  gateway_order_id?: string;
  amount?: number; // amount in paise
  currency?: string;
  order_id?: number | string;
  order_number?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  checkout_config_id?: string;
  error?: string;
}

export interface PaymentVerificationPayload {
  order_id: number | string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface PaymentVerificationResult {
  success: boolean;
  payment_status?: string;
  order_id?: number | string;
  order_number?: string;
  customer_phone?: string;
  shipping_address?: Record<string, any>;
  consent_phone_matched?: boolean;
  whatsapp_consent_effective?: boolean;
  error?: string;
}

/**
 * Dynamically loads the official Razorpay Standard Checkout SDK into the DOM
 */
export function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      return resolve(false);
    }
    if ((window as any).Razorpay) {
      return resolve(true);
    }

    const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Create or reuse a Razorpay Gateway Order via authoritative backend API
 */
export async function createPaymentOrder(orderId: number | string): Promise<PaymentOrderInitResult> {
  const rawId = typeof orderId === 'string' ? orderId.trim() : orderId;
  const numId = Number(rawId);
  const isNumeric = Number.isInteger(numId) && numId > 0;
  const isCfOrder = typeof rawId === 'string' && rawId.startsWith('CF-');

  if (!isNumeric && !isCfOrder) {
    return { success: false, error: 'A valid order ID or order number is required to initiate payment.' };
  }

  try {
    const res = await apiClient<any>('/payments/create', {
      method: 'POST',
      body: JSON.stringify({ order_id: isNumeric ? numId : rawId })
    });

    if (res && res.success && res.data) {
      return {
        success: true,
        already_paid: Boolean(res.data.already_paid),
        key_id: res.data.key_id,
        gateway_order_id: res.data.gateway_order_id,
        amount: res.data.amount,
        currency: res.data.currency || 'INR',
        order_id: res.data.order_id || (isNumeric ? numId : rawId),
        order_number: res.data.order_number,
        checkout_config_id: res.data.checkout_config_id,
        prefill: res.data.prefill
      };
    }

    return {
      success: false,
      error: res?.error || 'Unable to initialize secure payment session.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Payment initiation failed due to a network error.'
    };
  }
}

/**
 * Verify Razorpay cryptographic signature on backend
 */
export async function verifyPaymentSignature(payload: PaymentVerificationPayload): Promise<PaymentVerificationResult> {
  try {
    const rawId = typeof payload.order_id === 'string' ? payload.order_id.trim() : payload.order_id;
    const numId = Number(rawId);
    const isNumeric = Number.isInteger(numId) && numId > 0;
    const orderIdentifier = isNumeric ? numId : rawId;

    const res = await apiClient<any>('/payments/verify', {
      method: 'POST',
      body: JSON.stringify({
        order_id: orderIdentifier,
        razorpay_order_id: payload.razorpay_order_id,
        razorpay_payment_id: payload.razorpay_payment_id,
        razorpay_signature: payload.razorpay_signature
      })
    });

    if (res && res.success && res.data) {
      return {
        success: true,
        payment_status: res.data.payment_status || 'paid',
        order_id: res.data.order_id || orderIdentifier,
        order_number: res.data.order_number
      };
    }

    return {
      success: false,
      error: res?.error || 'Payment verification failed. Please contact customer support.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Payment signature verification encountered a server error.'
    };
  }
}

export async function createMarshansDirectOrder(payload: Record<string, any>): Promise<any> {
  try {
    const res = await apiClient<any>('/marshans/checkout/order', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res && res.success && res.data) {
      return { success: true, data: res.data };
    }
    return { success: false, error: res?.error || 'Failed to place order.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to connect to checkout service.' };
  }
}

export async function createMarshansGuestPayment(orderId: number | string, guestOrderToken: string): Promise<PaymentOrderInitResult> {
  try {
    const res = await apiClient<any>('/marshans/checkout/payment/create', {
      method: 'POST',
      body: JSON.stringify({ order_id: orderId, guest_order_token: guestOrderToken })
    });
    if (res && res.success && res.data) {
      return {
        success: true,
        key_id: res.data.key_id,
        gateway_order_id: res.data.gateway_order_id,
        amount: res.data.amount,
        currency: res.data.currency || 'INR',
        order_id: res.data.order_id,
        order_number: res.data.order_number,
        checkout_config_id: res.data.checkout_config_id
      };
    }
    return { success: false, error: res?.error || 'Failed to initialize payment.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to initialize payment.' };
  }
}

export async function verifyMarshansGuestPayment(payload: PaymentVerificationPayload & { guest_order_token: string }): Promise<PaymentVerificationResult> {
  try {
    const res = await apiClient<any>('/marshans/checkout/payment/verify', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res && res.success && res.data) {
      return {
        success: true,
        payment_status: res.data.payment_status || 'paid',
        order_id: res.data.order_id || payload.order_id,
        order_number: res.data.order_number
      };
    }
    return { success: false, error: res?.error || 'Payment verification failed.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Payment verification failed.' };
  }
}

export async function createMagicOrder(
  payload: Record<string, any>,
  whatsappConsent?: { orderUpdates?: boolean; phone?: string }
): Promise<any> {
  try {
    const cleanedNotes = stripGuestNotesWhatsAppConsent(payload?.notes);
    const consentInput = whatsappConsent
      ? {
          orderUpdates: Boolean(whatsappConsent.orderUpdates),
          phone: whatsappConsent.phone ?? payload?.shipping_address?.phone ?? payload?.customer_phone
        }
      : {
          orderUpdates: Boolean(payload?.whatsapp_consent?.order_updates),
          phone:
            payload?.whatsapp_consent?.phone ??
            payload?.shipping_address?.phone ??
            payload?.customer_phone
        };

    const sanitizedPayload: Record<string, any> = {
      ...payload,
      ...(cleanedNotes ? { notes: cleanedNotes } : {}),
      whatsapp_consent: buildWhatsAppConsentPayload(consentInput)
    };
    if (!cleanedNotes && 'notes' in sanitizedPayload) {
      delete sanitizedPayload.notes;
    }

    const res = await apiClient<any>('/marshans/checkout/magic-order', {
      method: 'POST',
      body: JSON.stringify(sanitizedPayload)
    });
    if (res && res.success && res.data) {
      return { success: true, data: res.data };
    }
    return { success: false, error: res?.error || 'Failed to create Magic Checkout session.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to initialize Magic Checkout.' };
  }
}

export async function verifyMagicOrder(
  payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  },
  consentContext?: {
    preSessionConsentGranted?: boolean;
    preSessionPhone?: string;
    finalPhone?: string;
  }
): Promise<PaymentVerificationResult> {
  try {
    const res = await apiClient<any>('/marshans/checkout/magic-verify', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res && res.success && res.data) {
      const finalPhone =
        res.data.customer_phone ||
        res.data.shipping_address?.phone ||
        consentContext?.finalPhone ||
        null;
      const phoneCheck = finalPhone
        ? didMagicCheckoutConsentPhoneMatch(consentContext?.preSessionPhone, finalPhone)
        : null;
      const consentPhoneMatched =
        phoneCheck && consentContext?.preSessionPhone ? phoneCheck.matched : undefined;
      const whatsappConsentEffective =
        typeof res.data.whatsapp_opt_in === 'boolean'
          ? res.data.whatsapp_opt_in
          : phoneCheck
            ? Boolean(consentContext?.preSessionConsentGranted && phoneCheck.matched)
            : undefined;

      return {
        success: true,
        payment_status: res.data.payment_status || 'paid',
        order_id: res.data.order_id,
        order_number: res.data.order_number,
        ...(finalPhone ? { customer_phone: finalPhone } : {}),
        ...(res.data.shipping_address ? { shipping_address: res.data.shipping_address } : {}),
        ...(consentPhoneMatched !== undefined ? { consent_phone_matched: consentPhoneMatched } : {}),
        ...(whatsappConsentEffective !== undefined
          ? { whatsapp_consent_effective: whatsappConsentEffective }
          : {})
      };
    }
    return { success: false, error: res?.error || 'Magic Checkout verification failed.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Magic Checkout verification error.' };
  }
}

export async function getMarshansCheckoutOrderConfirmation(orderNumber: string, guestToken: string = ''): Promise<any> {
  try {
    const cleanNum = encodeURIComponent(String(orderNumber || '').trim());
    const cleanToken = String(guestToken || '').trim();
    const res = await apiClient<any>(`/marshans/checkout/order/${cleanNum}`, {
      headers: cleanToken ? { 'X-Guest-Order-Token': cleanToken } : undefined
    });
    if (res && res.success && res.data) {
      return { success: true, data: res.data };
    }
    return { success: false, error: res?.error || 'Order confirmation not found.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load order confirmation.' };
  }
}
