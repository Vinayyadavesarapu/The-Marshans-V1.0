/**
 * THE MARSHANS — Production Cart Service Layer (Store 2)
 *
 * Connects directly to backend /api/cart with X-Store-ID: 2 and Bearer token.
 * Business Rule: Unauthenticated users CANNOT add items to cart.
 * Backend database is the single authoritative source of pricing & cart items.
 */

import { apiClient } from './client';
import { getFirebaseClient } from '../firebase/client';
import { CART_CACHE_KEY, PENDING_CART_ITEM_KEY } from '../session/cache';
import { resolveVariantKey, getLiveLadyJusticeVariants, calculateLadyJusticePrice } from './customForge';

export interface CartItem {
  id: string; // Cart item ID from backend database
  productId: number;
  marshansProductId?: number;
  name: string;
  slug: string;
  sku: string;
  price: number;
  quantity: number;
  imageUrl: string;
  categoryName?: string;
  material?: string;
  finishing?: string;
  options?: Record<string, any>;
}

export interface CartSummary {
  itemCount: number;
  subtotal: number;
  shipping: number;
  total: number;
  isFreeShipping: boolean;
}

const STORAGE_CACHE_KEY = CART_CACHE_KEY;

/**
 * Check if customer is currently authenticated in Firebase client
 */
export function isCustomerAuthenticated(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const { auth } = getFirebaseClient();
    return Boolean(auth && auth.currentUser);
  } catch {
    return false;
  }
}

/**
 * Get cached cart items for instant local UI rendering
 */
export function getLocalCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalCart(items: CartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(items));
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    window.dispatchEvent(new CustomEvent('marshans:cart-updated', { detail: { items, count } }));
  } catch (err) {
    console.error('Failed to save cart cache:', err);
  }
}

/**
 * Synchronize local Custom Forge cart items with the live authoritative backend prices.
 * If prices have changed in the Admin Panel, updates unit prices, line totals and local storage.
 */
export async function syncCustomForgeCartPrices(items: CartItem[] = getLocalCart()): Promise<{ items: CartItem[]; hasChanged: boolean }> {
  const hasCf = items.some(it => it.options?.is_custom_forge);
  if (!hasCf) return { items, hasChanged: false };

  try {
    const { variants: liveVariants, isLive } = await getLiveLadyJusticeVariants();
    if (!isLive) return { items, hasChanged: false };

    let hasChanged = false;
    const updated = items.map((it) => {
      if (!it.options?.is_custom_forge) return it;

      const varKey = resolveVariantKey(it.options?.variant_key || it.options?.variant_id || it.productId);
      const liveVar = liveVariants.find(v => v.id === varKey || v.backendVariantId === it.productId);
      if (!liveVar) return it;

      const isCustom = Boolean(it.options?.custom_mode_enabled);
      const material = it.options?.nameplate_material || 'Vinyl';
      const pricing = calculateLadyJusticePrice(liveVar.price, isCustom, material, it.quantity);

      if (it.price !== pricing.unitPrice || it.options?.base_price !== liveVar.price) {
        hasChanged = true;
        return {
          ...it,
          price: pricing.unitPrice,
          options: {
            ...it.options,
            base_price: liveVar.price,
            unit_price: pricing.unitPrice,
            material_charge: pricing.materialCharge
          }
        };
      }
      return it;
    });

    if (hasChanged) {
      saveLocalCart(updated);
    }
    return { items: updated, hasChanged };
  } catch (err) {
    console.warn('[Cart] Live Custom Forge price synchronization notice:', err);
    return { items, hasChanged: false };
  }
}

/**
 * Fetch authoritative cart from backend /api/cart
 */
export async function getBackendCart(): Promise<{ items: CartItem[]; subtotal: number; count: number }> {
  const localCart = getLocalCart();
  // Ensure Custom Forge items are synchronized with live backend prices
  const { items: syncedLocalCart } = await syncCustomForgeCartPrices(localCart);
  const localCustomForgeItems = syncedLocalCart.filter(it => it.options?.is_custom_forge);

  if (!isCustomerAuthenticated()) {
    saveLocalCart(localCustomForgeItems);
    const subtotal = localCustomForgeItems.reduce((s, it) => s + (it.price * it.quantity), 0);
    const count = localCustomForgeItems.reduce((s, it) => s + it.quantity, 0);
    return { items: localCustomForgeItems, subtotal, count };
  }

  try {
    const res = await apiClient<any>('/cart');
    if (res && res.success && res.data) {
      const rawItems = res.data.items || [];
      const backendItems: CartItem[] = rawItems.map((row: any) => ({
        id: String(row.id),
        productId: Number(row.marshans_product_id || row.product_id),
        marshansProductId: Number(row.marshans_product_id),
        name: row.product_name || 'Artifact',
        slug: row.sku || `item-${row.id}`,
        sku: row.sku || '',
        price: Number(row.unit_price) || 0,
        quantity: Number(row.quantity) || 1,
        imageUrl: row.image_url || '/assets/placeholders/product-placeholder.svg',
        material: row.options_snapshot?.material || '',
        finishing: row.options_snapshot?.finishing || '',
        options: row.options_snapshot || {}
      }));

      const merged = [...backendItems, ...localCustomForgeItems];
      saveLocalCart(merged);
      const subtotal = merged.reduce((s, it) => s + (it.price * it.quantity), 0);
      const count = merged.reduce((s, it) => s + it.quantity, 0);
      return { items: merged, subtotal, count };
    }
  } catch (err) {
    console.warn('Backend cart retrieval notice:', err);
  }

  const cached = getLocalCart();
  const subtotal = cached.reduce((s, it) => s + (it.price * it.quantity), 0);
  const count = cached.reduce((s, it) => s + it.quantity, 0);
  return { items: cached, subtotal, count };
}

