import React, { useState, useEffect } from 'react';
import ProductCard from './ProductCard';
import { getProducts, type Product } from '../../lib/api/products';

export interface HomeProductSectionProps {
  initialProducts?: Product[];
}

export default function HomeProductSection({ initialProducts = [] }: HomeProductSectionProps) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [loading, setLoading] = useState(initialProducts.length === 0);

  useEffect(() => {
    let isMounted = true;
    getProducts({ limit: 12 })
      .then((res) => {
        if (isMounted && res && Array.isArray(res.products)) {
          // Live API response replaces build-time products (only when API response succeeded)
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

  if (products.length === 0 && !loading) {
    return null;
  }

  const isSingle = products.length === 1;

  return (
    <section className="home-products-section" id="product-cards" aria-label="Product Cards Collection">
      <div className="container">
        <div className={`home-products-grid ${isSingle ? 'is-single-product' : ''}`}>
          {products.map((product, idx) => (
            <ProductCard
              key={product.id || product.slug}
              product={product}
              imageLoading={idx < 4 ? 'eager' : 'lazy'}
            />
          ))}
        </div>
      </div>

      <style>{`
        .home-products-section {
          width: 100%;
          padding: 2.5rem 0 5rem;
          box-sizing: border-box;
          background-color: transparent;
        }

        .home-products-section .container {
          max-width: 1440px;
          margin: 0 auto;
          padding: 0 1.5rem;
          box-sizing: border-box;
        }

        .home-products-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 24px;
          width: 100%;
          box-sizing: border-box;
        }

        /* Appropriate layout when only a single product exists in the catalog:
           Center the product card with intentional proportions rather than pinning to the far left with a 75% void */
        .home-products-grid.is-single-product {
          display: flex;
          justify-content: center;
          max-width: 380px;
          margin: 0 auto;
        }

        .home-products-grid.is-single-product .marshans-product-card-wrap {
          width: 100%;
        }

        @media (max-width: 1100px) {
          .home-products-grid:not(.is-single-product) {
            grid-template-columns: repeat(3, 1fr);
          }
        }

        @media (max-width: 768px) {
          .home-products-section {
            padding: 1.5rem 0 3.25rem;
          }

          .home-products-section .container {
            padding: 0 1rem;
          }

          .home-products-grid:not(.is-single-product) {
            display: flex !important;
            flex-wrap: nowrap;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            -webkit-overflow-scrolling: touch;
            gap: 14px;
            padding: 6px 4px 18px;
            margin: 0 -4px;
            scrollbar-width: none;
          }

          .home-products-grid:not(.is-single-product)::-webkit-scrollbar {
            display: none;
          }

          .home-products-grid:not(.is-single-product) > * {
            flex: 0 0 74%;
            max-width: 280px;
            scroll-snap-align: start;
          }
        }
      `}</style>
    </section>
  );
}
