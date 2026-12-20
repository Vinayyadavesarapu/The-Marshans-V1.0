import React from 'react';
import CollectionSearch from './CollectionSearch';
import CollectionSort, { type SortOption } from './CollectionSort';
import CollectionFilters, {
  type FilterState,
  type DynamicFilterOption
} from './CollectionFilters';

export interface CollectionSidebarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  filters: FilterState;
  onFilterChange: (filters: FilterState) => void;
  availableMaterials: DynamicFilterOption[];
  availableFinishes: DynamicFilterOption[];
  priceRange: { min: number; max: number };
  activeFilterCount: number;
  hasBestSellers?: boolean;
  onResetFilters: () => void;
  categoryName: string;
}

export default function CollectionSidebar({
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  filters,
  onFilterChange,
  availableMaterials,
  availableFinishes,
  priceRange,
  activeFilterCount,
  hasBestSellers = false,
  onResetFilters,
  categoryName
}: CollectionSidebarProps) {
  return (
    <aside className="collection-sidebar-root" aria-label="Collection Filters & Sorting">
      <div className="collection-sidebar-inner">
        {/* Real-time search */}
        <CollectionSearch
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          placeholder={`Search ${categoryName}...`}
        />

        {/* Sorting selection */}
        <CollectionSort sortBy={sortBy} onSortChange={onSortChange} />

        {/* Dynamic filters */}
        <CollectionFilters
          filters={filters}
          onFilterChange={onFilterChange}
          availableMaterials={availableMaterials}
          availableFinishes={availableFinishes}
          priceRange={priceRange}
          activeFilterCount={activeFilterCount}
          hasBestSellers={hasBestSellers}
          onResetFilters={onResetFilters}
        />
      </div>

      <style>{`
        .collection-sidebar-root {
          width: 260px;
          flex-shrink: 0;
        }

        .collection-sidebar-inner {
          position: sticky;
          top: 94px;
          background: var(--glass-surface-card);
          backdrop-filter: var(--glass-blur-md);
          -webkit-backdrop-filter: var(--glass-blur-md);
          border: var(--glass-rim);
          border-radius: 22px;
          padding: 20px;
          box-shadow: var(--glass-shadow-card);
          box-sizing: border-box;
          max-height: calc(100vh - 114px);
          overflow-y: auto;
        }

        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
          .collection-sidebar-inner {
            background: var(--glass-fallback-card);
          }
        }

        /* Custom subtle scrollbar */
        .collection-sidebar-inner::-webkit-scrollbar {
          width: 4px;
        }
        .collection-sidebar-inner::-webkit-scrollbar-thumb {
          background: #e4e4e7;
          border-radius: 4px;
        }
      `}</style>
    </aside>
  );
}
