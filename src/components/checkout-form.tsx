import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';

export const CheckoutForm = ({ mayarEnabled = false, settings = {}, storeConfig = { shipping: 15000, taxRate: 0.11 } }: { mayarEnabled?: boolean; settings?: Record<string, string>; storeConfig?: { shipping: number; taxRate: number } }): any => html`
  ${html`<script>window.STORE_CONFIG = { shipping: ${storeConfig.shipping}, taxRate: ${storeConfig.taxRate} };</script>`}
  <form id="checkout-form" class="space-y-6">
    <input type="hidden" id="checkout-items-input" name="items" value="[]">

    <fieldset class="space-y-4">
      <legend class="text-base font-semibold text-zinc-900 dark:text-white mb-1">Data pembeli</legend>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label for="customer_name" class="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1">Nama lengkap <span class="text-red-600" aria-hidden="true">*</span></label>
          <input type="text" id="customer_name" name="customer_name" autocomplete="name" enterkeyhint="next" required placeholder="Nama sesuai identitas" class="w-full min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-base shadow-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 outline-none">
        </div>
        <div>
          <label for="customer_email" class="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1">Email <span class="text-red-600" aria-hidden="true">*</span></label>
          <input type="email" id="customer_email" name="customer_email" autocomplete="email" enterkeyhint="next" required placeholder="nama@email.com" class="w-full min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-base shadow-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 outline-none">
          <p class="mt-1 text-xs text-zinc-600 dark:text-zinc-300">Dipakai untuk bukti pesanan dan melacak status.</p>
        </div>
        <div class="md:col-span-2">
          <label for="customer_phone" class="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1">Nomor HP / WhatsApp ${mayarEnabled ? html`<span class="text-red-600" aria-hidden="true">*</span>` : html`<span class="font-normal text-zinc-600 dark:text-zinc-300">(opsional)</span>`}</label>
          <input type="tel" id="customer_phone" name="customer_phone" autocomplete="tel" inputmode="tel" enterkeyhint="next" placeholder="08xxxxxxxxxx" class="w-full min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-base shadow-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 outline-none">
          <p class="mt-1 text-xs text-zinc-600 dark:text-zinc-300">${mayarEnabled ? 'Untuk konfirmasi pembayaran.' : 'Dipakai bila kami perlu menghubungi Anda soal pesanan.'}</p>
        </div>
        <div class="md:col-span-2" id="address-field">
          <label for="shipping_address" class="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1">Alamat pengiriman <span class="font-normal text-zinc-600 dark:text-zinc-300">(hanya untuk produk fisik)</span></label>
          <textarea id="shipping_address" name="shipping_address" autocomplete="street-address" enterkeyhint="done" rows="3" class="w-full min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-base shadow-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 outline-none" placeholder="Jalan, nomor, kelurahan, kota, kode pos"></textarea>
        </div>
      </div>
    </fieldset>

    <fieldset>
      <legend class="text-base font-semibold text-zinc-900 dark:text-white mb-3">Metode pembayaran</legend>
      <div id="payment-options" class="space-y-3">
        <div id="free-payment-notice" class="hidden rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-200">Produk ini gratis. Tidak perlu pembayaran.</div>
        ${mayarEnabled ? html`
        <label class="flex items-start gap-3 p-4 min-h-[64px] border border-zinc-300 dark:border-zinc-700 rounded-xl cursor-pointer hover:border-primary-400 has-[:checked]:border-primary-600 has-[:checked]:ring-2 has-[:checked]:ring-primary-500/30 has-[:checked]:bg-primary-50 dark:has-[:checked]:bg-primary-900/20">
          <input type="radio" name="paymentMethod" value="mayar" checked class="mt-1 h-5 w-5 text-primary-600 focus:ring-primary-500">
          <div>
            <span class="block font-medium text-sm">QRIS, e-wallet, atau virtual account</span>
            <span class="block text-sm text-zinc-600 dark:text-zinc-300 mt-0.5">Bayar lewat QRIS, e-wallet, atau virtual account bank. Terverifikasi otomatis setelah dibayar.</span>
          </div>
        </label>
        ` : ''}

        <label class="flex items-start gap-3 p-4 min-h-[64px] border border-zinc-300 dark:border-zinc-700 rounded-xl cursor-pointer hover:border-primary-400 has-[:checked]:border-primary-600 has-[:checked]:ring-2 has-[:checked]:ring-primary-500/30 has-[:checked]:bg-primary-50 dark:has-[:checked]:bg-primary-900/20">
          <input type="radio" name="paymentMethod" value="manual" ${mayarEnabled ? '' : 'checked'} class="mt-1 h-5 w-5 text-primary-600 focus:ring-primary-500">
          <div>
            <span class="block font-medium text-sm">Transfer Bank Manual</span>
            <span class="block text-sm text-zinc-600 dark:text-zinc-300 mt-0.5">Transfer ke rekening kami. Pesanan diproses setelah admin memverifikasi pembayaran.</span>
          </div>
        </label>

      </div>
    </fieldset>

    <div class="bg-zinc-50 dark:bg-zinc-900 p-4 rounded-lg border border-zinc-200 dark:border-zinc-800">
      <div class="flex justify-between mb-2 text-sm">
        <span class="text-zinc-600 dark:text-zinc-400">Subtotal</span>
        <span id="subtotal-amount">Rp 0</span>
      </div>
      <div class="flex justify-between mb-2 text-sm">
        <span class="text-zinc-600 dark:text-zinc-400">Pengiriman</span>
        <span id="shipping-cost">Rp 0</span>
      </div>
      <div class="flex justify-between mb-2 text-sm">
        <span class="text-zinc-600 dark:text-zinc-400">Pajak (PPN ${Math.round(storeConfig.taxRate * 100)}%)</span>
        <span id="tax-amount">Rp 0</span>
      </div>
      <div class="flex justify-between mb-2 text-sm" id="discount-row" style="display:none">
        <span class="text-green-600 dark:text-green-400">Diskon</span>
        <span id="discount-amount" class="text-green-600 dark:text-green-400">-Rp 0</span>
      </div>
      <div class="flex justify-between font-semibold text-lg border-t border-zinc-200 dark:border-zinc-800 mt-2 pt-2">
        <span>Total</span>
        <span id="total-amount">Rp 0</span>
      </div>
    </div>

    ${settings && settings.whatsapp_number ? html`
      <div class="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-md text-sm">
        <p class="text-blue-800 dark:text-blue-200"> Ada kendala? Hubungi <a href="https://wa.me/${settings.whatsapp_number}" target="_blank" class="font-medium underline">WhatsApp Admin</a></p>
      </div>
    ` : ""}

    <div class="p-4 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
      <label for="discount-input" class="block text-sm font-medium mb-2">Punya kode diskon?</label>
      <div class="flex gap-2" id="discount-input-group">
        <input type="text" id="discount-input" placeholder="Masukkan kode" class="flex-1 min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-base" autocomplete="off">
        <button type="button" id="discount-btn" class="min-h-[44px] rounded-lg bg-zinc-100 dark:bg-zinc-800 px-4 py-2 text-sm font-medium hover:bg-zinc-200 dark:hover:bg-zinc-700">Gunakan</button>
      </div>
      <div id="discount-applied" class="flex items-center justify-between gap-2" style="display:none">
        <span id="discount-status" class="text-xs text-green-600"></span>
        <button type="button" onclick="removeDiscount()" class="text-xs text-red-500 hover:text-red-700">Hapus</button>
      </div>
      <input type="hidden" id="discount-code" name="discountCode" value="">
      <p id="discount-msg" class="text-xs mt-1 text-zinc-500"></p>
    </div>

    <button id="checkout-submit" type="submit" disabled class="w-full min-h-[52px] rounded-xl bg-primary-600 px-4 py-3 text-base text-white font-semibold hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed">
      Bayar Sekarang
    </button>
    <p class="text-center text-xs text-zinc-600 dark:text-zinc-300">Dengan membayar, Anda menyetujui <a href="/privacy" class="underline">kebijakan privasi</a> dan <a href="/shipping" class="underline">info pengiriman</a>.</p>
  </form>
`;
