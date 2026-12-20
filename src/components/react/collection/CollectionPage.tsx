import React, { useState, useMemo, useEffect } from 'react';
import { getProducts, type Product } from '../../../lib/api/products';
import { getCategoryMeta, type CategoryMeta } from '../../../config/categoriesConfig';
import CollectionHero from './CollectionHero';
import CollectionSidebar from './CollectionSidebar';
import CollectionProductGrid from './CollectionProductGrid';
import CollectionSearch from './CollectionSearch';
import CollectionSort, { type SortOption } from './CollectionSort';
import CollectionFilters, {
  type FilterState,
  type DynamicFilterOption
} from './CollectionFilters';

export interface CollectionPageProps {
  categorySlug: string;
  initialProducts: Product[];
  categoryMeta?: CategoryMeta;
}

export default function CollectionPage({
  categorySlug,
  initialProducts = [],
  categoryMeta
}: CollectionPageProps) {
  const meta = categoryMeta || getCategoryMeta(categorySlug);

  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [loading, setLoading] = useState(initialProducts.length === 0);

  // Runtime live fetch from Store 2 production API for this category
  useEffect(() => {
    let isMounted = true;
    getProducts({ category_slug: categorySlug, limit: 50 })
      .then((res) => {
        if (isMounted && res && Array.isArray(res.products)) {
          // Live API response replaces build-time products (even when it is now empty)
          if (res.ok) {
            setProducts(res.products);
          }
          setLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [categorySlug]);

  // Dynamic Price Range from Catalog
  const { minCatalogPrice, maxCatalogPrice } = useMemo(() => {
    if (!products || products.length === 0) {
      return { minCatalogPrice: 0, maxCatalogPrice: 10000 };
    }
    const prices = products.map((p) => p.price);
    return {
      minCatalogPrice: Math.min(...prices),
      maxCatalogPrice: Math.max(...prices)
    };
  }, [products]);

  // Check if any products have best seller flag
  const hasBestSellers = useMemo(() => {
    return products.some((p) => Boolean(p.is_best_seller));
  }, [products]);

  // State
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('name-asc');
  const [filters, setFilters] = useState<FilterState>({
    inStockOnly: false,
    bestSellersOnly: false,
    selectedMaterials: [],
    selectedFinishes: [],
    minPrice: minCatalogPrice,
    maxPrice: maxCatalogPrice
  });

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Sync price limits if catalog changes
  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      minPrice: minCatalogPrice,
      maxPrice: maxCatalogPrice
    }));
  }, [minCatalogPrice, maxCatalogPrice]);

  // Lock body scroll when mobile filter is open
  useEffect(() => {
    if (mobileFilterOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileFilterOpen]);

  // Extract Dynamic Filter Options from Product Data
  const availableMaterials: DynamicFilterOption[] = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      if (Array.isArray(p.materials)) {
        p.materials.forEach((m) => {
          if (m && m.name) {
            map.set(m.name, (map.get(m.name) || 0) + 1);
          }
        });
      }
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [products]);

  const availableFinishes: DynamicFilterOption[] = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      if (Array.isArray(p.finishing_options)) {
        p.finishing_options.forEach((f) => {
          if (f && f.name) {
            map.set(f.name, (map.get(f.name) || 0) + 1);
          }
        });
      }
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [products]);

  // Active filter count calculation
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.inStockOnly) count++;
    if (filters.bestSellersOnly) count++;
    count += filters.selectedMaterials.length;
    count += filters.selectedFinishes.length;
    if (filters.maxPrice < maxCatalogPrice) count++;
    return count;
  }, [filters, maxCatalogPrice]);

  // Reset Filters handler
  const handleResetFilters = () => {
    setSearchQuery('');
    setFilters({
      inStockOnly: false,
      bestSellersOnly: false,
      selectedMaterials: [],
      selectedFinishes: [],
      minPrice: minCatalogPrice,
      maxPrice: maxCatalogPrice
    });
  };

  // Filter and Sort Pipeline
  const filteredProducts = useMemo(() => {
    let result = [...products];

    // 1. Search Query Filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.short_description?.toLowerCase().includes(q) ||
          p.sku?.toLowerCase().includes(q) ||
          p.category_name?.toLowerCase().includes(q) ||
          p.tags?.some((t) => t.toLowerCase().includes(q))
      );
    }

    // 2. In Stock Only (treat missing/unknown stock as available; never as 0 or out of stock)
    if (filters.inStockOnly) {
      result = result.filter((p) => (typeof p.stock === 'number' ? p.stock > 0 : true));
    }

    // 3. Best Sellers Only
    if (filters.bestSellersOnly) {
      result = result.filter((p) => p.is_best_seller);
    }

    // 4. Materials Filter
    if (filters.selectedMaterials.length > 0) {
      result = result.filter((p) =>
        p.materials?.some((m) => filters.selectedMaterials.includes(m.name))
      );
    }

    // 5. Finishes Filter
    if (filters.selectedFinishes.length > 0) {
      result = result.filter((p) =>
        p.finishing_options?.some((f) => filters.selectedFinishes.includes(f.name))
      );
    }

    // 6. Price Range Filter
    if (maxCatalogPrice > minCatalogPrice) {
      result = result.filter(
        (p) => p.price >= filters.minPrice && p.price <= filters.maxPrice
      );
    }

    // 7. Sorting (supported reliable options)
    result.sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'name-desc') return b.name.localeCompare(a.name);
      return a.name.localeCompare(b.name);
    });

    return result;
  }, [products, searchQuery, filters, sortBy, minCatalogPrice, maxCatalogPrice]);

  return (
    <div className="collection-page-root">
      {/* 1. Category Hero */}
      <CollectionHero category={meta} totalProducts={products.length} />

      {/* 2. Breadcrumbs */}
      <div className="collection-breadcrumbs-bar">
        <div className="collection-container">
          <nav className="breadcrumbs-nav" aria-label="Breadcrumbs">
            <a href="/#home-carousel-section" className="breadcrumb-link">
              Home
            </a>
            <span className="breadcrumb-sep">&gt;</span>
            <span className="breadcrumb-link">Universes</span>
            <span className="breadcrumb-sep">&gt;</span>
            <span className="breadcrumb-current">{meta.name}</span>
          </nav>
        </div>
      </div>

      {/* 3. Main Workspace: Sidebar + Product Grid */}
      <div className="collection-main-section">
        <div className="collection-container collection-layout-grid">
          {/* Desktop Left Sidebar */}
          <div className="desktop-sidebar-container">
            <CollectionSidebar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              sortBy={sortBy}
              onSortChange={setSortBy}
              filters={filters}
              onFilterChange={setFilters}
              availableMaterials={availableMaterials}
              availableFinishes={availableFinishes}
              priceRange={{ min: minCatalogPrice, max: maxCatalogPrice }}
              activeFilterCount={activeFilterCount}
              hasBestSellers={hasBestSellers}
              onResetFilters={handleResetFilters}
              categoryName={meta.name}
            />
          </div>

          {/* Right Product Grid */}
          <CollectionProductGrid
            products={filteredProducts}
            totalBeforeFilters={products.length}
            activeFilterCount={activeFilterCount}
            filters={filters}
            onFilterChange={setFilters}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onResetFilters={handleResetFilters}
            onOpenMobileFilters={() => setMobileFilterOpen(true)}
            categoryName={meta.name}
          />
        </div>
      </div>

      {/* 4. Mobile Filter & Sort Drawer Modal */}
      <div
        className={`mobile-filter-backdrop ${mobileFilterOpen ? 'open' : ''}`}
        onClick={() => setMobileFilterOpen(false)}
        aria-hidden={!mobileFilterOpen}
      />

      <div
        className={`mobile-filter-drawer ${mobileFilterOpen ? 'open' : ''}`}
        aria-hidden={!mobileFilterOpen}
        role="dialog"
        aria-label="Filter and Sort Products"
      >
        <div className="mobile-drawer-header">
          <div className="drawer-title-wrap">
            <span className="drawer-title">FILTER & SORT</span>
            {activeFilterCount > 0 && (
              <span className="drawer-count-badge">({activeFilterCount} active)</span>
            )}
          </div>
          <button
            type="button"
            className="drawer-close-btn"
            onClick={() => setMobileFilterOpen(false)}
            aria-label="Close filters"
          >
            ✕
          </button>
        </div>

        <div className="mobile-drawer-body">
          {/* Search inside mobile drawer */}
          <CollectionSearch
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            placeholder={`Search ${meta.name}...`}
          />

          {/* Sort inside mobile drawer */}
          <CollectionSort sortBy={sortBy} onSortChange={setSortBy} />

          {/* Filters inside mobile drawer */}
          <CollectionFilters
            filters={filters}
            onFilterChange={setFilters}
            availableMaterials={availableMaterials}
            availableFinishes={availableFinishes}
            priceRange={{ min: minCatalogPrice, max: maxCatalogPrice }}
            activeFilterCount={activeFilterCount}
            hasBestSellers={hasBestSellers}
            onResetFilters={handleResetFilters}
          />
        </div>

        <div className="mobile-drawer-footer">
          <button
            type="button"
            onClick={handleResetFilters}
            className="drawer-reset-btn"
          >
            Reset All
          </button>
          <button
            type="button"
            onClick={() => setMobileFilterOpen(false)}
            className="drawer-apply-btn"
          >
            Show {filteredProducts.length} Artifacts
          </button>
        </div>
      </div>

      <style>{`
        .collection-page-root {
          background: transparent;
          width: 100%;
          min-height: 85vh;
          box-sizing: border-box;
        }

        .collection-container {
          max-width: 1480px;
          margin: 0 auto;
          padding: 0 1.5rem;
          box-sizing: border-box;
        }

        /* Breadcrumbs */
        .collection-breadcrumbs-bar {
          background: rgba(244, 240, 232, 0.82);
          backdrop-filter: var(--glass-blur-sm);
          -webkit-backdrop-filter: var(--glass-blur-sm);
          border-bottom: 1px solid rgba(216, 209, 198, 0.72);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 4px 14px -8px rgba(23, 24, 32, 0.08);
          padding: 14px 0;
        }

        .breadcrumbs-nav {
          display: flex;
          align-items: center;
          gap: 8px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 12px;
          font-weight: 500;
          color: var(--cc-text-muted);
          flex-wrap: wrap;
        }

        .breadcrumb-link {
          color: var(--cc-text-muted);
          text-decoration: none;
          transition: color 0.15s ease;
        }

        .breadcrumb-link:hover {
          color: var(--cc-indigo);
        }

        .breadcrumb-sep {
          color: #6E7082;
          font-size: 10px;
        }

        .breadcrumb-current {
          color: var(--cc-ink);
          font-weight: 700;
        }

        /* Main Grid Section */
        .collection-main-section {
          padding: 36px 0 80px;
          background: transparent;
        }

        .collection-layout-grid {
          display: flex;
          align-items: flex-start;
          gap: 28px;
        }

        .desktop-sidebar-container {
          display: block;
        }

        /* Mobile Drawer (Dark Ink Black glass panel for balanced contrast) */
        .mobile-filter-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(23, 24, 32, 0.56);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          z-index: 1100;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.25s ease;
        }

        .mobile-filter-backdrop.open {
          opacity: 1;
          pointer-events: auto;
        }

        .mobile-filter-drawer {
          position: fixed;
          top: 0;
          right: 0;
          bottom: 0;
          width: 88%;
          max-width: 380px;
          background: var(--glass-surface-elevated);
          backdrop-filter: var(--glass-blur-lg);
          -webkit-backdrop-filter: var(--glass-blur-lg);
          border-left: var(--glass-rim);
          z-index: 1101;
          transform: translateX(100%);
          transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          display: flex;
          flex-direction: column;
          box-shadow: -12px 0 36px rgba(23, 24, 32, 0.24);
        }

        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
          .collection-breadcrumbs-bar {
            background: #F4F0E8;
          }
          .mobile-filter-drawer {
            background: #F4F0E8;
          }
        }

        .mobile-filter-drawer.open {
          transform: translateX(0);
        }

        .mobile-drawer-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 18px 20px;
          border-bottom: 1px solid rgba(23, 24, 32, 0.08);
        }

        .drawer-title-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .drawer-title {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 800;
          letter-spacing: 0.1em;
          color: var(--cc-ink);
        }

        .drawer-count-badge {
          font-size: 12px;
          color: var(--cc-indigo);
          font-weight: 700;
        }

        .drawer-close-btn {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: var(--skeu-light-bg);
          border: 1px solid var(--neo-border);
          box-shadow: var(--neo-shadow-sm);
          font-size: 14px;
          color: var(--cc-ink);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        .mobile-drawer-body {
          flex: 1;
          overflow-y: auto;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .mobile-drawer-footer {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px 20px calc(16px + env(safe-area-inset-bottom, 0px));
          border-top: 1px solid rgba(23, 24, 32, 0.08);
          background: var(--glass-surface-strong);
        }

        .drawer-reset-btn {
          flex: 1;
          height: 44px;
          background: var(--skeu-light-bg);
          border: 1px solid var(--neo-border);
          box-shadow: var(--neo-shadow-sm);
          border-radius: 9999px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 700;
          color: var(--cc-ink);
          cursor: pointer;
        }

        .drawer-apply-btn {
          flex: 2;
          height: 44px;
          background: var(--cc-btn-primary-bg);
          border: 1px solid rgba(255, 255, 255, 0.2);
          box-shadow: var(--cc-btn-primary-shadow);
          border-radius: 9999px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 700;
          color: #FFFFFF;
          cursor: pointer;
        }

        /* Breakpoints */
        @media (max-width: 960px) {
          .desktop-sidebar-container {
            display: none;
          }
          .collection-layout-grid {
            gap: 0;
          }
          .collection-main-section {
            padding: 24px 0 64px;
          }
        }

        @media (max-width: 640px) {
          .collection-container {
            padding: 0 1rem;
          }
        }
      `}</style>
    </div>
  );
}
