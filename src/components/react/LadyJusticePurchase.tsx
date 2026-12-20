import React, { useState, useEffect } from 'react';
import CartToast from './CartToast';
import {
  LADY_JUSTICE_VARIANTS,
  type CustomForgeSizeVariant,
  validateCustomForgeCustomization,
  calculateLadyJusticePrice,
  LADY_JUSTICE_CUSTOMIZATION_PRICING,
  getLiveLadyJusticeVariants
} from '../../lib/api/customForge';
import {
  addCustomForgeToCart,
  findCustomForgeCartItem,
  getLocalCart,
  updateCartQuantity,
  type CartItem
} from '../../lib/api/cart';

/**
 * Customer-facing measurement display formatter
 * Normalizes '1 foot' to customer-facing '1 feet' display while keeping 6 inches and 2 feet intact.
 */
const formatDisplaySize = (label: string): string => {
  if (!label) return label;
  return label.replace(/\b1\s*foot\b/gi, '1 feet');
};

interface LadyJusticePurchaseProps {
  initialVariants?: CustomForgeSizeVariant[];
}

export default function LadyJusticePurchase({ initialVariants }: LadyJusticePurchaseProps = {}) {
  const defaultVariants = initialVariants && initialVariants.length > 0 ? initialVariants : LADY_JUSTICE_VARIANTS;
  const [variants, setVariants] = useState<CustomForgeSizeVariant[]>(defaultVariants);
  const [selectedVariant, setSelectedVariant] = useState<CustomForgeSizeVariant>(
    defaultVariants.find(v => v.id === 'cf-lj-1ft' || v.backendVariantId === 2) || defaultVariants[1] || defaultVariants[0]
  );
  const [customModeEnabled, setCustomModeEnabled] = useState<boolean>(false);
  const [customName, setCustomName] = useState<string>('');
  const [customDesignation, setCustomDesignation] = useState<string>('');
  const [secondPersonEnabled, setSecondPersonEnabled] = useState<boolean>(false);
  const [secondCustomName, setSecondCustomName] = useState<string>('');
  const [secondCustomDesignation, setSecondCustomDesignation] = useState<string>('');
  const [nameplateMaterial, setNameplateMaterial] = useState<'Vinyl' | 'Plastic' | 'MDF'>('Vinyl');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [toastVisible, setToastVisible] = useState<boolean>(false);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);

  // Synchronize live cart items so the action control switches smoothly between Add to Bag and [−] [qty] [+]
  useEffect(() => {
    setCartItems(getLocalCart());
    const handleCartUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ items?: CartItem[] }>)?.detail;
      setCartItems(Array.isArray(detail?.items) ? detail.items : getLocalCart());
    };
    window.addEventListener('marshans:cart-updated', handleCartUpdated);
    return () => window.removeEventListener('marshans:cart-updated', handleCartUpdated);
  }, []);

  // Synchronize initial variant with the master product gallery on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marshans:cf-variant-changed', {
        detail: { variantId: selectedVariant.id, sizeLabel: selectedVariant.sizeLabel }
      }));
    }
  }, []);

  // Live dynamic pricing synchronization from Store 2 Custom Forge backend
  useEffect(() => {
    let isMounted = true;

    async function loadLivePrices() {
      const { variants: liveVariants, isLive } = await getLiveLadyJusticeVariants();
      if (!isMounted || !isLive) return;

      setVariants(liveVariants);
      setSelectedVariant((prev) => {
        const matching = liveVariants.find((v) => v.id === prev.id || v.backendVariantId === prev.backendVariantId);
        return matching || prev;
      });
    }

    loadLivePrices();

    const handleFocus = () => {
      loadLivePrices();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadLivePrices();
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('marshans:refresh-prices', handleFocus);

    return () => {
      isMounted = false;
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('marshans:refresh-prices', handleFocus);
    };
  }, []);

  // Switch variant & synchronize product gallery immediately
  const handleVariantSelect = (v: CustomForgeSizeVariant) => {
    setSelectedVariant(v);
    if (!v.customModeAllowed) {
      setCustomModeEnabled(false);
      setNameplateMaterial('Vinyl');
      setSecondPersonEnabled(false);
      setSecondCustomName('');
      setSecondCustomDesignation('');
    }
    setValidationErrors({});
    setToastVisible(false);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marshans:cf-variant-changed', {
        detail: { variantId: v.id, sizeLabel: v.sizeLabel }
      }));
    }
  };

  // Toggle Custom Mode
  const handleCustomModeToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    if (checked && !selectedVariant.customModeAllowed) {
      return;
    }
    setCustomModeEnabled(checked);
    if (!checked) {
      setNameplateMaterial('Vinyl');
      setSecondPersonEnabled(false);
      setSecondCustomName('');
      setSecondCustomDesignation('');
    }
    setValidationErrors({});
    setToastVisible(false);
  };

  // Live Authoritative Customization Pricing Calculation (new additions default to quantity 1)
  const isCustomActive = customModeEnabled && selectedVariant.customModeAllowed;
  const priceMetrics = calculateLadyJusticePrice(
    selectedVariant.price,
    isCustomActive,
    isCustomActive ? nameplateMaterial : 'Vinyl',
    1
  );
  const { materialCharge, unitPrice, totalPrice } = priceMetrics;

  const buildConfiguredCartItem = (): CartItem => {
    const isCustom = customModeEnabled && selectedVariant.customModeAllowed;
    const effectiveMaterial: 'Vinyl' | 'Plastic' | 'MDF' = isCustom ? nameplateMaterial : 'Vinyl';
    const variantImageUrl = selectedVariant.id === 'cf-lj-6in'
      ? '/assets/products/custom-forge/6 inches front.png'
      : '/assets/products/custom-forge/name plate front.png';

    return {
      id: `cf-lady-justice-${selectedVariant.id}-${Date.now()}`,
      productId: selectedVariant.backendVariantId,
      name: `Lady Justice Statue (${formatDisplaySize(selectedVariant.sizeLabel)})`,
      slug: 'lady-justice',
      sku: selectedVariant.sku || (selectedVariant.id === 'cf-lj-6in' ? 'MRSH-CF-LJ-6IN' : selectedVariant.id === 'cf-lj-1.5ft' ? 'MRSH-CF-LJ-1.5FT' : selectedVariant.id === 'cf-lj-1ft' ? 'MRSH-CF-LJ-1FT' : 'MRSH-CF-LJ-2FT'),
      price: unitPrice,
      quantity: 1,
      imageUrl: variantImageUrl,
      categoryName: 'Statues',
      material: isCustom
        ? (effectiveMaterial === 'MDF' ? 'MFD Engraving (Wooden Board)' : effectiveMaterial === 'Plastic' ? 'Precision Polymer (Plastic)' : 'Vinyl Sticker')
        : 'Precision Polymer (Plastic)',
      options: {
        is_custom_forge: true,
        variant_id: selectedVariant.id,
        variant_key: selectedVariant.id,
        variant_numeric_id: selectedVariant.backendVariantId,
        size_label: formatDisplaySize(selectedVariant.sizeLabel),
        size_inches: selectedVariant.sizeInches || (selectedVariant.id === 'cf-lj-6in' ? 6 : selectedVariant.id === 'cf-lj-1.5ft' ? 18 : selectedVariant.id === 'cf-lj-1ft' ? 12 : 24),
        height_mm: selectedVariant.heightMm,
        custom_mode_enabled: isCustom,
        custom_name: isCustom ? customName.trim() : null,
        custom_designation: isCustom ? (customDesignation.trim().toUpperCase() === 'NIL' ? 'NIL' : customDesignation.trim()) : null,
        custom_second_name: isCustom && secondPersonEnabled && secondCustomName.trim() ? secondCustomName.trim() : null,
        custom_second_designation: isCustom && secondPersonEnabled && secondCustomName.trim() ? (secondCustomDesignation.trim().toUpperCase() === 'NIL' ? 'NIL' : secondCustomDesignation.trim()) : null,
        nameplate_material: effectiveMaterial,
        nameplate_material_label: effectiveMaterial === 'MDF' ? 'MFD Engraving (Wooden Board)' : effectiveMaterial === 'Plastic' ? 'Precision Polymer (Plastic)' : 'Vinyl Sticker',
        nameplate_charge: 0,
        material_charge: materialCharge,
        customization_charge: materialCharge
      }
    };
  };

  const matchingCartItem = findCustomForgeCartItem(buildConfiguredCartItem(), cartItems);

  // Handle Add to Cart
  const handleAddToCart = async () => {
    const isCustom = customModeEnabled && selectedVariant.customModeAllowed;
    const effectiveMaterial: 'Vinyl' | 'Plastic' | 'MDF' = isCustom ? nameplateMaterial : 'Vinyl';
    const val = validateCustomForgeCustomization(selectedVariant, isCustom, {
      name: customName,
      designation: customDesignation,
      second_name: secondPersonEnabled ? secondCustomName : undefined,
      second_designation: secondPersonEnabled ? secondCustomDesignation : undefined,
      material: effectiveMaterial
    });

    if (!val.valid) {
      setValidationErrors(val.errors);
      return;
    }

    setValidationErrors({});
    await addCustomForgeToCart(buildConfiguredCartItem());
    setToastVisible(false);
    requestAnimationFrame(() => setToastVisible(true));
  };

  const handleDecrementInBag = async () => {
    if (!matchingCartItem) return;
    await updateCartQuantity(matchingCartItem.id, -1, matchingCartItem.quantity);
  };

  const handleIncrementInBag = async () => {
    if (!matchingCartItem || matchingCartItem.quantity >= 10) return;
    await updateCartQuantity(matchingCartItem.id, 1, matchingCartItem.quantity);
  };

  return (
    <div className="lady-purchase-root">
      <CartToast
        visible={toastVisible}
        message="Added to your bag"
        onDismiss={() => setToastVisible(false)}
      />

      {/* =========================================================================
          EDITION / SIZE SELECTOR CHIPS
         ========================================================================= */}
      <div className="purchase-section">
        <div className="section-label-row">
          <label className="section-title">Select Edition</label>
          <span className="selected-size-label">
            {formatDisplaySize(selectedVariant.sizeLabel)} • {selectedVariant.heightMm}mm • {selectedVariant.weightLabel || (selectedVariant.id === 'cf-lj-6in' ? '400 grams' : selectedVariant.id === 'cf-lj-1.5ft' ? '1.5 kg' : selectedVariant.id === 'cf-lj-1ft' ? '1 kg' : '2 kg')}
          </span>
        </div>

        <div className="lady-variant-chips-grid" role="radiogroup" aria-label="Statue Size Selection">
          {variants.map((variant) => {
            const isSelected = selectedVariant.id === variant.id;
            const weightText = variant.weightLabel || (variant.id === 'cf-lj-6in' ? '400 grams' : variant.id === 'cf-lj-1.5ft' ? '1.5 kg' : variant.id === 'cf-lj-1ft' ? '1 kg' : '2 kg');
            return (
              <button
                key={variant.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleVariantSelect(variant)}
                className={`lady-variant-chip ${isSelected ? 'selected' : ''}`}
              >
                <div className="chip-top-row">
                  <strong className="chip-name">{formatDisplaySize(variant.sizeLabel)}</strong>
                  {variant.isPopular && <span className="chip-badge">Most Popular</span>}
                </div>
                <div className="chip-meta-row">
                  <span className="chip-dimensions">{variant.heightMm} mm • {weightText}</span>
                  <span className="chip-price">₹{variant.price.toLocaleString('en-IN')}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Edition Live Specifications Bar */}
        <div className="edition-spec-summary-bar">
          <div className="spec-summary-item">
            <span className="spec-summary-label">Edition</span>
            <strong className="spec-summary-val">{formatDisplaySize(selectedVariant.sizeLabel)}</strong>
          </div>
          <div className="spec-summary-item">
            <span className="spec-summary-label">Height</span>
            <strong className="spec-summary-val">{selectedVariant.heightMm} mm</strong>
          </div>
          <div className="spec-summary-item">
            <span className="spec-summary-label">Weight</span>
            <strong className="spec-summary-val">{selectedVariant.weightLabel || (selectedVariant.id === 'cf-lj-6in' ? '400 grams' : selectedVariant.id === 'cf-lj-1.5ft' ? '1.5 kg' : selectedVariant.id === 'cf-lj-1ft' ? '1 kg' : '2 kg')}</strong>
          </div>
          <div className="spec-summary-item">
            <span className="spec-summary-label">Craft Material</span>
            <strong className="spec-summary-val">{selectedVariant.id === 'cf-lj-6in' ? 'Premium Resin' : 'PLA'}</strong>
          </div>
        </div>
      </div>

      {/* =========================================================================
          CUSTOMIZATION OPTIONS: PERSONALIZED NAMEPLATE & MATERIAL
         ========================================================================= */}
      <div className="purchase-section custom-mode-container">
        {/* Master Option: Personalized Nameplate Toggle */}
        <div className="custom-toggle-card">
          <div className="custom-toggle-info">
            <div className="toggle-heading-row">
              <strong className="toggle-title">Personalized Nameplate</strong>
              {!selectedVariant.customModeAllowed && (
                <span className="toggle-disabled-tag">1ft, 1.5ft & 2ft Editions Only</span>
              )}
            </div>
            <p className="toggle-desc">
              {selectedVariant.customModeAllowed
                ? 'Mount a bespoke engraved title plinth onto the lotus base.'
                : 'Customization is unavailable for the 6-inch edition due to plinth surface scale.'}
            </p>
          </div>

          <label className={`custom-switch ${!selectedVariant.customModeAllowed ? 'disabled' : ''}`}>
            <input
              type="checkbox"
              checked={customModeEnabled}
              disabled={!selectedVariant.customModeAllowed}
              onChange={handleCustomModeToggle}
              aria-label="Enable bespoke nameplate customization"
            />
            <span className="switch-slider" />
          </label>
        </div>

        {/* CUSTOMIZATION INPUT FORM (Appears ONLY when Personalized Nameplate is ON) */}
        {customModeEnabled && selectedVariant.customModeAllowed && (
          <div className="custom-fields-panel" role="region" aria-label="Bespoke Nameplate Inputs">
            <div className="custom-form-intro">
              <span className="form-intro-tag">EMBOSSED SPECIFICATIONS (FREE)</span>
              <p className="form-intro-desc">Enter the details exactly as you wish them mounted on the lotus pedestal.</p>
            </div>

            {/* Field 1: Name */}
            <div className="input-group">
              <div className="label-with-counter">
                <label htmlFor="custom-name" className="field-label">Name on Nameplate <span className="req">*</span></label>
                <span className="char-count">{customName.length} / 35</span>
              </div>
              <input
                id="custom-name"
                type="text"
                maxLength={35}
                value={customName}
                onChange={(e) => {
                  setCustomName(e.target.value);
                  if (validationErrors.name) setValidationErrors(prev => ({ ...prev, name: '' }));
                }}
                placeholder="e.g. Adv. Rajesh Sharma"
                className={`field-input ${validationErrors.name ? 'has-error' : ''}`}
              />
              {validationErrors.name && (
                <p className="field-error-msg" role="alert">{validationErrors.name}</p>
              )}
            </div>

            {/* Field 2: Designation */}
            <div className="input-group">
              <div className="label-with-counter">
                <label htmlFor="custom-designation" className="field-label">Designation / Title *</label>
                <span className="char-count">{customDesignation.length} / 50</span>
              </div>
              <input
                id="custom-designation"
                type="text"
                maxLength={50}
                value={customDesignation}
                onChange={(e) => {
                  setCustomDesignation(e.target.value);
                  if (validationErrors.designation) setValidationErrors(prev => ({ ...prev, designation: '' }));
                }}
                placeholder="e.g. Senior Advocate, High Court (or NIL)"
                className={`field-input ${validationErrors.designation ? 'has-error' : ''}`}
              />
              <span className="field-hint">Enter your designation or 'NIL' if only your name should appear (name & designation are free).</span>
              {validationErrors.designation && (
                <p className="field-error-msg" role="alert">{validationErrors.designation}</p>
              )}
            </div>

            {/* Optional Person 2 Section */}
            {!secondPersonEnabled ? (
              <div style={{ marginTop: '10px', marginBottom: '14px' }}>
                <button
                  type="button"
                  id="cf-add-second-person-btn"
                  className="add-person-btn"
                  onClick={() => setSecondPersonEnabled(true)}
                >
                  + Add Another Person
                </button>
              </div>
            ) : (
              <div
                id="cf-second-person-panel"
                className="second-person-panel"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#171820', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Person 2 (Optional)
                  </span>
                  <button
                    type="button"
                    id="cf-remove-second-person-btn"
                    className="remove-person-btn"
                    onClick={() => {
                      setSecondPersonEnabled(false);
                      setSecondCustomName('');
                      setSecondCustomDesignation('');
                      setValidationErrors(prev => {
                        const next = { ...prev };
                        delete next.second_name;
                        delete next.second_designation;
                        return next;
                      });
                    }}
                  >
                    ✕ Remove
                  </button>
                </div>

                {/* Person 2: Name */}
                <div className="input-group">
                  <div className="label-with-counter">
                    <label htmlFor="custom-second-name" className="field-label">Name on Nameplate (Person 2) *</label>
                    <span className="char-count">{secondCustomName.length} / 35</span>
                  </div>
                  <input
                    id="custom-second-name"
                    type="text"
                    maxLength={35}
                    value={secondCustomName}
                    onChange={(e) => {
                      setSecondCustomName(e.target.value);
                      if (validationErrors.second_name) setValidationErrors(prev => ({ ...prev, second_name: '' }));
                    }}
                    placeholder="e.g. Adv. Priya Sen"
                    className={`field-input ${validationErrors.second_name ? 'has-error' : ''}`}
                  />
                  {validationErrors.second_name && (
                    <p className="field-error-msg" role="alert">{validationErrors.second_name}</p>
                  )}
                </div>

                {/* Person 2: Designation */}
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <div className="label-with-counter">
                    <label htmlFor="custom-second-designation" className="field-label">Designation / Title (Person 2) *</label>
                    <span className="char-count">{secondCustomDesignation.length} / 50</span>
                  </div>
                  <input
                    id="custom-second-designation"
                    type="text"
                    maxLength={50}
                    value={secondCustomDesignation}
                    onChange={(e) => {
                      setSecondCustomDesignation(e.target.value);
                      if (validationErrors.second_designation) setValidationErrors(prev => ({ ...prev, second_designation: '' }));
                    }}
                    placeholder="e.g. Advocate (or NIL)"
                    className={`field-input ${validationErrors.second_designation ? 'has-error' : ''}`}
                  />
                  <span className="field-hint">Enter designation or 'NIL' if only name should appear.</span>
                  {validationErrors.second_designation && (
                    <p className="field-error-msg" role="alert">{validationErrors.second_designation}</p>
                  )}
                </div>
              </div>
            )}

            {/* Dependent Option: Nameplate Plinth Material Choice */}
            <div className="custom-material-card">
              <div className="material-header-row">
                <label className="field-label">Nameplate Material</label>
                <span className="material-price-hint">
                  {nameplateMaterial === 'MDF'
                    ? 'MFD Engraving (Wooden Board) (+₹49)'
                    : nameplateMaterial === 'Plastic'
                      ? 'Precision Polymer (Plastic) (+₹29)'
                      : 'Vinyl Sticker (FREE)'}
                </span>
              </div>
              <div className="material-toggle-row">
                <button
                  type="button"
                  className={`material-choice-btn ${nameplateMaterial === 'Vinyl' ? 'active' : ''}`}
                  onClick={() => setNameplateMaterial('Vinyl')}
                  aria-pressed={nameplateMaterial === 'Vinyl'}
                >
                  <div className="material-btn-top">
                    <span className="material-btn-title">Vinyl Sticker</span>
                    <span className="material-price-badge free">FREE</span>
                  </div>
                  <span className="material-btn-sub">High-grade matte adhesive vinyl decal</span>
                </button>
                <button
                  type="button"
                  className={`material-choice-btn ${nameplateMaterial === 'Plastic' ? 'active' : ''}`}
                  onClick={() => setNameplateMaterial('Plastic')}
                  aria-pressed={nameplateMaterial === 'Plastic'}
                >
                  <div className="material-btn-top">
                    <span className="material-btn-title">Precision Polymer (Plastic)</span>
                    <span className="material-price-badge paid">+₹29</span>
                  </div>
                  <span className="material-btn-sub">Smooth matte monochrome matching statue</span>
                </button>
                <button
                  type="button"
                  className={`material-choice-btn ${nameplateMaterial === 'MDF' ? 'active' : ''}`}
                  onClick={() => setNameplateMaterial('MDF')}
                  aria-pressed={nameplateMaterial === 'MDF'}
                >
                  <div className="material-btn-top">
                    <span className="material-btn-title">MFD Engraving (Wooden Board)</span>
                    <span className="material-price-badge paid">+₹49</span>
                  </div>
                  <span className="material-btn-sub">Warm natural grain contrast plinth</span>
                </button>
              </div>
            </div>

            {/* Live Visual Preview Card */}
            <div className="nameplate-live-preview">
              <span className="preview-label">MOUNTED PLINTH PREVIEW</span>
              <div className={`preview-plate ${nameplateMaterial === 'MDF' ? 'mdf-texture' : nameplateMaterial === 'Plastic' ? 'polymer-texture' : 'vinyl-texture'}`}>
                <div className="plate-inner-border">
                  <span className="preview-name">
                    {customName || 'YOUR FULL NAME'}
                    {secondPersonEnabled && secondCustomName.trim() ? ` & ${secondCustomName.trim()}` : ''}
                  </span>
                  <span className="preview-desig">
                    {customDesignation && customDesignation.toUpperCase() !== 'NIL'
                      ? customDesignation
                      : (customDesignation.toUpperCase() === 'NIL' ? '' : 'DESIGNATION / CHAMBER / COURT')}
                    {secondPersonEnabled && secondCustomDesignation.trim() && secondCustomDesignation.toUpperCase() !== 'NIL'
                      ? ` | ${secondCustomDesignation.trim()}`
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          MATERIAL & CRAFTSMANSHIP INFORMATION (Dynamic size-dependent)
         ========================================================================= */}
      <div className="purchase-section lady-craft-info-section" aria-label="Material & Craftsmanship">
        <h3 className="lady-craft-heading">Craftsmanship & Character</h3>
        <div className="lady-craft-grid">
          {/* Point 01: Dynamic Material Information (Size-dependent) */}
          {selectedVariant.id === 'cf-lj-6in' ? (
            <div className="lady-craft-item" data-material="resin">
              <span className="lady-craft-num">01</span>
              <div className="lady-craft-content">
                <h4 className="lady-craft-title">PREMIUM RESIN MATERIAL</h4>
                <ul className="lady-craft-bullets">
                  <li>Made using premium-quality resin.</li>
                  <li>High-precision detailing for fine sculptural features.</li>
                  <li>A solid, substantial model with a premium finish.</li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="lady-craft-item" data-material="pla">
              <span className="lady-craft-num">01</span>
              <div className="lady-craft-content">
                <h4 className="lady-craft-title">PLA MATERIAL</h4>
                <ul className="lady-craft-bullets">
                  <li>PLA stands for <strong>Polylactic Acid</strong>.</li>
                  <li>A thermoplastic material commonly used in 3D printing.</li>
                  <li>Suitable for producing detailed, precision-crafted models.</li>
                </ul>
              </div>
            </div>
          )}

          {/* Point 02: Precision Fabrication */}
          <div className="lady-craft-item">
            <span className="lady-craft-num">02</span>
            <div className="lady-craft-content">
              <h4 className="lady-craft-title">Precision Fabrication</h4>
              <p className="lady-craft-text">
                Formed through high-precision additive manufacturing, retaining pure contours and an authentic tactile finish.
              </p>
            </div>
          </div>

          {/* Point 03: Archival Presentation */}
          <div className="lady-craft-item">
            <span className="lady-craft-num">03</span>
            <div className="lady-craft-content">
              <h4 className="lady-craft-title">Archival Presentation</h4>
              <p className="lady-craft-text">
                Every creation is delivered in custom-padded protective packaging tailored for display and preservation.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          PRICING SUMMARY (Quantity adjusts inside Shopping Bag)
         ========================================================================= */}
      <div className="purchase-section quantity-price-row">
        <div className="price-summary-meta">
          <span className="price-label">Edition Summary</span>
          <span className="price-edition-name">
            {formatDisplaySize(selectedVariant.sizeLabel)}
            {isCustomActive
              ? ` • ${nameplateMaterial === 'MDF'
                  ? 'MFD Engraving (+₹49)'
                  : nameplateMaterial === 'Plastic'
                    ? 'Precision Polymer (+₹29)'
                    : 'Vinyl Sticker (FREE)'}`
              : ' • Standard Edition'}
          </span>
          <span className="price-tax-note">All taxes included • Standard Air Delivery</span>
        </div>

        <div className="price-display-wrap">
          <span className="price-label">Price</span>
          <div className="price-value-row">
            <span className="price-currency">₹</span>
            <strong className="price-amount">{totalPrice.toLocaleString('en-IN')}</strong>
          </div>
        </div>
      </div>

      {/* =========================================================================
          ADD TO BAG CTA / INLINE STEPPER ([−] [qty] [+]) IN SAME LOCATION
         ========================================================================= */}
      <div className="purchase-actions-container">
        {matchingCartItem ? (
          <div
            className="lady-inline-bag-stepper"
            role="group"
            aria-label="Quantity in shopping bag"
          >
            <button
              type="button"
              className="inline-stepper-btn"
              onClick={handleDecrementInBag}
              aria-label={matchingCartItem.quantity <= 1 ? 'Decrease quantity (remove from bag)' : 'Decrease quantity'}
              data-action="decrement"
            >
              −
            </button>
            <span className="inline-stepper-value" aria-live="polite">
              {matchingCartItem.quantity}
            </span>
            <button
              type="button"
              className="inline-stepper-btn"
              onClick={handleIncrementInBag}
              disabled={matchingCartItem.quantity >= 10}
              aria-label="Increase quantity"
              data-action="increment"
            >
              +
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleAddToCart}
            className="lady-order-btn add-to-cart-primary-btn"
            aria-label="Add configured Lady Justice to shopping bag"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
            <span>Add to Shopping Bag (₹{totalPrice.toLocaleString('en-IN')})</span>
          </button>
        )}
      </div>

      {/* Reassurance Trust Footnote */}
      <div className="lady-guarantee-row">
        <div className="guarantee-item">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5946D2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          <span>256-Bit SSL Encrypted Checkout</span>
        </div>
        <div className="guarantee-item">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5946D2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          </svg>
          <span>Reinforced Archival Packaging</span>
        </div>
      </div>

      <style>{`
        .lady-purchase-root {
          margin-top: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 1.75rem;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
        }

        .purchase-section {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
        }

        .section-label-row {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }

        .section-title {
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #171820;
        }

        .selected-size-label {
          font-size: 13px;
          font-weight: 600;
          color: #545666;
        }

        /* Variant Chips (2x2 balanced grid across all 4 selectable heights) */
        .lady-variant-chips-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        .lady-variant-chip {
          background: #ffffff;
          border: 1.5px solid rgba(20, 37, 26, 0.12);
          border-radius: 14px;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 4px;
          cursor: pointer;
          transition: all 0.2s ease;
          text-align: left;
        }

        .lady-variant-chip:hover {
          border-color: #5946D2;
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(89, 70, 210, 0.12);
        }

        .lady-variant-chip.selected {
          border-color: #171820;
          background: #171820;
          color: #ffffff;
          box-shadow: 0 6px 18px rgba(23, 24, 32, 0.2);
        }

        .chip-top-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
        }

        .chip-name {
          font-size: 15px;
          font-weight: 800;
        }

        .chip-badge {
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          background: #5946D2;
          color: #ffffff;
          padding: 2px 6px;
          border-radius: 4px;
        }

        .lady-variant-chip.selected .chip-badge {
          background: #C8E66B;
          color: #171820;
        }

        .chip-meta-row {
          display: flex;
          justify-content: space-between;
          width: 100%;
          align-items: center;
          font-size: 12px;
          color: #545666;
        }

        .lady-variant-chip.selected .chip-meta-row {
          color: rgba(255, 255, 255, 0.82);
        }

        .chip-price {
          font-weight: 800;
          font-size: 14px;
          color: #171820;
        }

        .lady-variant-chip.selected .chip-price {
          color: #ffffff;
        }

        /* Edition Live Specifications Bar */
        .edition-spec-summary-bar {
          margin-top: 10px;
          background: #F4F0E8;
          border: 1px solid #D8D1C6;
          border-radius: 12px;
          padding: 8px 14px;
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }

        .spec-summary-item {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .spec-summary-label {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: #545666;
        }

        .spec-summary-val {
          font-size: 12.5px;
          font-weight: 800;
          color: #171820;
        }

        @media (max-width: 480px) {
          .lady-variant-chip {
            padding: 10px 11px;
          }
          .chip-top-row {
            gap: 6px;
            flex-wrap: wrap;
          }
          .chip-name {
            font-size: 13.5px;
            white-space: nowrap;
          }
          .chip-badge {
            font-size: 8px;
            padding: 2px 5px;
            white-space: nowrap;
          }
          .chip-meta-row {
            flex-direction: column;
            align-items: flex-start;
            gap: 2px;
            font-size: 11px;
          }
          .edition-spec-summary-bar {
            grid-template-columns: repeat(2, 1fr);
            gap: 10px 8px;
            padding: 10px 12px;
          }
        }

        /* Custom Mode Card */
        .custom-toggle-card {
          background: #ffffff;
          border: 1px solid rgba(20, 37, 26, 0.1);
          border-radius: 16px;
          padding: 16px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          box-shadow: 0 2px 8px rgba(20, 37, 26, 0.03);
        }

        .toggle-heading-row {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 4px;
        }

        .toggle-title {
          font-size: 15px;
          font-weight: 800;
          color: #171820;
        }

        .toggle-price-tag {
          font-size: 11px;
          font-weight: 800;
          background: #C8E66B;
          color: #171820;
          padding: 2px 8px;
          border-radius: 9999px;
        }

        .toggle-disabled-tag {
          font-size: 10px;
          font-weight: 700;
          color: #71717a;
          background: #f4f4f5;
          padding: 2px 7px;
          border-radius: 4px;
        }

        .toggle-desc {
          margin: 0;
          font-size: 12px;
          color: #71717a;
          line-height: 1.45;
        }

        /* Toggle Switch */
        .custom-switch {
          position: relative;
          display: inline-block;
          width: 48px;
          height: 28px;
          flex-shrink: 0;
          cursor: pointer;
        }

        .custom-switch.disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .custom-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }

        .switch-slider {
          position: absolute;
          inset: 0;
          background-color: #e4e4e7;
          border-radius: 9999px;
          transition: background-color 0.25s ease;
        }

        .switch-slider:before {
          position: absolute;
          content: "";
          height: 22px;
          width: 22px;
          left: 3px;
          bottom: 3px;
          background-color: #ffffff;
          border-radius: 50%;
          transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
        }

        .custom-switch input:checked + .switch-slider {
          background-color: #5946D2;
        }

        .custom-switch input:checked + .switch-slider:before {
          transform: translateX(20px);
        }

        /* Custom Fields Panel */
        .custom-fields-panel {
          margin-top: 12px;
          background: #F4F0E8;
          border: 1px dashed rgba(89, 70, 210, 0.3);
          border-radius: 16px;
          padding: 20px 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .custom-form-intro {
          border-bottom: 1px solid #D8D1C6;
          padding-bottom: 10px;
        }

        .form-intro-tag {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: #5946D2;
        }

        .form-intro-desc {
          margin: 4px 0 0;
          font-size: 12px;
          color: #52525b;
        }

        .input-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .label-with-counter {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }

        .field-label {
          font-size: 13px;
          font-weight: 700;
          color: #171820;
        }

        .field-label .req {
          color: #dc2626;
        }

        .char-count {
          font-size: 11px;
          color: #545666;
          font-variant-numeric: tabular-nums;
        }

        .field-input {
          background: #ffffff;
          border: 1.5px solid #D8D1C6;
          border-radius: 10px;
          padding: 10px 14px;
          font-size: 14px;
          color: #171820;
          outline: none;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }

        .field-input:focus {
          border-color: #5946D2;
          box-shadow: 0 0 0 3px rgba(89, 70, 210, 0.14);
        }

        .field-input.has-error {
          border-color: #dc2626;
          background: #fff5f5;
        }

        .add-person-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 16px;
          font-size: 12px;
          font-weight: 700;
          color: var(--mh-lumo, #0284c7);
          background: var(--skeu-light-bg);
          border: 1px solid var(--neo-border);
          box-shadow: var(--neo-shadow-sm);
          border-radius: 9999px;
          cursor: pointer;
          transition: transform 0.16s ease, box-shadow 0.16s ease;
        }

        .add-person-btn:hover {
          transform: translateY(-1px);
          box-shadow: var(--neo-shadow-md);
        }

        .second-person-panel {
          margin-top: 12px;
          margin-bottom: 16px;
          padding: 14px;
          background: rgba(255, 255, 255, 0.72);
          border: var(--glass-rim);
          border-radius: 16px;
          box-shadow: var(--neo-inset);
        }

        .remove-person-btn {
          padding: 4px 10px;
          font-size: 11px;
          font-weight: 700;
          color: var(--mh-rose, #e11d48);
          background: rgba(225, 29, 72, 0.08);
          border: 1px solid rgba(225, 29, 72, 0.22);
          border-radius: 9999px;
          cursor: pointer;
        }

        .field-hint {
          font-size: 11px;
          color: #71717a;
        }

        .field-error-msg {
          margin: 0;
          font-size: 12px;
          color: #dc2626;
          font-weight: 600;
        }

        /* Material buttons */
        .custom-material-card {
          background: #ffffff;
          border: 1px solid rgba(20, 37, 26, 0.1);
          border-radius: 16px;
          padding: 16px 18px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-shadow: 0 2px 8px rgba(20, 37, 26, 0.03);
        }

        .material-header-row {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }

        .material-price-hint {
          font-size: 12px;
          font-weight: 700;
          color: #5946D2;
        }

        .material-toggle-row {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .material-choice-btn {
          background: #ffffff;
          border: 1.5px solid #e4e4e7;
          border-radius: 10px;
          padding: 10px 14px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          cursor: pointer;
          transition: all 0.15s ease;
          text-align: left;
        }

        .material-choice-btn:hover:not(.active) {
          border-color: #a1a1aa;
          background: #fafaf9;
        }

        .material-choice-btn.active {
          border-color: #171820;
          background: #171820;
          color: #ffffff;
        }

        .material-btn-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          width: 100%;
        }

        .material-btn-title {
          font-size: 13px;
          font-weight: 800;
        }

        .material-price-badge {
          font-size: 10px;
          font-weight: 800;
          padding: 1px 6px;
          border-radius: 4px;
        }

        .material-price-badge.free {
          background: #f4f4f5;
          color: #71717a;
        }

        .material-choice-btn.active .material-price-badge.free {
          background: rgba(255, 255, 255, 0.2);
          color: #ffffff;
        }

        .material-price-badge.paid {
          background: rgba(89, 70, 210, 0.1);
          color: #5946D2;
          border: 1px solid rgba(89, 70, 210, 0.25);
        }

        .material-choice-btn.active .material-price-badge.paid {
          background: #C8E66B;
          color: #171820;
          border-color: #C8E66B;
        }

        .material-btn-sub {
          font-size: 10px;
          color: #71717a;
          margin-top: 2px;
        }

        .material-choice-btn.active .material-btn-sub {
          color: rgba(255, 255, 255, 0.75);
        }

        /* Plinth Live Preview */
        .nameplate-live-preview {
          margin-top: 6px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .preview-label {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: #71717a;
        }

        .preview-plate {
          padding: 14px 16px;
          border-radius: 8px;
          display: flex;
          justify-content: center;
          align-items: center;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
        }

        .preview-plate.vinyl-texture {
          background: #1c261e;
          color: #f4f5f4;
          border: 1px solid rgba(255, 255, 255, 0.25);
        }

        .preview-plate.polymer-texture {
          background: #18221b;
          color: #ffffff;
        }

        .preview-plate.mdf-texture {
          background: #684a32;
          color: #fefae0;
        }

        .plate-inner-border {
          border: 1px solid rgba(255, 255, 255, 0.3);
          border-radius: 4px;
          padding: 8px 14px;
          width: 100%;
          text-align: center;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .preview-name {
          font-size: 14px;
          font-weight: 850;
          letter-spacing: 0.06em;
          text-transform: uppercase;
        }

        .preview-desig {
          font-size: 11px;
          letter-spacing: 0.04em;
          opacity: 0.85;
        }

        /* Quantity and Price Bar */
        .quantity-price-row {
          background: var(--glass-surface-elevated);
          backdrop-filter: var(--glass-blur-sm);
          -webkit-backdrop-filter: var(--glass-blur-sm);
          border: var(--glass-rim);
          box-shadow: var(--glass-shadow-card);
          border-radius: 20px;
          padding: 16px 20px;
          flex-direction: row;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
        }

        .price-summary-meta {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
        }

        .price-edition-name {
          font-size: 13.5px;
          font-weight: 700;
          color: #171820;
          line-height: 1.35;
        }

        .price-display-wrap {
          text-align: right;
          flex-shrink: 0;
        }

        .price-label {
          font-size: 11px;
          font-weight: 700;
          color: #71717a;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .price-value-row {
          display: flex;
          align-items: baseline;
          justify-content: flex-end;
          gap: 2px;
        }

        .price-currency {
          font-size: 18px;
          font-weight: 700;
          color: #171820;
        }

        .price-amount {
          font-size: 28px;
          font-weight: 850;
          color: #171820;
          line-height: 1;
        }

        .price-breakdown-details {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          justify-content: flex-end;
          align-items: center;
          margin-top: 4px;
          font-size: 11px;
          color: #545666;
          font-weight: 600;
        }

        .breakdown-line.paid-add {
          color: #5946D2;
          font-weight: 700;
        }

        .breakdown-line.qty-sub {
          color: #171820;
          font-weight: 700;
        }

        .price-tax-note {
          font-size: 11px;
          color: #5946D2;
          font-weight: 600;
        }

        /* Add to Cart Button */
        .lady-order-btn {
          width: 100%;
          background: #5946D2;
          color: #ffffff;
          border: none;
          border-radius: 9999px;
          padding: 16px 24px;
          font-size: 16px;
          font-weight: 800;
          letter-spacing: 0.01em;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          box-shadow: 0 8px 24px rgba(20, 37, 26, 0.18);
          transition: transform 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease;
        }

        .lady-order-btn:hover {
          background: #1f3827;
          transform: translateY(-2px);
          box-shadow: 0 12px 28px rgba(20, 37, 26, 0.24);
        }

        .lady-order-btn:active {
          transform: translateY(0);
        }

        /* Inline Stepper replacing CTA when matching edition is in bag */
        .lady-inline-bag-stepper {
          width: 100%;
          min-height: 56px;
          border-radius: 9999px;
          background: #171820;
          color: #FFFFFF;
          border: 1px solid rgba(255, 255, 255, 0.12);
          padding: 5px 8px;
          display: grid;
          grid-template-columns: 52px 1fr 52px;
          align-items: center;
          box-shadow: 0 8px 24px rgba(23, 24, 32, 0.18);
          box-sizing: border-box;
        }

        .inline-stepper-btn {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          border: none;
          background: rgba(255, 255, 255, 0.14);
          color: #FFFFFF;
          font-size: 20px;
          font-weight: 700;
          line-height: 1;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          justify-self: center;
          transition: background-color 0.15s ease, transform 0.12s ease;
        }

        .inline-stepper-btn:hover:not(:disabled) {
          background: #5946D2;
        }

        .inline-stepper-btn:active:not(:disabled) {
          transform: scale(0.95);
        }

        .inline-stepper-btn:disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }

        .inline-stepper-value {
          font-size: 18px;
          font-weight: 800;
          font-variant-numeric: tabular-nums;
          text-align: center;
          color: #FFFFFF;
          user-select: none;
        }

        /* Material & Craftsmanship Info Section */
        .lady-craft-info-section {
          padding: 1.25rem 1.4rem;
          background: #fbf9f5;
          border: 1px solid rgba(20, 37, 26, 0.08);
          border-radius: 14px;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }

        .lady-craft-heading {
          margin: 0;
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 0.06em;
          color: #171820;
          text-transform: uppercase;
        }

        .lady-craft-grid {
          display: flex;
          flex-direction: column;
          gap: 1.15rem;
        }

        .lady-craft-item {
          display: flex;
          align-items: flex-start;
          gap: 12px;
        }

        .lady-craft-num {
          font-size: 11px;
          font-weight: 800;
          color: #FFFFFF;
          background: #5946D2;
          padding: 2px 8px;
          border-radius: 6px;
          flex-shrink: 0;
          margin-top: 2px;
          letter-spacing: 0.02em;
        }

        .lady-craft-content {
          flex: 1;
          min-width: 0;
        }

        .lady-craft-title {
          margin: 0 0 5px;
          font-size: 13.5px;
          font-weight: 800;
          color: #171820;
          letter-spacing: -0.01em;
        }

        .lady-craft-text {
          margin: 0;
          font-size: 13px;
          line-height: 1.55;
          color: #52525b;
        }

        .lady-craft-bullets {
          margin: 0;
          padding-left: 1.15rem;
          list-style-type: disc;
          font-size: 13px;
          line-height: 1.55;
          color: #52525b;
        }

        .lady-craft-bullets li {
          margin-bottom: 3px;
        }

        .lady-craft-bullets li:last-child {
          margin-bottom: 0;
        }

        .lady-craft-bullets strong {
          color: #171820;
        }

        /* Trust Footnote */
        .lady-guarantee-row {
          display: flex;
          justify-content: space-around;
          align-items: center;
          padding-top: 0.5rem;
          border-top: 1px solid #D8D1C6;
          font-size: 12px;
          color: #52525b;
          font-weight: 600;
        }

        .guarantee-item {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        @media (max-width: 640px) {
          .lady-craft-info-section {
            padding: 1rem 1rem;
            border-radius: 12px;
          }
          .lady-craft-heading {
            font-size: 12px;
          }
          .lady-craft-grid {
            gap: 1rem;
          }
          .lady-craft-item {
            gap: 10px;
          }
          .lady-craft-title {
            font-size: 13px;
          }
          .lady-craft-text,
          .lady-craft-bullets {
            font-size: 12.5px;
            line-height: 1.5;
          }
          .lady-variant-chips-grid {
            grid-template-columns: 1fr;
          }
          .quantity-price-row {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
          }
          .price-display-wrap {
            text-align: right;
            width: auto;
          }
          .price-value-row {
            justify-content: flex-end;
          }
        }
      `}</style>
    </div>
  );
}
