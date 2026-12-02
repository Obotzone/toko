// @ts-nocheck
export const APP_JS = String.raw`
const Cart = {
  KEY: 'etalase-cart',
  get items() { return JSON.parse(localStorage.getItem(this.KEY) || '[]'); },
  set items(v) { localStorage.setItem(this.KEY, JSON.stringify(v)); this.render(); this.sync(); },
  accountReady: false,
  syncTimer: null,
  async sync() {
    if (!this.accountReady) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(async () => {
      try { await fetch('/api/account/cart', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: this.items }) }); } catch (_) {}
    }, 300);
  },
  add(product, qty = 1) {
    const items = this.items;
    const idx = items.findIndex(i => i.id === product.id);
    if (idx > -1) {
      items[idx].qty = Math.min(items[idx].qty + qty, product.stock || 99);
    } else {
      items.push({ id: product.id, name: product.name, price: product.price, qty, type: product.type, stock: product.stock, imageUrl: product.imageUrl, slug: product.slug });
    }
    this.items = items;
  },
  remove(id) {
    this.items = this.items.filter(i => i.id !== id);
  },
  updateQty(id, qty) {
    const items = this.items;
    const idx = items.findIndex(i => i.id === id);
    if (idx > -1) {
      if (qty < 1) return this.remove(id);
      items[idx].qty = Math.min(qty, items[idx].stock || 99);
    }
    this.items = items;
  },
  clear() { this.items = []; },
  get totalItems() { return this.items.reduce((s, i) => s + i.qty, 0); },
  get totalPrice() { return this.items.reduce((s, i) => s + i.price * i.qty, 0); },
  render() {
    const count = document.getElementById('cart-count');
    if (count) {
      const total = this.totalItems;
      count.textContent = total;
      count.classList.toggle('hidden', total === 0);
    }
    const panel = document.getElementById('cart-items');
    if (!panel) return;
    const items = this.items;
    if (items.length === 0) {
      panel.innerHTML = '<p class="text-center text-zinc-500 py-8">Keranjang kosong</p>';
    } else {
      panel.innerHTML = items.map(i => '<div class="flex items-center gap-3 p-3 border border-zinc-200 dark:border-zinc-800 rounded-lg">' +
        '<div class="w-16 h-16 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden shrink-0">' +
          (i.imageUrl ? '<img src="' + (i.imageUrl.startsWith('http') ? i.imageUrl : '/api/images/' + i.imageUrl) + '" class="w-full h-full object-cover">' : '') +
        '</div>' +
        '<div class="flex-1 min-w-0">' +
          '<a href="/products/' + i.slug + '" class="font-medium text-sm hover:text-primary-600 line-clamp-1">' + i.name + '</a>' +
          '<p class="text-sm text-primary-600 font-semibold">Rp ' + i.price.toLocaleString('id-ID') + '</p>' +
          '<div class="flex items-center gap-2 mt-2">' +
            '<button onclick="Cart.updateQty(\'' + i.id + '\', ' + (i.qty - 1) + ')" class="w-8 h-8 rounded border border-zinc-300 flex items-center justify-center text-sm hover:bg-zinc-100">&minus;</button>' +
            '<span class="w-8 text-center text-sm font-medium">' + i.qty + '</span>' +
            '<button onclick="Cart.updateQty(\'' + i.id + '\', ' + (i.qty + 1) + ')" class="w-8 h-8 rounded border border-zinc-300 flex items-center justify-center text-sm hover:bg-zinc-100">+</button>' +
          '</div>' +
        '</div>' +
        '<button onclick="Cart.remove(\'' + i.id + '\')" class="text-zinc-400 hover:text-red-500 p-2" aria-label="Hapus">' +
          '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>' +
        '</button>' +
      '</div>').join('');
    }
    const totalEl = document.getElementById('cart-total');
    if (totalEl) totalEl.textContent = 'Rp ' + this.totalPrice.toLocaleString('id-ID');
    const checkoutBtn = document.getElementById('checkout-btn');
    if (checkoutBtn) {
      checkoutBtn.setAttribute('aria-disabled', items.length === 0 ? 'true' : 'false');
      checkoutBtn.classList.toggle('opacity-50', items.length === 0);
      checkoutBtn.classList.toggle('pointer-events-none', items.length === 0);
    }
    const checkoutSubmit = document.getElementById('checkout-submit');
    if (checkoutSubmit) checkoutSubmit.disabled = items.length === 0;
  }
};

let _cartFocusTrap = null;

function openCart() {
  var el = document.getElementById('cart-drawer');
  el.classList.remove('hidden');
  setTimeout(function() { document.getElementById('cart-panel').classList.remove('translate-x-full'); }, 10);
  document.body.style.overflow = 'hidden';
  var panel = document.getElementById('cart-panel');
  var focusable = panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (focusable.length) focusable[0].focus();
  _cartFocusTrap = function(e) {
    if (e.key === 'Tab') {
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (e.key === 'Escape') { closeCart(); }
  };
  panel.addEventListener('keydown', _cartFocusTrap);
}

function closeCart() {
  var panel = document.getElementById('cart-panel');
  panel.classList.add('translate-x-full');
  if (_cartFocusTrap) { panel.removeEventListener('keydown', _cartFocusTrap); _cartFocusTrap = null; }
  setTimeout(function() {
    document.getElementById('cart-drawer').classList.add('hidden');
    document.body.style.overflow = '';
  }, 200);
}

document.addEventListener('click', function(e) {
  var checkoutBtn = e.target.closest('#checkout-btn');
  if (checkoutBtn && !Cart.items.length) { e.preventDefault(); return; }
  var cartBtn = e.target.closest('#cart-btn');
  if (cartBtn) { openCart(); return; }
  var closeBtn = e.target.closest('#cart-close');
  if (closeBtn) { closeCart(); return; }
  if (e.target.closest('#cart-overlay')) { closeCart(); return; }
  if (e.target.closest('#dark-toggle')) {
    var dark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('dark', dark);
    return;
  }
  if (e.target.closest('#admin-sidebar-toggle')) {
    var sb = document.getElementById('admin-sidebar-mobile');
    if (sb) sb.classList.remove('hidden');
    return;
  }
  if (e.target.closest('#admin-sidebar-close')) {
    var sb2 = document.getElementById('admin-sidebar-mobile');
    if (sb2) sb2.classList.add('hidden');
    return;
  }
});

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') closeCart();
});

document.addEventListener('click', function(e) {
  var btn = e.target.closest('#add-to-cart');
  if (!btn) return;
  var product = JSON.parse(btn.dataset.product);
  var qty = parseInt(document.getElementById('qty-input') ? document.getElementById('qty-input').value : '1');
  Cart.add(product, qty);
  openCart();
});

document.addEventListener('click', function(e) {
  var dec = e.target.closest('#qty-dec');
  var inc = e.target.closest('#qty-inc');
  if (!dec && !inc) return;
  var input = document.getElementById('qty-input');
  if (!input) return;
  var val = parseInt(input.value) || 1;
  var max = parseInt(input.max) || 99;
  if (dec) val = Math.max(1, val - 1);
  if (inc) val = Math.min(max, val + 1);
  input.value = val;
});

document.addEventListener('submit', async function(e) {
  var form = e.target.closest('#checkout-form');
  if (!form) return;
  e.preventDefault();
  populateCheckoutInputs();
  var btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.dataset.busy = '1';
  btn.textContent = 'Memproses...';
  try {
    var data = Object.fromEntries(new FormData(form));
    var items;
    try { items = JSON.parse(data.items); } catch(ex) { items = []; }
    if (!items.length) { alert('Keranjang kosong'); btn.disabled = false; delete btn.dataset.busy; recalcTotals(); return; }
    data.items = items;
    var cartTotal = items.reduce(function(sum, item) { return sum + Number(item.price || 0) * Number(item.qty || 0); }, 0);
    var isFreeCart = cartTotal === 0;
    if (isFreeCart) data.paymentMethod = 'free';
    if (data.paymentMethod === 'mayar' && !isFreeCart) {
      var phoneDigits = String(data.customer_phone || '').replace(/\D/g, '');
      if (phoneDigits.length < 9) {
        var phoneInput = document.getElementById('customer_phone');
        var hint = phoneInput && phoneInput.parentElement.querySelector('p');
        if (hint) { hint.textContent = 'Nomor HP wajib diisi (minimal 9 digit) untuk pembayaran otomatis.'; hint.className = 'mt-1 text-xs font-medium text-red-700'; }
        if (phoneInput) { phoneInput.focus(); phoneInput.setAttribute('aria-invalid', 'true'); phoneInput.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        btn.disabled = false; delete btn.dataset.busy; recalcTotals();
        return;
      }
    }
    var res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      var err = await res.json();
      alert(err.error || 'Gagal membuat pesanan');
      btn.disabled = false;
      delete btn.dataset.busy;
      recalcTotals();
      return;
    }
    var result = await res.json();
    var orderId = result.orderId;
    var pm = data.paymentMethod;
    if (pm === 'mayar') {
      var mayarRes = await fetch('/api/checkout/mayar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: orderId })
      });
      if (mayarRes.ok) {
        var link = (await mayarRes.json()).link;
        if (!link) throw new Error('Tautan pembayaran Mayar tidak tersedia');
        localStorage.removeItem(Cart.KEY);
        window.location.href = link;
      } else {
        var mayarErr = await mayarRes.json().catch(function() { return {}; });
        alert(mayarErr.error || 'Gagal membuat pembayaran Mayar');
        btn.disabled = false;
        btn.textContent = 'Bayar Sekarang';
      }
    } else {
      localStorage.removeItem(Cart.KEY);
      window.location.href = '/checkout/success?orderId=' + encodeURIComponent(orderId);
    }
  } catch (err) {
    alert('Terjadi kesalahan: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Bayar Sekarang';
  }
});

async function adminPost(url, data) {
  var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (res.ok) location.reload();
  else { var e = await res.json(); alert(e.error); }
}

async function adminPut(url, data) {
  var res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (res.ok) location.reload();
  else { var e = await res.json(); alert(e.error); }
}

async function adminDelete(url) {
  var res = await fetch(url, { method: 'DELETE' });
  if (res.ok) location.reload();
  else { var e = await res.json(); alert(e.error); }
}

async function adminLogout() {
  await fetch('/api/admin/logout', { method: 'POST' });
  window.location.href = '/admin/login';
}

function recalcTotals() {
  var subtotalEl = document.getElementById('subtotal-amount');
  var shippingEl = document.getElementById('shipping-cost');
  var taxEl = document.getElementById('tax-amount');
  var totalEl = document.getElementById('total-amount');
  if (!shippingEl || !taxEl || !totalEl) return;
  var items = Cart.items;
  var subtotal = items.reduce(function(s, i) { return s + i.price * i.qty; }, 0);
  var hasPhysical = items.some(function(i) { return i.type === 'physical'; });
  var cfg = window.STORE_CONFIG || {};
  var shippingCost = typeof cfg.shipping === 'number' ? cfg.shipping : 15000;
  var taxRate = typeof cfg.taxRate === 'number' ? cfg.taxRate : 0.11;
  var shipping = hasPhysical ? shippingCost : 0;
  var tax = Math.round(subtotal * taxRate);
  var discount = 0;
  var da = document.getElementById('discount-amount');
  var dc = document.getElementById('discount-code');
  if (da && dc && dc.value) {
    var dType = da.dataset.type;
    var dVal = parseInt(da.dataset.val || '0');
    if (dType === 'percent') discount = Math.round(subtotal * dVal / 100);
    else if (dType === 'fixed') discount = Math.min(dVal, subtotal);
    da.textContent = '-Rp ' + discount.toLocaleString('id-ID');
  }
  var total = Math.max(0, subtotal + shipping + tax - discount);
  if (subtotalEl) subtotalEl.textContent = 'Rp ' + subtotal.toLocaleString('id-ID');
  shippingEl.textContent = 'Rp ' + shipping.toLocaleString('id-ID');
  taxEl.textContent = 'Rp ' + tax.toLocaleString('id-ID');
  totalEl.textContent = 'Rp ' + total.toLocaleString('id-ID');
  var paymentOptions = document.getElementById('payment-options');
  var freeNotice = document.getElementById('free-payment-notice');
  if (paymentOptions && freeNotice) {
    var paymentRadios = paymentOptions.querySelectorAll('input[name="paymentMethod"]');
    paymentRadios.forEach(function(radio) { var card = radio.closest('label'); if (card) card.style.display = total === 0 ? 'none' : ''; radio.disabled = total === 0; });
    freeNotice.classList.toggle('hidden', total !== 0);
  }
  var payBtn = document.getElementById('checkout-submit');
  if (payBtn && !payBtn.dataset.busy) payBtn.textContent = total === 0 ? 'Ambil Gratis' : 'Bayar Rp ' + total.toLocaleString('id-ID');
}

function renderCheckoutCart() {
  var container = document.getElementById('checkout-cart-items');
  if (!container) return;
  var items = Cart.items;
  var submit = document.getElementById('checkout-submit');
  if (!items.length) { container.innerHTML = '<p class="text-sm text-zinc-500">Keranjang kosong. <a href="/categories" class="text-primary-600 hover:underline">Lihat produk</a></p>'; if (submit) submit.disabled = true; return; }
  if (submit) submit.disabled = false;
  container.innerHTML = items.map(function(i) {
    return '<div class="flex items-center gap-3 text-sm">' +
      '<div class="w-12 h-12 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden shrink-0">' +
        (i.imageUrl ? '<img src="' + (i.imageUrl.startsWith('http') ? i.imageUrl : '/api/images/' + i.imageUrl) + '" class="w-full h-full object-cover">' : '') +
      '</div>' +
      '<div class="flex-1 min-w-0">' +
        '<p class="font-medium truncate">' + i.name + '</p>' +
        '<p class="text-zinc-500">' + i.qty + ' × Rp ' + i.price.toLocaleString('id-ID') + '</p>' +
      '</div>' +
      '<p class="font-medium">Rp ' + (i.price * i.qty).toLocaleString('id-ID') + '</p>' +
    '</div>';
  }).join('');
}

function populateCheckoutInputs() {
  var input = document.getElementById('checkout-items-input');
  if (input) input.value = JSON.stringify(Cart.items);
}

document.addEventListener('DOMContentLoaded', async function() {
  try {
    var cartResponse = await fetch('/api/account/cart');
    if (cartResponse.ok) {
      var remoteCart = await cartResponse.json();
      if (Array.isArray(remoteCart.items) && remoteCart.items.length) {
        var localCart = Cart.items;
        var merged = new Map();
        localCart.concat(remoteCart.items).forEach(function(item) {
          if (!item || !item.id || !Number.isFinite(Number(item.price)) || !Number.isFinite(Number(item.qty))) return;
          var existing = merged.get(item.id);
          merged.set(item.id, existing ? Object.assign({}, item, { qty: Math.min(Number(item.stock) || 99, Number(existing.qty) + Number(item.qty)) }) : item);
        });
        localStorage.setItem(Cart.KEY, JSON.stringify(Array.from(merged.values())));
      }
      Cart.accountReady = true;
    }
  } catch (_) {}
  Cart.render();
  recalcTotals();
  renderCheckoutCart();
});

// Discount code handler
if (location.pathname === '/checkout') {
  document.addEventListener('click', function(e) {
    var btn = e.target.closest('#discount-btn');
    if (!btn) return;
    handleDiscountCode();
  });
}

async function handleDiscountCode() {
  var inp = document.getElementById('discount-input');
  var msg = document.getElementById('discount-msg');
  if (!inp || !msg) return;
  var code = inp.value.trim();
  if (!code) { msg.textContent = 'Masukkan kode diskon'; return; }
  msg.textContent = 'Memeriksa...';
  try {
    var r = await fetch('/api/checkout/validate-discount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code })
    });
    var d = await r.json();
    if (d.valid) {
      document.getElementById('discount-code').value = code;
      var da = document.getElementById('discount-amount');
      if (da) { da.dataset.type = d.type; da.dataset.val = d.value; da.dataset.productId = d.productId || ''; }
      document.getElementById('discount-row').style.display = '';
      document.getElementById('discount-applied').style.display = '';
      document.getElementById('discount-input-group').style.display = 'none';
      var ds = document.getElementById('discount-status');
      if (ds) ds.innerHTML = 'Diskon ' + d.label + ' diterapkan!';
      recalcTotals();
    } else {
      document.getElementById('discount-code').value = '';
      msg.innerHTML = '<span class="text-red-600">' + d.error + '</span>';
    }
  } catch(e) {
    msg.textContent = 'Gagal';
  }
}

function removeDiscount() {
  document.getElementById('discount-code').value = '';
  document.getElementById('discount-row').style.display = 'none';
  document.getElementById('discount-applied').style.display = 'none';
  document.getElementById('discount-input-group').style.display = 'flex';
  var msg = document.getElementById('discount-msg');
  if (msg) msg.textContent = '';
  recalcTotals();
}

if (localStorage.getItem('dark') === 'true' || (!localStorage.getItem('dark') && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
  document.documentElement.classList.add('dark');
  localStorage.setItem('dark', 'true');
}

document.addEventListener('input', function(e){ if (e.target && e.target.id === 'customer_phone') e.target.removeAttribute('aria-invalid'); });
`;

