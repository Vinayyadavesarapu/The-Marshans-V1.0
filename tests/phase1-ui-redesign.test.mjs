import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HERO_VIDEO_ENABLED, RETAIL_NAV_ITEMS } from '../src/config/launchMode.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 1.1 — Hero video is disabled by configuration switch without deleting video implementation or assets', () => {
  assert.equal(HERO_VIDEO_ENABLED, false, 'HERO_VIDEO_ENABLED defaults to false');
  const heroSrc = read('src/components/HeroIntro.astro');
  assert.match(heroSrc, /HERO_VIDEO_ENABLED\s*&&\s*\(/, 'Video element is gated behind HERO_VIDEO_ENABLED');
  assert.match(heroSrc, /data-src-large=.*hero-1080\.mp4/, 'Video implementation and sources remain intact for re-enabling');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/assets/hero/home/optimized/hero-1080.mp4')), '1080p video file retained');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/assets/hero/home/optimized/hero-720.mp4')), '720p video file retained');
});

test('Phase 1.2 — Main navigation is simplified strictly to Shop, LUMO, and Darshanam', () => {
  assert.deepEqual(
    RETAIL_NAV_ITEMS.map((item) => item.label),
    ['Shop', 'LUMO', 'Darshanam']
  );
  assert.deepEqual(
    RETAIL_NAV_ITEMS.map((item) => item.href),
    ['/shop', '/categories/lumo', '/categories/darshanam']
  );
});

test('Phase 1.3 — Mobile experience uses bottom navigation dock with safe-area support and zero hamburger menu', () => {
  const navbarSrc = read('src/components/react/MarshansNavbar.tsx');
  assert.doesNotMatch(navbarSrc, /mobile-menu-toggle|mobile-panel-drawer/, 'Hamburger menu and drawer removed');

  const layoutSrc = read('src/layouts/Layout.astro');
  assert.match(layoutSrc, /viewport-fit=cover/, 'viewport-fit=cover enabled for mobile safe-area');
  assert.match(layoutSrc, /MobileBottomDock/, 'MobileBottomDock mounted in shared Layout');
  assert.match(layoutSrc, /design-system\.css/, 'Shared design-system.css imported in Layout');

  const dockSrc = read('src/components/react/MobileBottomDock.tsx');
  for (const label of ['Home', 'Shop', 'LUMO', 'Darshanam', 'Account']) {
    assert.ok(dockSrc.includes(`label: '${label}'`), `MobileBottomDock includes ${label}`);
  }
  assert.match(dockSrc, /env\(safe-area-inset-bottom/, 'Safe-area bottom spacing applied');
});

test('Phase 1.4 — Creative Canvas Design System uses approved palette tokens with selective Glass, tactile controls & Indigo/Lavender Aurora', () => {
  const ds = read('src/styles/design-system.css');
  for (const hex of ['#F4F0E8', '#171820', '#D8D1C6', '#FFFFFF', '#5946D2', '#B9A8F5', '#C8E66B', '#0284c7', '#b45309']) {
    assert.ok(ds.includes(hex), `Approved palette color ${hex} present`);
  }
  assert.match(ds, /--glass-blur-md:/, 'Glassmorphism blur token defined');
  assert.match(ds, /--glass-specular:/, 'Glassmorphism specular rim token defined');
  assert.match(ds, /@supports not \(\(backdrop-filter:/, 'Graceful fallback when backdrop-filter is unsupported');
  assert.match(ds, /--aurora-orb-indigo:/, 'Aurora ambient indigo token defined');
  assert.match(ds, /--aurora-orb-lavender:/, 'Aurora ambient lavender token defined');
  assert.match(ds, /@keyframes mh-aurora-drift/, 'Subtle Aurora keyframe animation defined');
  assert.match(ds, /--neo-shadow-md:/, 'Selective tactile shadow tokens defined');
  assert.match(ds, /--cc-btn-primary-bg:/, 'Primary Electric Indigo button token defined');
  assert.match(ds, /--glass-surface-strong:/, 'Glassmorphic floating panel tokens defined');
  assert.match(ds, /cart-mobile-sticky-bar/, 'Cart mobile bottom action bar styled');
  assert.match(ds, /checkout-mobile-sticky-bar/, 'Checkout mobile bottom action bar styled');
  assert.match(ds, /custom-studio-mobile-sticky-bar/, 'Custom 3D Studio mobile bottom action bar styled');
});

test('Phase 1.5 — Custom Products are prominently featured on Homepage CUSTOM CREATIONS & near top of Shop without adding a 4th nav tab', () => {
  const indexSrc = read('src/pages/index.astro');
  assert.match(indexSrc, /<HomeCustomCreations \/>/, 'Homepage mounts dedicated HomeCustomCreations section');

  const hccSrc = read('src/components/home/HomeCustomCreations.astro');
  assert.match(hccSrc, /CUSTOM CREATIONS/, 'Homepage section has CUSTOM CREATIONS heading');
  assert.match(hccSrc, /href="\/custom-3d\/"/, 'Homepage CUSTOM CREATIONS showcases Custom 3D Printing Studio');
  assert.match(hccSrc, /href="\/product\/lady-justice\/"/, 'Homepage CUSTOM CREATIONS showcases Lady Justice Custom Forge');
  assert.match(hccSrc, /href="\/categories\/custom-forge\/"/, 'Homepage CUSTOM CREATIONS exposes Custom catalog');

  const shopSrc = read('src/components/react/ShopCatalog.jsx');
  const discIdx = shopSrc.indexOf('shop-custom-discovery');
  const gridIdx = shopSrc.indexOf('<ProductListingGrid');
  assert.ok(discIdx > 0 && gridIdx > 0 && discIdx < gridIdx, 'Shop CUSTOM CREATIONS spotlight renders near top before product grid');
  assert.match(shopSrc, /href="\/product\/lady-justice\/"/, 'Shop links directly to Lady Justice Custom Forge');
  assert.match(shopSrc, /href="\/custom-3d\/"/, 'Shop links directly to Custom 3D Studio');

  const homeLj = read('src/components/home/HomeLadyJusticeFeature.astro');
  assert.match(homeLj, /href="\/product\/lady-justice\/"/, 'Homepage links to Lady Justice Custom Forge');
  assert.match(homeLj, /href="\/custom-3d\/"/, 'Homepage custom section also exposes Custom 3D Studio');
});

test('Phase 1.6 — Custom 3D Studio & Lady Justice Custom Forge preserve pricing, upload, and mobile ergonomics', () => {
  const studioSrc = read('src/components/react/Custom3DStudio.jsx');
  assert.match(studioSrc, /calculateEstimatedQuote/, 'Preserves quote calculation logic');
  assert.match(studioSrc, /accept="\.stl,\.obj,\.3mf,\.step,\.zip"/, 'Preserves CAD file upload support');
  assert.match(studioSrc, /custom-studio-mobile-sticky-bar/, 'Includes mobile bottom quote & add-to-bag sticky bar');

  const ds = read('src/styles/design-system.css');
  assert.match(ds, /\.studio-card/, 'Applies neomorphic surface styling to Studio cards');
  assert.match(ds, /\.mat-select-btn\.active/, 'Applies skeuomorphic selected state to material selectors');
  assert.match(ds, /\.material-choice-btn\.active/, 'Applies skeuomorphic selected state to Lady Justice nameplate materials');
  assert.match(ds, /\.nameplate-live-preview/, 'Applies inset neomorphic well to live nameplate preview');
});
