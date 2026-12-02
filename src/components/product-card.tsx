import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { idr } from '../lib/utils';

interface ProductCardProps { originalPrice?: number | null;
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string | null;
  type: string;
  stock: number;
}

export const ProductCard = ({ id, name, slug, price, originalPrice, imageUrl, type, stock }: ProductCardProps): any => html`
  <a href="/products/${slug}" aria-label="Lihat ${name}" class="group block rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary-500 transition-shadow overflow-hidden">
    <div class="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 overflow-hidden relative">
      ${imageUrl 
        ? html`<img src="${imageUrl.startsWith('http') ? imageUrl : `/api/images/${imageUrl}`}" alt="${name}" class="w-full h-full object-contain group-hover:scale-[1.02] transition-transform duration-300" loading="lazy" decoding="async">`
        : html`<div class="w-full h-full flex items-center justify-center text-zinc-400"><svg class="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg></div>`
      }
      <div class="absolute top-2 left-2 flex gap-2">
        <span class="rounded-full px-2 py-0.5 text-xs font-semibold ${type === 'digital' ? 'bg-primary-700 text-white' : 'bg-sky-700 text-white'}">
          ${type === 'digital' ? 'Digital' : 'Fisik'}
        </span>
        ${stock <= 0 && type === 'physical' ? html`<span class="rounded-full px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300">Habis</span>` : ''}
      </div>
    </div>
    <div class="p-4">
      <h3 class="font-semibold text-zinc-900 dark:text-white line-clamp-2 mb-2 group-hover:text-primary-700 transition-colors">${name}</h3>
      <div class="flex items-baseline gap-2 flex-wrap">
        <p class="text-lg text-primary-700 dark:text-primary-300 font-bold">${price <= 0 ? 'Gratis' : idr(price)}</p>
        ${originalPrice && originalPrice > price ? html`<p class="text-sm text-zinc-500 line-through">${idr(originalPrice)}</p><span class="rounded bg-emerald-100 dark:bg-emerald-900/40 px-1.5 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">Hemat ${Math.round((1 - price / originalPrice) * 100)}%</span>` : ''}
      </div>
      <span class="mt-3 inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-primary-600 px-3 text-sm font-semibold text-primary-700 dark:text-primary-300 group-hover:bg-primary-600 group-hover:text-white transition-colors">Lihat detail</span>
    </div>
  </a>
`;
