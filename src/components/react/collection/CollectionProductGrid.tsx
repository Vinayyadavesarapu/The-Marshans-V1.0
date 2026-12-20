import React from 'react';
import ProductListingGrid from '../ProductListingGrid';
import type { Product } from '../../../lib/api/products';
import type { FilterState } from './CollectionFilters';

export interface CollectionProductGridProps {
  products: Product[];
  totalBeforeFilters: number;
  activeFilterCount: number;
  filters: FilterState;
  onFilterChange: (filters: FilterState) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onResetFilters: () => void;
  onOpenMobileFilters: () => void;
  categoryName: string;
}

export default function CollectionProductGrid({
  products,
  totalBeforeFilters,
  activeFilterCount,
  filters,
  onFilterChange,
  searchQuery,
  onSearchChange,
  onResetFilters,
  onOpenMobileFilters,
  categoryName
}: CollectionProductGridProps) {
  const hasActiveFilters = activeFilterCount > 0 || Boolean(searchQuery);

  return (
    <div className="collection-grid-root">
      {/* Top Results Bar */}
      <div className="collection-results-bar">
        <div className="results-count-wrap">
          <span className="results-count-text">
            <strong>{products.length}</strong> {products.length === 1 ? 'Artifact' : 'Artifacts'} found
            {totalBeforeFilters > products.length && (
              <span className="results-total-hint"> (out of {totalBeforeFilters})</span>
            )}
          </span>
        </div>

        {/* Mobile Filter & Sort Button */}
        <button
          type="button"
          className="mobile-filter-trigger"
          onClick={onOpenMobileFilters}
          aria-label="Open Filters and Sorting"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="4" y1="21" x2="4" y2="14" />
            <line x1="4" y1="10" x2="4" y2="3" />
            <line x1="12" y1="21" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12" y2="3" />
            <line x1="20" y1="21" x2="20" y2="16" />
            <line x1="20" y1="12" x2="20" y2="3" />
            <line x1="1" y1="14" x2="7" y2="14" />
            <line x1="9" y1="8" x2="15" y2="8" />
            <line x1="17" y1="16" x2="23" y2="16" />
          </svg>
          <span>Filters & Sort</span>
          {activeFilterCount > 0 && (
            <span className="mobile-filter-badge">{activeFilterCount}</span>
          )}
        </button>
      </div>

      {/* Active Filter Chips */}
      {hasActiveFilters && (
        <div className="active-filter-chips">
          {searchQuery && (
            <span className="filter-chip">
              Search: "{searchQuery}"
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="chip-remove"
                aria-label="Remove search filter"
              >
                ✕
              </button>
            </span>
          )}

          {filters.inStockOnly && (
            <span className="filter-chip">
              In Stock Only
              <button
                type="button"
                onClick={() => onFilterChange({ ...filters, inStockOnly: false })}
                className="chip-remove"
                aria-label="Remove in stock filter"
              >
                ✕
              </button>
            </span>
          )}

          {filters.bestSellersOnly && (
            <span className="filter-chip">
              Best Sellers
              <button
                type="button"
                onClick={() => onFilterChange({ ...filters, bestSellersOnly: false })}
                className="chip-remove"
                aria-label="Remove best sellers filter"
              >
                ✕
              </button>
            </span>
          )}

          {filters.selectedMaterials.map((mat) => (
            <span key={mat} className="filter-chip">
              {mat}
              <button
                type="button"
                onClick={() =>
                  onFilterChange({
                    ...filters,
                    selectedMaterials: filters.selectedMaterials.filter((m) => m !== mat)
                  })
                }
                className="chip-remove"
                aria-label={`Remove material ${mat}`}
              >
                ✕
              </button>
            </span>
          ))}

          {filters.selectedFinishes.map((fin) => (
            <span key={fin} className="filter-chip">
              {fin}
              <button
                type="button"
                onClick={() =>
                  onFilterChange({
                    ...filters,
                    selectedFinishes: filters.selectedFinishes.filter((f) => f !== fin)
                  })
                }
                className="chip-remove"
                aria-label={`Remove finish ${fin}`}
              >
                ✕
              </button>
            </span>
          ))}

          <button type="button" onClick={onResetFilters} className="clear-all-chips">
            Reset All
          </button>
        </div>
      )}

      {/* Main Product Grid */}
      {products.length > 0 ? (
        <ProductListingGrid products={products} />
      ) : (
        <div className="collection-empty-state">
          <div className="empty-icon-wrap">
            <svg
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#a1a1aa"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
              <line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
          </div>
          <h3 className="empty-title">No Artifacts Match Your Filter Criteria</h3>
          <p className="empty-desc">
            Try adjusting or resetting your search keywords, material selections, or price range.
          </p>
          <button type="button" onClick={onResetFilters} className="empty-reset-btn">
            Reset Filters
          </button>
        </div>
      )}

      <style>{`
        .collection-grid-root {
          flex: 1;
          width: 100%;
          min-width: 0;
        }

        .collection-results-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 14px;
          margin-bottom: 18px;
          border-bottom: 1px solid rgba(20, 37, 26, 0.08);
        }

        .results-count-text {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13.5px;
          color: var(--mh-ink-muted);
        }

        .results-count-text strong {
          color: var(--mh-forest-deep);
          font-weight: 800;
        }

        .results-total-hint {
          color: var(--mh-ink-soft);
          font-size: 12px;
        }

        .mobile-filter-trigger {
          display: none;
          align-items: center;
          gap: 8px;
          background: var(--skeu-light-bg);
          border: 1px solid var(--neo-border);
          box-shadow: var(--neo-shadow-sm);
          border-radius: 9999px;
          padding: 8px 16px;
          min-height: 40px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 12.5px;
          font-weight: 700;
          color: var(--mh-forest-deep);
          cursor: pointer;
          transition: transform 0.16s ease, box-shadow 0.16s ease;
        }

        .mobile-filter-trigger:hover {
          box-shadow: var(--neo-shadow-md);
          transform: translateY(-1px);
        }

        .mobile-filter-trigger:active {
          box-shadow: var(--neo-pressed);
          transform: translateY(1px);
        }

        .mobile-filter-badge {
          background: var(--mh-forest-deep);
          color: var(--mh-ground-cream);
          font-size: 10px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
        }

        /* Active Filter Chips */
        .active-filter-chips {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          margin-bottom: 20px;
        }

        .filter-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: var(--glass-surface-strong);
          backdrop-filter: var(--glass-blur-sm);
          -webkit-backdrop-filter: var(--glass-blur-sm);
          border: var(--glass-rim);
          box-shadow: var(--neo-shadow-sm);
          border-radius: 9999px;
          padding: 5px 12px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 12px;
          font-weight: 600;
          color: var(--mh-forest-deep);
        }

        .chip-remove {
          background: transparent;
          border: none;
          padding: 0;
          font-size: 11px;
          color: var(--mh-ink-muted);
          cursor: pointer;
          line-height: 1;
        }

        .chip-remove:hover {
          color: var(--mh-rose);
        }

        .clear-all-chips {
          background: transparent;
          border: none;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 11.5px;
          font-weight: 700;
          color: var(--mh-rose);
          cursor: pointer;
          text-decoration: underline;
          padding: 4px 8px;
        }

        /* Empty State */
        .collection-empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 72px 24px;
          background: var(--glass-surface-card);
          backdrop-filter: var(--glass-blur-md);
          -webkit-backdrop-filter: var(--glass-blur-md);
          border: var(--glass-rim);
          box-shadow: var(--glass-shadow-card);
          border-radius: 24px;
          margin-top: 12px;
        }

        .empty-icon-wrap {
          width: 64px;
          height: 64px;
          border-radius: 50%;
          background: rgba(250, 247, 242, 0.9);
          box-shadow: var(--neo-inset);
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 16px;
        }

        .empty-title {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 18px;
          font-weight: 800;
          color: var(--mh-forest-deep);
          margin: 0 0 8px 0;
        }

        .empty-desc {
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 14px;
          color: var(--mh-ink-muted);
          max-width: 440px;
          line-height: 1.5;
          margin: 0 0 20px 0;
        }

        .empty-reset-btn {
          background: var(--skeu-dark-bg);
          color: var(--mh-ground-cream);
          border: 1px solid rgba(255, 255, 255, 0.16);
          box-shadow: var(--skeu-dark-shadow);
          padding: 11px 24px;
          border-radius: 9999px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: transform 0.16s ease, background 0.16s ease;
        }

        .empty-reset-btn:hover {
          background: var(--skeu-dark-hover);
          transform: translateY(-1px);
        }

        /* Responsive Breakpoints */
        @media (max-width: 900px) {
          .mobile-filter-trigger {
            display: inline-flex;
          }
        }
      `}</style>
    </div>
  );
}