function normalizeOptionText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function getRetailOptionsFingerprint(item: {
  options?: Record<string, any>;
  color?: string;
  size?: string;
  material?: string;
  finishing?: string;
}): string {
  const merged: Record<string, string> = {};
  const rawOpts = item.options && typeof item.options === 'object' ? item.options : {};
  for (const [k, v] of Object.entries(rawOpts)) {
    if (k === 'is_custom_forge') continue;
    const norm = normalizeOptionText(v);
    if (norm) merged[k.toLowerCase()] = norm.toLowerCase();
  }
  const fields: Array<[string, unknown]> = [
    ['color', item.color],
    ['size', item.size],
    ['material', item.material],
    ['finish', item.finishing],
    ['finishing', item.finishing]
  ];
  for (const [k, v] of fields) {
    const norm = normalizeOptionText(v);
    if (norm && !merged[k]) merged[k] = norm.toLowerCase();
  }
  return Object.keys(merged)
    .sort()
    .map((k) => `${k}:${merged[k]}`)
    .join('|');
}

export function isSameCustomForgeConfig(a: Partial<CartItem>, b: Partial<CartItem>): boolean {
  const varA = resolveVariantKey(a.options?.variant_key || a.options?.variant_id || a.productId);
  const varB = resolveVariantKey(b.options?.variant_key || b.options?.variant_id || b.productId);
  const customA = Boolean(a.options?.custom_mode_enabled);
  const customB = Boolean(b.options?.custom_mode_enabled);
  if (varA !== varB || customA !== customB) return false;
  if (!customA) return true;

  return (
    normalizeOptionText(a.options?.custom_name) === normalizeOptionText(b.options?.custom_name) &&
    normalizeOptionText(a.options?.custom_designation) === normalizeOptionText(b.options?.custom_designation) &&
    normalizeOptionText(a.options?.custom_second_name) === normalizeOptionText(b.options?.custom_second_name) &&
    normalizeOptionText(a.options?.custom_second_designation) === normalizeOptionText(b.options?.custom_second_designation) &&
    normalizeOptionText(a.options?.nameplate_material) === normalizeOptionText(b.options?.nameplate_material) &&
    normalizeOptionText(a.options?.notes) === normalizeOptionText(b.options?.notes)
  );
}

export function findCustomForgeCartItem(
  target: Partial<CartItem>,
  cartItems: CartItem[] = getLocalCart()
): CartItem | null {
  return (
    cartItems.find(
      (it) => Boolean(it.options?.is_custom_forge) && isSameCustomForgeConfig(it, target)
    ) || null
  );
}

/**
 * Add Custom Forge Artifact to Cart (Preserves customization details and cart count)
 */
export async function addCustomForgeToCart(item: CartItem): Promise<{ success: boolean; cart: CartItem[] }> {
  const current = getLocalCart();
  const normalizedQty = Math.max(1, Number(item.quantity) || 1);
  const existingIdx = current.findIndex(
    (it) => Boolean(it.options?.is_custom_forge) && isSameCustomForgeConfig(it, item)
  );

  let updated: CartItem[];
  if (existingIdx > -1) {
    updated = [...current];
    updated[existingIdx] = {
      ...updated[existingIdx],
      quantity: (Number(updated[existingIdx].quantity) || 1) + normalizedQty
    };
  } else {
    updated = [...current, { ...item, quantity: normalizedQty }];
  }

  saveLocalCart(updated);
  return { success: true, cart: updated };
}

/**
 * Add Item to Cart:
 * Supports both authenticated sessions and guest carts, merging identical variants cleanly.
 */
