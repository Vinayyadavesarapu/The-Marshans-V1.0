import React from 'react';

export type SortOption = 'price-asc' | 'price-desc' | 'name-asc' | 'name-desc';

export interface CollectionSortProps {
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  showLabel?: boolean;
}

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'name-asc', label: 'Alphabetical: A to Z' },
  { value: 'name-desc', label: 'Alphabetical: Z to A' }
];

export default function CollectionSort({
  sortBy,
  onSortChange,
  showLabel = true
}: CollectionSortProps) {
  return (
    <div className="collection-sort-wrap">
      {showLabel && (
        <label className="collection-filter-label" htmlFor="collection-sort-select">
          Sort By
        </label>
      )}
      <div className="sort-select-box">
        <select
          id="collection-sort-select"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as SortOption)}
          className="collection-sort-select"
        >
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <svg
          className="sort-chevron"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>

      <style>{`
        .collection-sort-wrap {
          margin-bottom: 24px;
        }

        .collection-filter-label {
          display: block;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #71717a;
          margin-bottom: 8px;
        }

        .sort-select-box {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }

        .collection-sort-select {
          width: 100%;
          height: 44px;
          padding: 0 34px 0 14px;
          font-family: var(--font-sans, 'Manrope', -apple-system, sans-serif);
          font-size: 13.5px;
          font-weight: 600;
          color: var(--mh-forest-deep);
          background: var(--skeu-light-bg);
          border: 1px solid var(--neo-border);
          box-shadow: var(--neo-shadow-sm);
          border-radius: 14px;
          outline: none;
          appearance: none;
          -webkit-appearance: none;
          cursor: pointer;
          transition: border-color 0.18s ease, box-shadow 0.18s ease;
          box-sizing: border-box;
        }

        .collection-sort-select:focus {
          background: #ffffff;
          border-color: var(--mh-forest-emerald);
          box-shadow: 0 0 0 3px rgba(47, 107, 69, 0.16), var(--neo-shadow-sm);
        }

        .sort-chevron {
          position: absolute;
          right: 12px;
          color: #71717a;
          pointer-events: none;
        }
      `}</style>
    </div>
  );
}
