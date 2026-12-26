/**
 * THE MARSHANS — Orders Service Layer (Production Mode)
 *
 * Connects directly to live backend API at https://api.chipakk.shop/api/orders
 * Injects X-Store-ID: 2, X-Store-Code: marshans, and Bearer token automatically.
 * Zero fake orders, zero synthetic order numbers.
 */

import { apiClient } from './client';
import {
  normalizeOrder,
  normalizeOrdersResponse,
  type Order,
  type OrdersPage
} from './orderMapper';

export type { Order, OrderItem, OrdersPage } from './orderMapper';

export interface OrdersQuery {
  limit?: number;
  offset?: number;
}

/**
 * Backend list endpoint: GET /orders (auth + X-Store-ID: 2 scope it to THIS customer's store-2 orders).
 * There is no /orders/my-orders route; that path is matched by /orders/:id and 404s.
 */
export function buildOrdersPath(query: OrdersQuery = {}): string {
  const params: string[] = [];
  if (Number.isInteger(query.limit) && (query.limit as number) > 0) params.push(`limit=${query.limit}`);
  if (Number.isInteger(query.offset) && (query.offset as number) >= 0) params.push(`offset=${query.offset}`);
  return params.length ? `/orders?${params.join('&')}` : '/orders';
}

/**
 * Fetch one page of the authenticated customer's order history, normalized for the UI.
 */
export async function getOrdersPage(query: OrdersQuery = {}): Promise<OrdersPage & { error?: string }> {
  try {
    const res = await apiClient<any>(buildOrdersPath(query));
    if (res && res.success && res.data) {
      return normalizeOrdersResponse(res.data);
    }
    if (res && !res.success && res.error) {
      return { orders: [], total: 0, limit: 0, offset: 0, error: res.error };
    }
  } catch (err: any) {
    console.error('Failed to retrieve customer orders:', err);
    return { orders: [], total: 0, limit: 0, offset: 0, error: err?.message || 'Network connection failed' };
  }
  return { orders: [], total: 0, limit: 0, offset: 0 };
}

export async function getCustomerOrders(query: OrdersQuery = {}): Promise<Order[]> {
  return (await getOrdersPage(query)).orders;
}

export async function getOrders(query: OrdersQuery = {}): Promise<OrdersPage & { error?: string }> {
  return getOrdersPage(query);
}

/**
 * Fetch single order by ID or order number from production backend (ownership + store enforced server-side)
 */
export async function getOrderById(orderId: string | number): Promise<Order | null> {
  const clean = String(orderId).trim();
  if (!clean) return null;

  try {
    const res = await apiClient<any>(`/orders/${encodeURIComponent(clean)}`);
    if (res && res.success && res.data) {
      return normalizeOrder(res.data);
    }
  } catch (err) {
    console.error('Failed to retrieve order by ID:', err);
  }
  return null;
}

/**
 * Submit order to production backend.
 * Returns authoritative backend result only.
 */
export async function createOrder(orderPayload: any): Promise<{
  success: boolean;
  orderId?: number | string;
  orderNumber?: string;
  error?: string;
}> {
  try {
    const res = await apiClient<{ id: number; order_number: string }>('/orders', {
      method: 'POST',
      body: JSON.stringify(orderPayload)
    });

    if (res && res.success && res.data) {
      return {
        success: true,
        orderId: res.data.id,
        orderNumber: res.data.order_number || String(res.data.id)
      };
    }

    return {
      success: false,
      error: res.error || 'Server rejected order creation. Please verify your payment details and try again.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Unable to connect to order processing server.'
    };
  }
}

export interface TrackingActivity {
  status?: string;
  activity?: string;
  location?: string;
  date?: string;
  time?: string;
  timestamp?: string;
}

export interface OrderParcel {
  parcel_index: number;
  channel_order_id: string;
  carrier_provider: string;
  awb_code: string | null;
  courier_name: string | null;
  shipment_status: string;
  pickup_status: string | null;
  pickup_scheduled_date: string | null;
  track_url: string | null;
}

export interface OrderTracking {
  order_id: number | string;
  order_number: string;
  fulfillment_status: string;
  payment_status: string;
  carrier_provider?: string;
  ready_to_ship_approved?: boolean;
  courier: string | null;
  tracking_no: string | null;
  awb_code?: string | null;
  current_status: string;
  activities: TrackingActivity[];
  track_url: string | null;
  pickup_date: string | null;
  pickup_scheduled_date?: string | null;
  delivered_date: string | null;
  parcels?: OrderParcel[];
}

/**
 * Fetch real-time order tracking details (including Shiprocket / courier updates)
 */
export async function getOrderTracking(orderId: string | number): Promise<OrderTracking | null> {
  const clean = String(orderId).trim();
  if (!clean) return null;

  try {
    const res = await apiClient<OrderTracking>(`/orders/${encodeURIComponent(clean)}/tracking`);
    if (res && res.success && res.data) {
      return res.data;
    }
  } catch (err) {
    console.error('Failed to retrieve order tracking info:', err);
  }
  return null;
}

export interface GuestTrackOrderResult {
  id: number | string;
  order_number: string;
  is_custom_forge: boolean;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  shiprocket_status: string | null;
  current_status: string;
  subtotal_rupees: number;
  discount_rupees: number;
  shipping_charge_rupees: number;
  cod_fee_rupees: number;
  total_price_rupees: number;
  coupon_code: string | null;
  refund_status: string | null;
  refund_id: string | null;
  refund_amount_rupees: number;
  courier: string | null;
  tracking_no: string | null;
  track_url: string | null;
  pickup_date: string | null;
  delivered_date: string | null;
  shipping_city: string | null;
  shipping_state: string | null;
  shipping_pincode: string | null;
  created_at: string;
  timeline: Array<{ status: string; note?: string | null; created_at: string }>;
  activities: TrackingActivity[];
}

export async function trackGuestOrder(params: {
  orderNumber: string;
  contact?: string;
  guestOrderToken?: string;
}): Promise<{ success: boolean; order?: GuestTrackOrderResult; error?: string }> {
  const cleanOrderNum = String(params.orderNumber || '').trim().toUpperCase();
  if (!cleanOrderNum) {
    return { success: false, error: 'Please enter your order number.' };
  }
  try {
    const res = await apiClient<GuestTrackOrderResult>('/marshans/orders/track', {
      method: 'POST',
      headers: params.guestOrderToken
        ? { 'X-Guest-Order-Token': params.guestOrderToken }
        : undefined,
      body: JSON.stringify({
        order_number: cleanOrderNum,
        contact: params.contact ? String(params.contact).trim() : '',
        guest_order_token: params.guestOrderToken || undefined
      })
    });
    if (res && res.success && res.data) {
      return { success: true, order: res.data };
    }
    return { success: false, error: res?.error || 'Could not verify order tracking details.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to verify order tracking details.' };
  }
}
