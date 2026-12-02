import { html } from 'hono/html';
import { ProductCard } from '../components/product-card';

interface Product {
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string | null;
  type: string;
  stock: number;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
}

export const HomePage = ({ products, categories, settings = {} }: { products: Product[]; categories: Category[]; settings?: Record<string, string> }): any => {
  const heroTitle = settings['hero_title'] || 'Produk Digital Siap Pakai, Aktif dalam Hitungan Menit';
  const heroSubtitle = settings['hero_subtitle'] || 'Akun premium, panduan, dan layanan digital. Bayar dengan QRIS atau e-wallet, pesanan diproses setelah pembayaran terkonfirmasi.';
  const heroBtnText = settings['hero_button_text'] || 'Lihat Semua Produk';
  const heroBtnUrl = settings['hero_button_url'] || '/search';
  const waDigits = (settings['whatsapp_number'] || '').replace(/\D/g, '');
  const heroBg = settings['hero_bg_color'] || 'from-primary-600/90 to-primary-600/30';
  const heroImg = settings['hero_image'] || '';
  return html`
  <div class="space-y-12 md:space-y-16">
    <section class="relative rounded-2xl overflow-hidden bg-primary-600 text-white p-6 sm:p-8 md:p-12 min-h-[220px] md:min-h-[280px] flex items-center">
      ${heroImg ? html`<div class="absolute inset-0"><img src="${heroImg.startsWith('http') ? heroImg : '/api/images/' + heroImg}" class="w-full h-full object-cover"></div>` : ''}
      <div class="relative z-10 max-w-2xl">
        <h1 class="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight mb-3 md:mb-4 text-balance">${heroTitle}</h1>
        <p class="text-base sm:text-lg text-white/90 mb-6 md:mb-7 max-w-xl">${heroSubtitle}</p>
        <div class="flex flex-wrap gap-3">
          <a href="${heroBtnUrl}" class="inline-flex min-h-[48px] items-center rounded-lg bg-white text-primary-700 px-6 py-3 font-semibold shadow-sm hover:bg-primary-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary-600 transition-colors">${heroBtnText}</a>
          ${waDigits ? html`<a href="https://wa.me/${waDigits}" rel="noopener" class="inline-flex min-h-[48px] items-center rounded-lg border border-white/60 px-6 py-3 font-semibold text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors">Tanya via WhatsApp</a>` : ''}
        </div>
      </div>
      <div class="absolute inset-0 bg-gradient-to-r ${heroBg}"></div>
    </section>

    <section>
      <div class="flex flex-wrap justify-between items-end gap-3 mb-6 md:mb-8">
        <div>
          <h2 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">Produk Unggulan</h2>
          <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-300">Produk yang paling sering dipesan.</p>
        </div>
        <a href="/search" class="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary-700 dark:text-primary-300 hover:underline">Lihat semua &rarr;</a>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
        ${products.map(p => ProductCard(p))}
      </div>
    </section>

    <section>
      <h2 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white mb-8">Kategori</h2>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        ${categories.map(c => html`
          <a href="/categories/${c.slug}" class="group rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center hover:shadow-md transition-shadow">
            <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center text-primary-600 group-hover:scale-110 transition-transform">
              ${c.imageUrl ? html`<img src="${c.imageUrl.startsWith('http') ? c.imageUrl : `/api/images/${c.imageUrl}`}" alt="${c.name}" class="w-full h-full object-cover rounded-full">` : html`<svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path></svg>`}
            </div>
            <h3 class="font-semibold text-gray-900 dark:text-white group-hover:text-primary-600">${c.name}</h3>
          </a>
        `)}
      </div>
    </section>

    <section aria-label="Cara belanja" class="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 md:p-10">
      <h2 class="text-xl font-bold tracking-tight text-zinc-900 dark:text-white mb-6">Cara belanja</h2>
      <ol class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <li class="flex gap-4"><span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900 font-bold text-primary-700 dark:text-primary-200">1</span><div><p class="font-semibold">Pilih produk</p><p class="text-sm text-zinc-600 dark:text-zinc-300">Baca deskripsi dan harga, lalu tambahkan ke keranjang.</p></div></li>
        <li class="flex gap-4"><span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900 font-bold text-primary-700 dark:text-primary-200">2</span><div><p class="font-semibold">Bayar</p><p class="text-sm text-zinc-600 dark:text-zinc-300">QRIS, e-wallet, virtual account, atau transfer bank.</p></div></li>
        <li class="flex gap-4"><span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900 font-bold text-primary-700 dark:text-primary-200">3</span><div><p class="font-semibold">Pesanan diproses</p><p class="text-sm text-zinc-600 dark:text-zinc-300">Pantau statusnya di halaman <a href="/track" class="font-medium text-primary-700 dark:text-primary-300 underline">Lacak Pesanan</a>.</p></div></li>
      </ol>
    </section>
  </div>
` };