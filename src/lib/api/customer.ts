/**
 * THE MARSHANS — Customer Service Layer
 *
 * Connects to live backend API at https://api.chipakk.shop/api/customer
 * Provides authoritative customer profile synchronization, phone linking,
 * and user metadata resolution with strict Store 2 isolation.
 */

import { apiClient, type ApiResponse } from './client';
import type { User } from 'firebase/auth';

export interface CustomerProfile {
  id: number;
  firebase_uid: string;
  email: string | null;
  full_name: string | null;
  name?: string | null;
  phone: string | null;
  created_at?: string;
}

export interface CustomerMeResponse {
  is_admin: boolean;
  is_customer: boolean;
  customer: CustomerProfile;
}

/**
 * Fetch authoritative customer identity from backend
 * GET /api/customer/me
 */
export async function getCustomerProfile(): Promise<CustomerProfile | null> {
  try {
    const res = await apiClient<CustomerMeResponse>('/customer/me');
    if (res && res.success && res.data && res.data.customer) {
      return res.data.customer;
    }
  } catch (err) {
    console.warn('[customer] Failed to fetch customer profile:', err);
  }
  return null;
}

/**
 * Update Customer Profile (name, phone)
 * PUT /api/customer/profile
 */
export async function updateCustomerProfile(data: {
  full_name?: string;
  name?: string;
  phone?: string;
}): Promise<CustomerProfile | null> {
  try {
    const res = await apiClient<{ customer: CustomerProfile }>('/customer/profile', {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    if (res && res.success && res.data && res.data.customer) {
      return res.data.customer;
    }
  } catch (err) {
    console.warn('[customer] Failed to update customer profile:', err);
  }
  return null;
}

/**
 * Automatically synchronize verified Firebase session with MySQL backend
 * Ensures phone number and profile attributes are bound to the authoritative customer row
 */
export async function syncCustomerSession(user: User): Promise<void> {
  if (!user) return;
  try {
    // 1. Initial resolution binds Firebase UID
    const profile = await getCustomerProfile();

    // 2. If phone number is available on Firebase user, synchronize it with backend
    if (user.phoneNumber) {
      const currentPhone = profile?.phone ? String(profile.phone).replace(/\D/g, '') : '';
      const userPhone = String(user.phoneNumber).replace(/\D/g, '').slice(-10);
      if (currentPhone !== userPhone) {
        await updateCustomerProfile({
          phone: user.phoneNumber,
          ...(user.displayName && !profile?.full_name ? { full_name: user.displayName } : {})
        });
      }
    }
  } catch (err) {
    console.warn('[customer] Session sync warning:', err);
  }
}
