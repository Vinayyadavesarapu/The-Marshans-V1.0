/**
 * THE MARSHANS — Centralized Storefront Launch Mode Configuration
 *
 * This is the SINGLE SOURCE OF TRUTH controlling the temporary customer-facing
 * Custom Forge-only launch experience.
 *
 * Modes:
 * - 'CUSTOM_FORGE_ONLY':
 *     - Only the Custom Forge experience (Lady Justice) is publicly accessible.
 *     - Old retail routes (/shop, /categories/*, retail /product/*) redirect to /custom-3d or /product/lady-justice/.
 *     - Logo points to /custom-3d.
 *     - Main navigation shows only Custom Forge links.
 *     - Search indexes only Custom Forge pieces; retail products and suggestions are isolated.
 *     - Generated Hostinger .htaccess serves temporary 302 redirects.
 *     - Direct online checkout is safely paused until migration 019 and dedicated endpoints are deployed.
 *
 * - 'RETAIL':
 *     - Complete original storefront restored (Hero, Category Carousel, New Arrivals, The Collection).
 *     - Full 7-category navigation and logo pointing to '/'.
 *     - Full catalog search and direct retail URL access.
 *     - Clean Hostinger .htaccess without launch redirects.
 *     - Retail checkout fully operational.
 */

export type LaunchMode = 'COMING_SOON' | 'CUSTOM_FORGE_ONLY' | 'RETAIL';

/**
 * ACTIVE LAUNCH MODE SWITCH
 * Set to 'COMING_SOON' to temporarily present the Coming Soon screen site-wide while keeping all storefront code intact.
 * Switch back to 'RETAIL' to restore the full website immediately with zero manual page restoration.
 */
export const LAUNCH_MODE: LaunchMode = 'COMING_SOON';

/**
 * HOMEPAGE VIDEO SWITCH
 * Set to `false` to disable downloading/preloading/playing the homepage video while
 * preserving the complete video implementation and optimized static visuals.
 * Flip back to `true` at any time to re-enable the cinematic video hero.
 */
export const HERO_VIDEO_ENABLED: boolean = false;

export function isComingSoonMode(mode: LaunchMode = LAUNCH_MODE): boolean {
  return mode === 'COMING_SOON';
}

export function isCustomForgeOnly(mode: LaunchMode = LAUNCH_MODE): boolean {
  return mode === 'CUSTOM_FORGE_ONLY' || mode === 'COMING_SOON';
}

export interface NavItem {
  label: string;
  href: string;
}

export const RETAIL_NAV_ITEMS: NavItem[] = [
  { label: 'Shop', href: '/shop' },
  { label: 'LUMO', href: '/categories/lumo' },
  { label: 'Darshanam', href: '/categories/darshanam' },
];

/**
 * Desktop navigation order: Shop, LUMO, Darshanam, and existing Custom 3D Studio destination.
 * Preserves RETAIL_NAV_ITEMS for mobile and shared navigation checks.
 */
export const DESKTOP_RETAIL_NAV_ITEMS: NavItem[] = [
  ...RETAIL_NAV_ITEMS,
  { label: 'Custom', href: '/custom-3d' },
];

export const CUSTOM_FORGE_NAV_ITEMS: NavItem[] = [
  { label: 'Home', href: '/' },
  { label: 'Lady Justice', href: '/product/lady-justice/' },
  { label: 'Orders & Tracking', href: '/account/orders' },
];

export function getNavItems(mode: LaunchMode = LAUNCH_MODE): NavItem[] {
  return isCustomForgeOnly(mode) ? CUSTOM_FORGE_NAV_ITEMS : RETAIL_NAV_ITEMS;
}

export function getDesktopNavItems(mode: LaunchMode = LAUNCH_MODE): NavItem[] {
  return isCustomForgeOnly(mode) ? CUSTOM_FORGE_NAV_ITEMS : DESKTOP_RETAIL_NAV_ITEMS;
}

export function getLogoHref(mode: LaunchMode = LAUNCH_MODE): string {
  return '/';
}

/**
 * Public routes permitted during CUSTOM_FORGE_ONLY mode.
 */
export const ALLOWED_LAUNCH_ROUTES = [
  '/',
  '/shop',
  '/custom-3d',
  '/product/lady-justice',
  '/product/lady-justice/',
  '/cart',
  '/checkout',
  '/login',
  '/register',
  '/account',
  '/account/orders',
  '/account/profile',
  '/order-confirmation',
  '/terms-and-conditions',
  '/refund-policy',
  '/privacy-policy',
  '/404',
];

export function isRouteAllowed(path: string, mode: LaunchMode = LAUNCH_MODE): boolean {
  if (!isCustomForgeOnly(mode)) return true;
  const clean = path.replace(/\/+$/, '') || '/';
  return ALLOWED_LAUNCH_ROUTES.some((allowed) => {
    const allowedClean = allowed.replace(/\/+$/, '') || '/';
    return clean === allowedClean || clean.startsWith(allowedClean + '/');
  });
}

/**
 * Custom Forge search dataset for launch mode.
 * Contains only Custom Forge pieces with rich keywords so searches for
 * "Lady Justice", "statue", "sculpture", "custom forge", "law", etc. find it.
 */
export const CUSTOM_FORGE_SEARCH_PRODUCTS = [
  {
    id: 9991,
    name: 'Lady Justice',
    slug: 'lady-justice',
    sku: 'CF-LJ-01',
    category_name: 'Statues',
    category_slug: 'statues',
    price: 1999, // Starting price for 6" edition
    primary_image_url: '/assets/products/custom-forge/name plate front.png',
    description: 'A symbol of truth, fairness and justice. Thoughtfully crafted with sculptural balance, bespoke 3D printed nameplate customization, and architectural presence.',
    keywords: ['lady justice', 'justice', 'statue', 'sculpture', 'law', 'scales of justice', 'nameplate', 'advocate', 'judge', 'legal']
  }
];

export const CUSTOM_FORGE_SEARCH_SUGGESTIONS = [
  'Lady Justice',
  'Statue',
  'Nameplate Customization'
];

export const RETAIL_SEARCH_SUGGESTIONS = [
  'Lumo Lamp',
  'Fandom Statues',
  'Artisan Keycaps',
  'Mini Diorama',
  'Darshanam Temple',
  'Desk Organizer'
];
