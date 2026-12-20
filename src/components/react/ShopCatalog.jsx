import React, { useState, useMemo, useEffect } from 'react';
import ProductListingGrid from './ProductListingGrid';
import CollectionSearch from './collection/CollectionSearch';
import CollectionSort from './collection/CollectionSort';
import { getProducts } from '../../lib/api/products';
import { fetchCategories, resolveBackendCategory } from '../../lib/api/categories';

const CATEGORIES = [
  { id: 'all', name: 'All Drops (Shop)' },
  { id: 'lumo', name: 'LUMO' },
  { id: 'darshanam', name: 'Darshanam' }
];

export default function ShopCatalog({ initialProducts = [], initialCategory = 'all' }) {
  const [products, setProducts] = useState(initialProducts);
  const [loading, setLoading] = useState(initialProducts.length === 0);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('price-asc');
  const [inStockOnly, setInStockOnly] = useState(false);
  // Live backend category id for the selected route slug (undefined while resolving, null if no match)
  const [selectedCategoryId, setSelectedCategoryId] = useState(undefined);

  useEffect(() => {
    if (selectedCategory === 'all') return;
    let isMounted = true;
    setSelectedCategoryId(undefined);
    fetchCategories().then((categories) => {
      if (!isMounted) return;
      if (!categories || !Array.isArray(categories) || categories.length === 0) {
        setSelectedCategoryId(undefined);
        return;
      }
      const category = resolveBackendCategory(selectedCategory, categories);
      setSelectedCategoryId(category ? category.id : null);
    });
    return () => {
      isMounted = false;
    };
  }, [selectedCategory]);

  // Runtime live fetch from Store 2 production API
  useEffect(() => {
    let isMounted = true;
    getProducts({ limit: 100 })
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
  }, []);

  // Sync with URL query param if present
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const cat = params.get('category');
      if (cat) {
        setSelectedCategory(cat);
      }
      const q = params.get('q');
      if (q) {
        setSearchQuery(q);
      }
    }
  }, []);

  const filteredProducts = useMemo(() => {
    let list = [...products];

    // Filter by Category
    if (selectedCategory !== 'all') {
      if (selectedCategoryId === null) {
        list = [];
      } else if (selectedCategoryId != null) {
        list = list.filter((p) => p.category_id === selectedCategoryId);
      } else {
        const normalizeCat = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const target = normalizeCat(selectedCategory).replace(/tribe$/, '');
        list = list.filter((p) => {
          const slug = normalizeCat(p.category_slug || p.category_name).replace(/tribe$/, '');
          return slug === target || (target.length > 0 && (slug.includes(target) || target.includes(slug)));
        });
      }
    }

    // Filter by Search Query
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      list = list.filter((p) => 
        p.name.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q)) ||
        (p.category_name && p.category_name.toLowerCase().includes(q)) ||
        (p.tags && p.tags.some(t => t.toLowerCase().includes(q)))
      );
    }

    // Filter by Stock (missing stock means unknown availability, never 0 or out of stock)
    if (inStockOnly) {
      list = list.filter((p) => (typeof p.stock === 'number' ? p.stock > 0 : true));
    }

    // Sorting (reliable options)
    if (sortBy === 'price-asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'name-asc') {
      list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sortBy === 'name-desc') {
      list.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    }

    return list;
  }, [products, selectedCategory, selectedCategoryId, searchQuery, sortBy, inStockOnly]);

  // Avoid flashing the empty state while live products or the category id are still loading
  const isResolving = loading || (selectedCategory !== 'all' && selectedCategoryId === undefined);

  const updateCategory = (catId) => {
    setSelectedCategory(catId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (catId === 'all') {
        url.searchParams.delete('category');
      } else {
        url.searchParams.set('category', catId);
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  return (
    <div className="shop-catalog-layout">
      {/* Top Filter & Sort Bar */}
      <div className="catalog-control-bar">
        {/* Category Pills */}
        <div className="catalog-category-pills">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => updateCategory(cat.id)}
              className={`cat-pill ${selectedCategory === cat.id ? 'active' : ''}`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Search & Sort Controls */}
        <div className="catalog-right-controls">
          <CollectionSearch
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            placeholder="Search catalog..."
          />
          <CollectionSort sortBy={sortBy} onSortChange={setSortBy} />
        </div>
      </div>

      {/* Prominent Custom Creations Destination (Near Top of Shop — Desktop & Mobile First) */}
      {selectedCategory === 'all' && searchQuery.trim() === '' && (
      <section className="shop-custom-discovery" aria-label="Custom Creations &amp; Bespoke Forge">
        <div className="shop-custom-header">
          <div className="shop-custom-header-copy">
            <span className="shop-custom-eyebrow">THE MARSHANS CUSTOM FORGE</span>
            <h2 className="shop-custom-title">CUSTOM CREATIONS &amp; 3D STUDIO</h2>
            <p className="shop-custom-subtitle">
              Commission engraved architectural sculptures or upload your CAD model for an instant studio fabrication quote.
            </p>
          </div>
          <a href="/categories/custom-forge/" className="shop-custom-all-pill">
            All Custom Editions →
          </a>
        </div>

        <div className="shop-custom-cards-grid">
          <article className="custom-spot-card custom-spot-card--studio">
            <div className="custom-spot-media is-studio">
              <img
                src="/assets/categories/custom-forge/hero.webp"
                alt="THE MARSHANS Custom 3D Printing Studio"
                width="360"
                height="200"
                loading="eager"
                decoding="async"
              />
              <span className="custom-spot-glass-tag is-dark">STL • OBJ • 3MF • STEP</span>
            </div>
            <div className="custom-spot-body">
              <span className="custom-spot-tag is-light">UPLOAD &amp; QUOTE STUDIO</span>
              <h3>Custom 3D Printing Studio</h3>
              <p>5 engineering polymers, color &amp; infill controls, instant live pricing, plus bulk industrial review.</p>
              <a href="/custom-3d/" className="btn custom-spot-cta custom-spot-cta--light">
                Open Custom 3D Studio →
              </a>
            </div>
          </article>

          <article className="custom-spot-card custom-spot-card--sculpt">
            <div className="custom-spot-media">
              <img
                src="/assets/products/custom-forge/name plate front.png"
                alt="Lady Justice Custom Forge Statue"
                width="180"
                height="220"
                loading="eager"
                decoding="async"
              />
              <span className="custom-spot-glass-tag">CUSTOM ENGRAVING</span>
            </div>
            <div className="custom-spot-body">
              <span className="custom-spot-tag">FLAGSHIP BESPOKE EDITION</span>
              <h3>Lady Justice Custom Forge</h3>
              <p>4 dynamic heights (6 in, 1 ft, 1.5 ft, 2 ft) with mounted Vinyl, Polymer, or Wooden MDF plinths.</p>
              <a href="/product/lady-justice/" className="btn btn-primary custom-spot-cta">
                Customize Lady Justice →
              </a>
            </div>
          </article>
        </div>
      </section>
      )}

      {/* Results Header */}
      <div className="catalog-results-header">
        <span className="results-count">
          Showing <strong>{filteredProducts.length}</strong> {filteredProducts.length === 1 ? 'artifact' : 'artifacts'}
        </span>
        {selectedCategory !== 'all' && (
          <button
            type="button"
            onClick={() => updateCategory('all')}
            className="reset-filter-btn"
          >
            Clear Filter ✕
          </button>
        )}
      </div>

      {/* Grid */}
      <ProductListingGrid products={filteredProducts} />

      {filteredProducts.length === 0 && !isResolving && (
        <div className="catalog-empty-state">
          <div className="empty-icon">⚲</div>
          <h3>No matching artifacts found</h3>
          <p>Try searching for a different keyword or browse our rotating universes.</p>
          <button
            type="button"
            onClick={() => {
              updateCategory('all');
              setSearchQuery('');
            }}
            className="btn btn-outline"
          >
            Reset All Filters
          </button>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .shop-catalog-layout {
          width: 100%;
        }

        .catalog-control-bar {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 20px;
          margin-bottom: 24px;
          flex-wrap: wrap;
        }

        .catalog-category-pills {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          scrollbar-width: none;
          padding-bottom: 4px;
        }

        .catalog-category-pills::-webkit-scrollbar {
          display: none;
        }

        .cat-pill {
          font-family: var(--font-sans, sans-serif);
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          padding: 9px 18px;
          border-radius: 9999px;
          background: var(--skeu-light-bg);
          color: var(--mh-forest-deep);
          border: 1px solid var(--neo-border);
          box-shadow: var(--neo-shadow-sm);
          cursor: pointer;
          white-space: nowrap;
          transition: transform 0.16s ease, box-shadow 0.18s ease, background 0.18s ease, color 0.18s ease;
        }

        .cat-pill:hover {
          box-shadow: var(--neo-shadow-md);
          transform: translateY(-1px);
          color: var(--mh-forest-deep);
        }

        .cat-pill:active {
          box-shadow: var(--neo-pressed);
          transform: translateY(1px);
        }

        .cat-pill.active {
          background: var(--skeu-dark-bg);
          color: var(--mh-ground-cream);
          border-color: rgba(255, 255, 255, 0.18);
          box-shadow: var(--skeu-dark-shadow);
        }

        .catalog-right-controls {
          display: flex;
          align-items: flex-end;
          gap: 12px;
        }

        .catalog-right-controls .collection-search-wrap,
        .catalog-right-controls .collection-sort-wrap {
          margin-bottom: 0;
        }

        .catalog-right-controls .collection-search-wrap {
          width: 240px;
        }

        .catalog-right-controls .collection-sort-wrap {
          width: 200px;
        }

        .catalog-results-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 14px;
          margin-bottom: 24px;
          border-bottom: 1px solid rgba(20, 37, 26, 0.08);
        }

        .results-count {
          font-size: 13px;
          color: var(--mh-ink-muted);
        }

        .results-count strong {
          color: var(--mh-forest-deep);
          font-weight: 800;
        }

        .reset-filter-btn {
          background: var(--glass-surface-strong);
          border: var(--glass-rim);
          border-radius: 9999px;
          padding: 6px 14px;
          box-shadow: var(--neo-shadow-sm);
          color: var(--mh-rose);
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }

        .reset-filter-btn:hover {
          transform: translateY(-1px);
          box-shadow: var(--neo-shadow-md);
        }

        .catalog-empty-state {
          text-align: center;
          padding: 64px 24px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          background: var(--glass-surface-card);
          backdrop-filter: var(--glass-blur-md);
          -webkit-backdrop-filter: var(--glass-blur-md);
          border: var(--glass-rim);
          border-radius: 24px;
          box-shadow: var(--glass-shadow-card);
        }

        .empty-icon {
          font-size: 36px;
          color: #a1a1aa;
        }

        .catalog-empty-state h3 {
          font-family: var(--font-display, Impact, sans-serif);
          font-size: 28px;
          color: #18181b;
          margin: 0;
        }

        .catalog-empty-state p {
          font-size: 14px;
          color: #71717a;
          margin: 0 0 16px 0;
          max-width: 400px;
        }

        @media (max-width: 768px) {
          .catalog-control-bar {
            flex-direction: column;
            align-items: stretch;
          }
          .catalog-right-controls .collection-search-wrap {
            flex: 1 1 auto;
            min-width: 0;
            width: auto;
          }
          .catalog-right-controls .collection-sort-wrap {
            flex: 0 0 auto;
            width: 190px;
          }
        }

        @media (max-width: 480px) {
          .catalog-right-controls {
            flex-direction: column;
            align-items: stretch;
          }
          .catalog-right-controls .collection-sort-wrap {
            width: 100%;
          }
        }

        .shop-custom-discovery {
          position: relative;
          overflow: hidden;
          margin: 4px 0 28px 0;
          padding: clamp(20px, 3vw, 28px);
          border-radius: 26px;
          background:
            radial-gradient(60% 70% at 8% 12%, rgba(89, 70, 210, 0.06), transparent 72%),
            radial-gradient(45% 65% at 92% 85%, rgba(185, 168, 245, 0.14), transparent 72%),
            #FFFFFF;
          border: 1px solid #D8D1C6;
          box-shadow: var(--glass-shadow-card);
        }

        .shop-custom-header {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
          margin-bottom: 18px;
        }

        .shop-custom-header-copy {
          max-width: 660px;
        }

        .shop-custom-eyebrow {
          display: inline-block;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          color: #5946D2;
          margin-bottom: 4px;
        }

        .shop-custom-title {
          font-family: var(--font-display, Impact, sans-serif);
          font-size: clamp(26px, 3.6vw, 38px);
          letter-spacing: 0.03em;
          color: #171820;
          margin: 0 0 6px 0;
          line-height: 1.02;
        }

        .shop-custom-subtitle {
          margin: 0;
          font-size: 13.5px;
          line-height: 1.55;
          color: #545666;
        }

        .shop-custom-all-pill {
          display: inline-flex;
          align-items: center;
          padding: 9px 18px;
          border-radius: 9999px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          text-decoration: none;
          background: #F4F0E8;
          border: 1px solid #D8D1C6;
          box-shadow: var(--neo-shadow-sm);
          color: #171820;
          white-space: nowrap;
          transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
        }

        .shop-custom-all-pill:hover {
          transform: translateY(-1px);
          border-color: #5946D2;
          color: #5946D2;
          box-shadow: var(--neo-shadow-md);
        }

        .shop-custom-all-pill:active {
          transform: translateY(1px);
          box-shadow: var(--neo-pressed);
        }

        .shop-custom-cards-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 18px;
        }

        .custom-spot-card {
          display: grid;
          grid-template-columns: 164px minmax(0, 1fr);
          gap: 18px;
          padding: 16px;
          align-items: stretch;
          border-radius: 22px;
          transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.24s ease;
        }

        .custom-spot-card:hover {
          transform: translateY(-3px);
        }

        .custom-spot-card--studio {
          background:
            radial-gradient(65% 75% at 15% 15%, rgba(89, 70, 210, 0.24), transparent 72%),
            var(--glass-surface-dark) !important;
          backdrop-filter: var(--glass-blur-md);
          -webkit-backdrop-filter: var(--glass-blur-md);
          border: 1px solid rgba(185, 168, 245, 0.24) !important;
          box-shadow: var(--glass-shadow-dark) !important;
        }

        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
          .shop-custom-discovery {
            background: #FFFFFF;
          }
          .custom-spot-card--studio {
            background: #171820 !important;
          }
        }

        .custom-spot-card--studio h3 {
          color: #FFFFFF !important;
        }

        .custom-spot-card--studio p {
          color: rgba(244, 240, 232, 0.86) !important;
        }

        .custom-spot-media {
          position: relative;
          min-height: 158px;
          border-radius: 16px;
          background: #F4F0E8;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 10px;
          overflow: hidden;
          border: 1px solid rgba(216, 209, 198, 0.85);
        }

        .custom-spot-media img {
          width: 100%;
          height: 100%;
          max-height: 150px;
          object-fit: contain;
          display: block;
        }

        .custom-spot-media.is-studio {
          padding: 0;
          background: #171820;
          border-color: rgba(185, 168, 245, 0.22);
        }

        .custom-spot-media.is-studio img {
          max-height: none;
          object-fit: cover;
          object-position: center 20%;
        }

        .custom-spot-glass-tag {
          position: absolute;
          bottom: 8px;
          left: 8px;
          padding: 4px 9px;
          border-radius: 9999px;
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.09em;
          background: rgba(255, 255, 255, 0.92);
          color: #171820;
          border: 1px solid rgba(216, 209, 198, 0.9);
          backdrop-filter: blur(8px);
        }

        .custom-spot-glass-tag.is-dark {
          background: #C8E66B;
          color: #171820;
          border-color: rgba(255, 255, 255, 0.45);
        }

        .custom-spot-body {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
          gap: 7px;
          min-width: 0;
        }

        .custom-spot-tag {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #5946D2;
        }

        .custom-spot-tag.is-light {
          color: #B9A8F5;
        }

        .custom-spot-body h3 {
          font-size: 18px;
          font-weight: 800;
          color: #171820;
          margin: 0;
          line-height: 1.2;
        }

        .custom-spot-body p {
          font-size: 12.5px;
          line-height: 1.5;
          color: #545666;
          margin: 0 0 4px 0;
        }

        .custom-spot-cta {
          padding: 10px 18px;
          font-size: 11.5px;
          font-weight: 800;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          min-height: 40px;
        }

        .custom-spot-cta--light {
          background: linear-gradient(180deg, #FFFFFF 0%, #F4F0E8 100%) !important;
          color: #171820 !important;
          border: 1px solid rgba(255, 255, 255, 0.9) !important;
          box-shadow: 0 6px 14px rgba(0, 0, 0, 0.25) !important;
        }

        .custom-spot-cta--light:hover {
          background: #C8E66B !important;
          color: #171820 !important;
        }

        @media (max-width: 980px) {
          .shop-custom-cards-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 768px) {
          .shop-custom-discovery {
            margin: 0 0 22px 0;
            padding: 16px;
            border-radius: 22px;
          }
          .shop-custom-cards-grid {
            display: flex !important;
            flex-wrap: nowrap !important;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            gap: 12px;
            padding-bottom: 4px;
          }
          .shop-custom-cards-grid::-webkit-scrollbar {
            display: none;
          }
          .custom-spot-card {
            flex: 0 0 84%;
            scroll-snap-align: start;
            grid-template-columns: 1fr;
            gap: 12px;
            padding: 14px;
          }
          .custom-spot-media {
            min-height: 138px;
            height: 138px;
          }
          .custom-spot-cta {
            width: 100%;
          }
        }
      ` }} />
    </div>
  );
}
