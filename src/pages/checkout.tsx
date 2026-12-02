import { html } from 'hono/html';
import { CheckoutForm } from '../components/checkout-form';

export const CheckoutPage = ({ mayarEnabled = false, settings = {}, storeConfig = { shipping: 15000, taxRate: 0.11 } }: { mayarEnabled?: boolean; settings?: Record<string, string>; storeConfig?: { shipping: number; taxRate: number } }): any => html`
  <div class="max-w-3xl mx-auto">
    <div class="mb-6 flex items-center justify-between gap-3">
      <h1 class="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">Selesaikan pesanan</h1>
      <a href="/search" class="inline-flex min-h-[44px] items-center text-sm text-primary-700 dark:text-primary-300 hover:underline">Tambah produk</a>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
      <div class="lg:col-span-2 order-2 lg:order-1">
        ${CheckoutForm({ mayarEnabled, settings, storeConfig })}
      </div>
      <div class="lg:col-span-1 order-1 lg:order-2">
        <div class="lg:sticky lg:top-24 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6">
          <h2 class="font-semibold mb-4">Pesanan Anda</h2>
          <div id="checkout-cart-items" class="space-y-3">
            <p class="text-sm text-zinc-500">Keranjang kosong</p>
          </div>
        </div>
      </div>
    </div>
  </div>
`;
