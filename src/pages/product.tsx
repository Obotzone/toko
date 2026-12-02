import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { idr } from '../lib/utils';
import { ProductCard } from '../components/product-card';

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  originalPrice?: number | null;
  description: string | null;
  imageUrl: string | null;
  type: string;
  stock: number;
}

interface Related {
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string | null;
  type: string;
  stock: number;
}

export const ProductPage = ({ product, related }: { product: Product; related: Related[] }): any => html`
  <script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description || undefined,
    image: product.imageUrl ? [product.imageUrl.startsWith('http') ? product.imageUrl : `/api/images/${product.imageUrl}`] : undefined,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'IDR',
      price: product.price,
      availability: product.type === 'physical' && product.stock <= 0 ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      url: `/products/${product.slug}`
    }
  })}</script>
  <div class="max-w-5xl mx-auto pb-24 md:pb-0">
    <nav aria-label="Navigasi" class="mb-5 text-sm text-zinc-600 dark:text-zinc-300">
      <a href="/" class="hover:text-primary-700 hover:underline">Beranda</a>
      <span aria-hidden="true" class="mx-1.5">/</span>
      <a href="/search" class="hover:text-primary-700 hover:underline">Produk</a>
    </nav>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12 items-start">
      <div class="md:sticky md:top-24 aspect-[4/3] md:aspect-square rounded-xl bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
        ${product.imageUrl
          ? html`<img src="${product.imageUrl.startsWith('http') ? product.imageUrl : `/api/images/${product.imageUrl}`}" alt="${product.name}" class="w-full h-full object-contain" fetchpriority="high" decoding="async">`
          : html`<div class="w-full h-full flex items-center justify-center text-zinc-400"><svg class="w-24 h-24" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg></div>`
        }
      </div>
      <div class="space-y-5">
        <div class="flex flex-wrap gap-2">
          <span class="rounded-full px-3 py-1 text-xs font-semibold ${product.type === 'digital' ? 'bg-primary-700 text-white' : 'bg-sky-700 text-white'}">${product.type === 'digital' ? 'Produk Digital' : 'Produk Fisik'}</span>
          ${product.stock <= 0 && product.type === 'physical' ? html`<span class="rounded-full px-3 py-1 text-xs font-semibold bg-red-100 text-red-800">Stok habis</span>` : (product.type === 'physical' ? html`<span class="rounded-full px-3 py-1 text-xs font-semibold bg-emerald-100 text-emerald-800">Stok tersedia: ${product.stock}</span>` : html`<span class="rounded-full px-3 py-1 text-xs font-semibold bg-emerald-100 text-emerald-800">Tersedia</span>`)}
        </div>
        <h1 class="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white text-balance">${product.name}</h1>
        <div>
          <div class="flex items-baseline gap-3 flex-wrap">
            <p class="text-3xl text-primary-700 dark:text-primary-300 font-bold">${product.price <= 0 ? 'Gratis' : idr(product.price)}</p>
            ${product.originalPrice && product.originalPrice > product.price ? html`<p class="text-lg text-zinc-500 line-through">${idr(product.originalPrice)}</p><span class="rounded bg-emerald-100 px-2 py-0.5 text-sm font-semibold text-emerald-800">Hemat ${Math.round((1 - product.price / product.originalPrice) * 100)}%</span>` : ''}
          </div>
          <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-300">Belum termasuk PPN. Total akhir tampil di halaman pembayaran.</p>
        </div>
        <div class="flex items-center gap-3">
          <div class="flex items-center border border-zinc-300 dark:border-zinc-700 rounded-lg">
            <button type="button" id="qty-dec" aria-label="Kurangi jumlah" class="px-3 py-2 min-w-[44px] min-h-[44px] hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-l-lg">&minus;</button>
            <input type="number" id="qty-input" aria-label="Jumlah" value="1" min="1" max="${product.stock || 99}" inputmode="numeric" class="w-14 text-center border-x border-zinc-300 dark:border-zinc-700 bg-transparent py-2 text-base outline-none">
            <button type="button" id="qty-inc" aria-label="Tambah jumlah" class="px-3 py-2 min-w-[44px] min-h-[44px] hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-r-lg">+</button>
          </div>
          <button id="add-to-cart" data-product='${JSON.stringify(product)}' class="flex-1 min-h-[48px] whitespace-nowrap rounded-lg bg-primary-600 px-4 sm:px-6 py-3 text-white font-semibold hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
            ${product.stock <= 0 && product.type === 'physical' ? 'disabled' : ''}>
            Tambah ke Keranjang
          </button>
        </div>
        <ul class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm text-zinc-700 dark:text-zinc-200">
          <li class="flex items-center gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2"><span aria-hidden="true">&#128179;</span> Transfer bank tersedia</li>
          <li class="flex items-center gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2"><span aria-hidden="true">&#9889;</span> QRIS &amp; e-wallet</li>
          <li class="flex items-center gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2"><span aria-hidden="true">&#128172;</span> Bantuan via WhatsApp</li>
        </ul>
        <details open class="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <summary class="cursor-pointer select-none px-4 py-3 font-semibold min-h-[44px] flex items-center">Deskripsi produk</summary>
          <div class="px-4 pb-4 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200 whitespace-pre-line break-words max-h-[28rem] overflow-y-auto">${product.description || 'Belum ada deskripsi untuk produk ini.'}</div>
        </details>
      </div>
    </div>
    <div class="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur px-4 py-3 flex items-center gap-3" role="region" aria-label="Beli sekarang">
      <div class="min-w-0"><p class="text-xs text-zinc-600 dark:text-zinc-300">Harga</p><p class="font-bold text-primary-700 dark:text-primary-300">${product.price <= 0 ? 'Gratis' : idr(product.price)}</p></div>
      <a href="#add-to-cart" onclick="document.getElementById('add-to-cart').click();return false" class="ml-auto min-h-[48px] inline-flex items-center rounded-lg bg-primary-600 px-6 font-semibold text-white">Tambah ke Keranjang</a>
    </div>
    ${related.length > 0 ? html`
      <section class="mt-16">
        <h2 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white mb-6">Produk Terkait</h2>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-6">
          ${related.map(p => ProductCard(p))}
        </div>
      </section>
    ` : ''}
  </div>
`;