export async function addToCart(item: {
  productId: number;
  name?: string;
  slug?: string;
  sku?: string;
  price?: number;
  quantity?: number;
  imageUrl?: string;
  categoryName?: string;
  color?: string;
  size?: string;
  material?: string;
  finishing?: string;
  options?: Record<string, any>;
}): Promise<{ success: boolean; requiresLogin?: boolean; error?: string; cart?: any }> {
  const qtyToAdd = Math.max(1, Number(item.quantity) || 1);
  // 1. Submit to backend cart API (supports BOTH authenticated Firebase customers and guests via X-Session-ID)
  try {
    const payload = {
      product_id: item.productId,
      quantity: qtyToAdd,
      options: item.options || {
        material: item.material,
        finishing: item.finishing
      }
    };

    const res = await apiClient<any>('/cart/items', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (res && res.success) {
      await getBackendCart();
      return { success: true, cart: res.data };
    }

    // Fallback to local cart for guest sessions if backend cart endpoint refuses
    if (!isCustomerAuthenticated() && typeof window !== 'undefined') {
      const current = getLocalCart();
      const targetFingerprint = getRetailOptionsFingerprint(item);
      const idx = current.findIndex(
        (c) =>
          Number(c.productId) === Number(item.productId) &&
          !c.options?.is_custom_forge &&
          getRetailOptionsFingerprint(c) === targetFingerprint
      );
      let updated: CartItem[];
      if (idx > -1) {
        updated = [...current];
        updated[idx] = { ...updated[idx], quantity: (Number(updated[idx].quantity) || 1) + qtyToAdd };
      } else {
        updated = [
          ...current,
          {
            id: `guest-${item.productId}-${Date.now()}`,
            productId: item.productId,
            marshansProductId: item.productId,
            name: item.name || 'Artifact',
            slug: item.slug || `item-${item.productId}`,
            sku: item.sku || '',
            price: Number(item.price) || 0,
            quantity: qtyToAdd,
            imageUrl: item.imageUrl || '/assets/placeholders/product-placeholder.svg',
            material: item.material || '',
            finishing: item.finishing || '',
            options: item.options || {}
          }
        ];
      }
      saveLocalCart(updated);
      return { success: true, cart: updated };
    }

    return {
      success: false,
      error: res?.error || 'Failed to add item to your bag on the server.'
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Unable to connect to cart server.'
    };
  }
}

/**
 * Update item quantity via backend PUT /api/cart/items/:id
 * (same handler as PATCH; PUT is the method the API's CORS policy allows for browsers)
 */
export async function updateCartQuantity(cartItemId: string, delta: number, currentQty?: number): Promise<boolean> {
  const current = getLocalCart();
  const existing = current.find(item => item.id === cartItemId);
  const actualQty = typeof currentQty === 'number' ? currentQty : (existing ? existing.quantity : 1);
  const newQty = actualQty + delta;
  if (newQty <= 0) {
    return await removeFromCart(cartItemId);
  }

  // Optimistic local state update so UI totals & badge reflect immediately
  const optimistic = current.map(item => item.id === cartItemId ? { ...item, quantity: newQty } : item);
  saveLocalCart(optimistic);

  // Custom Forge items are managed locally with authoritative checkout pricing
  if (existing?.options?.is_custom_forge) {
    return true;
  }

  try {
    const res = await apiClient<any>(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PUT',
      body: JSON.stringify({ quantity: newQty })
    });

    if (res && res.success) {
      await getBackendCart();
      return true;
    }
  } catch (err) {
    console.error('Update cart item error:', err);
  }

  return true;
}

/**
 * Remove item from backend DELETE /api/cart/items/:id
 */
export async function removeFromCart(cartItemId: string): Promise<boolean> {
  const current = getLocalCart();
  const existing = current.find(item => item.id === cartItemId);

  // Custom Forge items are managed locally
  if (existing?.options?.is_custom_forge) {
    const updated = current.filter(item => item.id !== cartItemId);
    saveLocalCart(updated);
    return true;
  }

  try {
    const res = await apiClient<any>(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'DELETE'
    });

    if (res && res.success) {
      await getBackendCart();
      return true;
    }
  } catch (err) {
    console.error('Remove cart item error:', err);
  }

  const updated = current.filter(item => item.id !== cartItemId);
  saveLocalCart(updated);
  return true;
}

/**
 * Clear cart via backend DELETE /api/cart
 */
export async function clearCart(): Promise<void> {
  try {
    await apiClient('/cart', {
      method: 'DELETE'
    });
  } catch {}
  saveLocalCart([]);
}

import { calculateShipping, getCachedShippingPolicy, getShippingPolicy, type ShippingPolicy, type ShippingCalculation } from './shipping';

export { getShippingPolicy, getCachedShippingPolicy, calculateShipping };
export type { ShippingPolicy, ShippingCalculation };

/**
 * Calculate cart summary metrics using authoritative backend shipping policy
 */
export function getCartSummary(
  items: CartItem[] = getLocalCart(),
  policy?: ShippingPolicy
): CartSummary {
  const subtotal = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  if (items.length === 0) {
    return {
      itemCount: 0,
      subtotal: 0,
      shipping: 0,
      total: 0,
      isFreeShipping: false
    };
  }

  const calc = calculateShipping(subtotal, policy || getCachedShippingPolicy());

  return {
    itemCount,
    subtotal: calc.subtotal,
    shipping: calc.shipping,
    total: calc.total,
    isFreeShipping: calc.isFreeShipping
  };
}

export function getCartCount(): number {
  return getLocalCart().reduce((sum, item) => sum + item.quantity, 0);
}
