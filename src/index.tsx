import { Hono } from 'hono'
import { getDb } from './db'
import { eq, and, like, or, desc, asc, count, sql, gte } from 'drizzle-orm'
import * as s from './schema'
import { idr, slugify, genId, now, SHIPPING_COST, TAX_RATE, calcShipping, calcTax, getShippingCost, getTaxRate } from './lib/utils'
import { createSessionToken, verifySessionToken, readSessionCookie, ADMIN_COOKIE } from './lib/auth'
import { sendTelegramMessage, escapeHtml } from './lib/telegram'
import { uploadImage, getImage, deleteImage } from './lib/r2'
import { APP_JS } from './client/app-content'
import { Layout } from './components/layout'
import { ProductCard } from './components/product-card'
import { CheckoutForm } from './components/checkout-form'
import { HomePage } from './pages/home'
import { ProductPage } from './pages/product'
import { CategoriesPage } from './pages/categories'
import { CategoryPage } from './pages/category'
import { SearchPage } from './pages/search'
import { CheckoutPage } from './pages/checkout'
import { SuccessPage } from './pages/success'
import { TrackPage } from './pages/track'
import { DashboardPage } from './pages/admin/dashboard'
import { AdminProductsPage } from './pages/admin/products'
import { AdminOrdersPage } from './pages/admin/orders'
import { AdminCategoriesPage } from './pages/admin/categories'
import { AdminSettingsPage } from './pages/admin/settings'
import { AboutPage } from './pages/static/about'
import { ContactPage } from './pages/static/contact'
import { PrivacyPage } from './pages/static/privacy'
import { ShippingPage } from './pages/static/shipping'
import { createCustomerSession, readCustomerSession, randomToken, readCookie, CUSTOMER_COOKIE, OAUTH_STATE_COOKIE, GOOGLE_STATE_MAX_AGE } from './lib/customer-auth'
import { createMayarInvoice } from './lib/mayar'

const app = new Hono<{ Bindings: { DB: D1Database; BUCKET: R2Bucket; QBIZ_API_URL?: string; QBIZ_API_KEY?: string; QBIZ_WEBHOOK_SECRET?: string; QBIZ_MERCHANT_ID?: string; MAYAR_API_KEY?: string; ADMIN_SECRET?: string; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; CUSTOMER_SESSION_SECRET?: string; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string } }>()
const PER_PAGE = 20
const RATE_WINDOW_MS = 60_000
const rateBuckets = new Map<string, { count: number; resetAt: number }>()

function rateLimit(c: any, key: string, limit: number): Response | null {
  const nowMs = Date.now()
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown'
  const bucketKey = `${key}:${ip}`
  const current = rateBuckets.get(bucketKey)
  if (!current || current.resetAt <= nowMs) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: nowMs + RATE_WINDOW_MS })
    return null
  }
  if (current.count >= limit) {
    return c.json({ error: 'Terlalu banyak permintaan. Coba lagi nanti.' }, 429, { 'Retry-After': String(Math.ceil((current.resetAt - nowMs) / 1000)) })
  }
  current.count++
  return null
}

async function checkAdmin(c: any): Promise<boolean> {
  return verifySessionToken(readSessionCookie(c.req.header('Cookie')), c.env.ADMIN_SECRET)
}

async function customerSession(c: any) {
  return readCustomerSession(c.req.header('Cookie'), c.env.CUSTOMER_SESSION_SECRET)
}

function customerCookie(value: string, maxAge: number) {
  return `${CUSTOMER_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}

async function loadSettings(c: any): Promise<Record<string, string>> {
  const db = getDb(c.env)
  const rows = await db.select().from(s.storeSettings)
  const settings: Record<string, string> = {}
  for (const r of rows) settings[r.key] = r.value || ''
  return settings
}

// --- Admin Middleware ---
async function adminGuard(c: any) {
  if (!(await checkAdmin(c))) {
    const headers = new Headers()
    headers.set('Location', '/admin/login')
    return new Response(null, { status: 302, headers })
  }
}

const adminRoute = (handler: (c: any) => any) => async (c: any) => {
  const guard = await adminGuard(c)
  if (guard) return guard
  return handler(c)
}

// --- Customer Google account ---
app.get('/login', async (c) => {
  const customer = await customerSession(c)
  if (customer) return c.redirect('/account')
  const settings = await loadSettings(c)
  const configured = !!(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET && c.env.CUSTOMER_SESSION_SECRET)
  return c.html(<Layout title="Masuk" settings={settings}><main class="max-w-md mx-auto py-8"><section class="p-6 sm:p-8 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800"><h1 class="text-2xl font-bold">Masuk ke akun</h1><p class="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Simpan keranjang dan lihat riwayat pesanan Anda.</p>{configured ? <a href="/auth/google" class="mt-6 flex min-h-12 items-center justify-center gap-3 rounded-md border border-zinc-300 dark:border-zinc-700 px-4 py-3 font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"><span aria-hidden="true">G</span> Lanjutkan dengan Google</a> : <p class="mt-6 rounded-md bg-amber-50 p-3 text-sm text-amber-900">Login Google sedang disiapkan.</p>}</section></main></Layout>)
})

app.get('/auth/google', async (c) => {
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET || !c.env.CUSTOMER_SESSION_SECRET) return c.text('Google login belum dikonfigurasi', 503)
  const state = randomToken()
  const redirectUri = new URL('/auth/google/callback', c.req.url).toString()
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', c.env.GOOGLE_CLIENT_ID)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('state', state)
  url.searchParams.set('prompt', 'select_account')
  const headers = new Headers({ Location: url.toString() })
  headers.append('Set-Cookie', `${OAUTH_STATE_COOKIE}=${state}; Path=/auth/google/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=${GOOGLE_STATE_MAX_AGE}`)
  return new Response(null, { status: 302, headers })
})

app.get('/auth/google/callback', async (c) => {
  const state = c.req.query('state') || ''
  const expected = readCookie(c.req.header('Cookie'), OAUTH_STATE_COOKIE)
  const clearState = `${OAUTH_STATE_COOKIE}=; Path=/auth/google/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  if (!state || !expected || state !== expected || !c.req.query('code')) return c.text('Login Google tidak valid. Coba lagi.', 400, { 'Set-Cookie': clearState })
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET || !c.env.CUSTOMER_SESSION_SECRET) return c.text('Google login belum dikonfigurasi', 503)
  const redirectUri = new URL('/auth/google/callback', c.req.url).toString()
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: c.req.query('code')!, client_id: c.env.GOOGLE_CLIENT_ID, client_secret: c.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: 'authorization_code' }) })
  if (!tokenResponse.ok) return c.text('Tidak dapat memverifikasi login Google.', 401, { 'Set-Cookie': clearState })
  const tokenData = await tokenResponse.json() as { id_token?: string }
  if (!tokenData.id_token) return c.text('Token Google tidak tersedia.', 401, { 'Set-Cookie': clearState })
  const infoResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`)
  if (!infoResponse.ok) return c.text('Identitas Google tidak valid.', 401, { 'Set-Cookie': clearState })
  const info = await infoResponse.json() as { aud?: string; iss?: string; sub?: string; email?: string; email_verified?: boolean | string; name?: string; picture?: string }
  if (info.aud !== c.env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(info.iss || '') || (info.email_verified !== true && info.email_verified !== 'true') || !info.sub || !info.email) return c.text('Akun Google belum terverifikasi.', 401, { 'Set-Cookie': clearState })
  await c.env.DB.prepare('INSERT INTO customer_accounts (google_sub, email, display_name, picture_url, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email, display_name=excluded.display_name, picture_url=excluded.picture_url, updated_at=CURRENT_TIMESTAMP').bind(info.sub, info.email.toLowerCase(), info.name || '', info.picture || null).run()
  const session = await createCustomerSession({ sub: info.sub, email: info.email.toLowerCase(), name: info.name || '', picture: info.picture }, c.env.CUSTOMER_SESSION_SECRET)
  const headers = new Headers({ Location: '/account' })
  headers.append('Set-Cookie', customerCookie(session.value, session.maxAge))
  headers.append('Set-Cookie', clearState)
  return new Response(null, { status: 302, headers })
})

app.post('/auth/logout', async (c) => new Response(null, { status: 302, headers: { Location: '/', 'Set-Cookie': customerCookie('', 0) } }))

app.get('/account', async (c) => {
  const customer = await customerSession(c)
  if (!customer) return c.redirect('/login')
  const db = getDb(c.env)
  const orders = await db.select().from(s.orders).where(sql`lower(${s.orders.customerEmail}) = ${customer.email.toLowerCase()}`).orderBy(desc(s.orders.createdAt)).limit(50)
  const settings = await loadSettings(c)
  return c.html(<Layout title="Akun Saya" settings={settings} customer={customer}><div class="max-w-3xl mx-auto space-y-6"><section class="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6"><h1 class="text-2xl font-bold">Akun Saya</h1><p class="mt-2 text-zinc-600 dark:text-zinc-400">{customer.name} · {customer.email}</p><form method="post" action="/auth/logout" class="mt-4"><button class="rounded-md border px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800">Keluar</button></form></section><section class="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6"><h2 class="text-xl font-semibold">Riwayat Pesanan</h2>{orders.length ? <div class="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">{orders.map(order => <a href={`/track?orderId=${encodeURIComponent(order.id)}&email=${encodeURIComponent(customer.email)}`} class="flex flex-wrap items-center justify-between gap-3 py-4 hover:text-primary-600"><span><strong>Pesanan #{order.id}</strong><span class="block text-sm text-zinc-500">{order.createdAt || ''}</span></span><span class="text-right"><strong>{idr(order.totalAmount)}</strong><span class="block text-sm">{order.status}</span></span></a>)}</div> : <p class="mt-4 text-sm text-zinc-500">Belum ada pesanan. <a href="/categories" class="text-primary-600 hover:underline">Lihat produk</a></p>}</section></div></Layout>)
})

app.get('/api/account/cart', async (c) => {
  const customer = await customerSession(c)
  if (!customer) return c.json({ error: 'Silakan masuk' }, 401)
  const result = await c.env.DB.prepare('SELECT cart_json FROM customer_accounts WHERE google_sub = ?').bind(customer.sub).first<{ cart_json: string }>()
  let items: unknown[] = []
  try { items = JSON.parse(result?.cart_json || '[]') } catch {}
  return c.json({ items })
})

app.put('/api/account/cart', async (c) => {
  const customer = await customerSession(c)
  if (!customer) return c.json({ error: 'Silakan masuk' }, 401)
  const body = await c.req.json() as { items?: unknown[] }
  if (!Array.isArray(body.items) || body.items.length > 100) return c.json({ error: 'Data keranjang tidak valid' }, 400)
  const cart = JSON.stringify(body.items)
  if (cart.length > 50000) return c.json({ error: 'Keranjang terlalu besar' }, 413)
  await c.env.DB.prepare('UPDATE customer_accounts SET cart_json = ?, updated_at = CURRENT_TIMESTAMP WHERE google_sub = ?').bind(cart, customer.sub).run()
  return c.json({ ok: true })
})

// --- Static Pages ---
const staticPage = (title: string, render: (settings: Record<string, string>) => any) => async (c: any) => {
  const settings = await loadSettings(c)
  const canonical = new URL(c.req.url).toString().split('?')[0]
  return c.html(<Layout title={title} canonical={canonical} settings={settings}>{render(settings)}</Layout>)
}

app.get('/about', staticPage('Tentang', (st) => <AboutPage storeName={st['store_name'] || 'Toko Obotzone'} />))
app.get('/contact', staticPage('Kontak', (st) => <ContactPage whatsapp={st['whatsapp_number'] || ''} email={st['support_email'] || ''} />))
app.get('/privacy', staticPage('Privasi', () => <PrivacyPage />))
app.get('/shipping', staticPage('Pengiriman', (st) => <ShippingPage storeName={st['store_name'] || 'Toko Obotzone'} />))

app.get('/robots.txt', (c) => c.text(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /checkout\nDisallow: /auth/\nDisallow: /account\nDisallow: /success\nSitemap: ${new URL('/sitemap.xml', c.req.url).href}\n`))

app.get('/sitemap.xml', async (c) => {
  const origin = new URL(c.req.url).origin
  const db = getDb(c.env)
  const products = await db.select({ slug: s.products.slug, updatedAt: s.products.updatedAt, createdAt: s.products.createdAt }).from(s.products).where(eq(s.products.isActive, 1))
  const cats = await db.select({ slug: s.categories.slug }).from(s.categories)
  const iso = (v: any) => { if (!v) return ''; const d = new Date(String(v).replace(' ', 'T') + (String(v).includes('T') || String(v).includes(':') ? '' : 'Z')); return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10) }
  const entries: { loc: string; lastmod?: string; freq: string }[] = [
    { loc: '/', freq: 'weekly' },
    { loc: '/categories', freq: 'weekly' },
    { loc: '/about', freq: 'monthly' },
    { loc: '/contact', freq: 'monthly' },
    { loc: '/privacy', freq: 'monthly' },
    { loc: '/shipping', freq: 'monthly' },
    ...cats.map((x: any) => ({ loc: '/categories/' + x.slug, freq: 'weekly' })),
    ...products.map((p: any) => ({ loc: '/products/' + p.slug, lastmod: iso(p.updatedAt || p.createdAt), freq: 'weekly' }))
  ]
  const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries.map((e) => '<url><loc>' + origin + e.loc + '</loc>' + (e.lastmod ? '<lastmod>' + e.lastmod + '</lastmod>' : '') + '<changefreq>' + e.freq + '</changefreq></url>').join('') + '</urlset>'
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } })
})

// --- Homepage ---
app.get('/', async (c) => {
  const db = getDb(c.env)
  const featured = await db.select().from(s.products).where(and(eq(s.products.isActive, 1), eq(s.products.isFeatured, 1))).limit(8)
  const cats = await db.select().from(s.categories).orderBy(s.categories.sortOrder)
  const settings = await loadSettings(c)
  return c.html(<Layout title="Produk Digital dan Layanan Online" settings={settings} customer={await customerSession(c)} canonical="https://toko.obotzone.com/"><HomePage products={featured} categories={cats} settings={settings} /></Layout>)
})

// --- Product Detail ---
app.get('/products/:slug', async (c) => {
  const db = getDb(c.env)
  const slug = c.req.param('slug')
  const [product] = await db.select().from(s.products).where(and(eq(s.products.slug, slug), eq(s.products.isActive, 1))).limit(1)
  if (!product) return c.notFound()
  let related: typeof product[] = []
  if (product.categoryId) {
    related = await db.select().from(s.products).where(and(eq(s.products.categoryId, product.categoryId), eq(s.products.isActive, 1), sql`${s.products.id} != ${product.id}`)).limit(4)
  }
  const settings = await loadSettings(c)
  const productDescription = product.description ? product.description.slice(0, 155) : `Beli ${product.name} di Toko Obotzone. Lihat harga, detail produk, dan cara pemesanan.`
  return c.html(<Layout title={product.name} description={productDescription} canonical={`https://toko.obotzone.com/products/${product.slug}`} settings={settings} customer={await customerSession(c)}><ProductPage product={product} related={related} /></Layout>)
})

// --- Categories ---
app.get('/categories', async (c) => {
  const db = getDb(c.env)
  const cats = await db.select({
    id: s.categories.id,
    name: s.categories.name,
    slug: s.categories.slug,
    description: s.categories.description,
    imageUrl: s.categories.imageUrl,
    productCount: count()
  }).from(s.categories).leftJoin(s.products, and(eq(s.categories.id, s.products.categoryId), eq(s.products.isActive, 1))).groupBy(s.categories.id).orderBy(s.categories.sortOrder)
  const settings = await loadSettings(c)
  return c.html(<Layout title="Kategori Produk" settings={settings} customer={await customerSession(c)} canonical="https://toko.obotzone.com/categories"><CategoriesPage categories={cats} /></Layout>)
})

// --- Category Page ---
app.get('/categories/:slug', async (c) => {
  const db = getDb(c.env)
  const slug = c.req.param('slug')
  const sort = c.req.query('sort') || 'newest'
  const page = parseInt(c.req.query('page') || '1')
  const [cat] = await db.select().from(s.categories).where(eq(s.categories.slug, slug)).limit(1)
  if (!cat) return c.notFound()

  const baseQuery = db.select().from(s.products).where(and(eq(s.products.categoryId, cat.id), eq(s.products.isActive, 1)))
  let orderBy: any
  switch (sort) {
    case 'price_asc': orderBy = asc(s.products.price); break
    case 'price_desc': orderBy = desc(s.products.price); break
    case 'name': orderBy = asc(s.products.name); break
    default: orderBy = desc(s.products.createdAt)
  }
  const total = (await db.select({ count: count() }).from(s.products).where(and(eq(s.products.categoryId, cat.id), eq(s.products.isActive, 1))))[0].count
  const products = await baseQuery.orderBy(orderBy).limit(PER_PAGE).offset((page - 1) * PER_PAGE)
  const totalPages = Math.ceil(total / PER_PAGE)
  const settings = await loadSettings(c)

  return c.html(<Layout title={cat.name} description={cat.description || `Temukan ${cat.name} di Toko Obotzone.`} canonical={`https://toko.obotzone.com/categories/${cat.slug}`} settings={settings} customer={await customerSession(c)}><CategoryPage products={products} categoryName={cat.name} categorySlug={cat.slug} sort={sort} page={page} totalPages={totalPages} /></Layout>)
})

// --- Search ---
app.get('/search', async (c) => {
  const db = getDb(c.env)
  const q = c.req.query('q') || ''
  const catId = c.req.query('category') || ''
  const min = c.req.query('min') || ''
  const max = c.req.query('max') || ''
  const page = parseInt(c.req.query('page') || '1')

  const cats = await db.select().from(s.categories)
  const conditions = [eq(s.products.isActive, 1)]
  if (q) conditions.push(or(like(s.products.name, `%${q}%`), like(s.products.description, `%${q}%`)) as any)
  if (catId) conditions.push(eq(s.products.categoryId, catId))
  if (min) conditions.push(sql`${s.products.price} >= ${parseInt(min)}`)
  if (max) conditions.push(sql`${s.products.price} <= ${parseInt(max)}`)

  const total = (await db.select({ count: count() }).from(s.products).where(and(...conditions)))[0].count
  const products = await db.select().from(s.products).where(and(...conditions)).orderBy(desc(s.products.createdAt)).limit(PER_PAGE).offset((page - 1) * PER_PAGE)
  const totalPages = Math.ceil(total / PER_PAGE)
  const settings = await loadSettings(c)

  return c.html(<Layout title={q ? `Hasil pencarian: ${q}` : 'Cari Produk'} settings={settings} noindex={!!(q || catId || min || max || page > 1)} customer={await customerSession(c)}><SearchPage products={products} categories={cats} q={q} category={catId} min={min} max={max} page={page} totalPages={totalPages} /></Layout>)
})

// --- Checkout ---
app.get('/checkout', async (c) => {
  const settings = await loadSettings(c)
  const storeConfig = { shipping: getShippingCost(settings), taxRate: getTaxRate(settings) }
  const mayarEnabled = !!c.env.MAYAR_API_KEY && settings['mayar_enabled'] !== '0'
  return c.html(<Layout title="Checkout" settings={settings} noindex customer={await customerSession(c)}><CheckoutPage mayarEnabled={mayarEnabled} settings={settings} storeConfig={storeConfig} /></Layout>)
})

// --- Success ---
app.get('/checkout/success', async (c) => {
  const db = getDb(c.env)
  const orderId = c.req.query('orderId')
  if (!orderId) return c.redirect('/')
  const [order] = await db.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1)
  if (!order) return c.redirect('/')
  const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, orderId))
  const settings = await loadSettings(c)
  return c.html(<Layout title="Pesanan Berhasil" settings={settings}><SuccessPage order={order} items={items} settings={settings} /></Layout>)
})

// --- Track ---
app.get('/track', async (c) => {
  const db = getDb(c.env)
  const orderId = c.req.query('orderId')
  const email = c.req.query('email')
  if (orderId && email) {
    const [order] = await db.select().from(s.orders).where(and(eq(s.orders.id, orderId), eq(s.orders.customerEmail, email))).limit(1)
    if (order) {
      const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, order.id))
      const settings = await loadSettings(c)
      return c.html(<Layout title="Lacak Pesanan" settings={settings} customer={await customerSession(c)}><TrackPage order={{ ...order, items }} /></Layout>)
    }
  }
  const settings = await loadSettings(c)
  return c.html(<Layout title="Lacak Pesanan" settings={settings} customer={await customerSession(c)}><TrackPage /></Layout>)
})

// --- API: Products JSON ---
app.get('/api/products', async (c) => {
  const db = getDb(c.env)
  const products = await db.select().from(s.products).where(eq(s.products.isActive, 1)).orderBy(desc(s.products.createdAt))
  return c.json(products)
})

// --- API: Checkout ---
app.post('/api/checkout', async (c) => {
  const limited = rateLimit(c, 'checkout', 10)
  if (limited) return limited
  const db = getDb(c.env)
  const body = await c.req.json()
  const settings = await loadSettings(c)
  const { customer_name, customer_email, customer_phone, shipping_address, paymentMethod, items } = body

  if (!customer_name || !customer_email || !items?.length) {
    return c.json({ error: 'Data tidak lengkap' }, 400)
  }
  const dbItems = []
  const reservedStock: Array<{ id: string; qty: number }> = []
  let subtotal = 0
  let hasPhysical = false

  for (const item of items) {
    const qty = Math.floor(Number(item.qty))
    if (!Number.isFinite(qty) || qty < 1) return c.json({ error: `Jumlah item ${item.name || item.id} tidak valid` }, 400)
    const [product] = await db.select().from(s.products).where(and(eq(s.products.id, item.id), eq(s.products.isActive, 1))).limit(1)
    if (!product) return c.json({ error: `Produk ${item.name} tidak ditemukan` }, 400)
    if (product.type === 'physical') {
      const reserved = await db.update(s.products)
        .set({ stock: sql`${s.products.stock} - ${qty}` })
        .where(and(eq(s.products.id, product.id), gte(s.products.stock, qty)))
      if (!reserved.meta?.changes) {
        for (const held of reservedStock) {
          await db.update(s.products).set({ stock: sql`${s.products.stock} + ${held.qty}` }).where(eq(s.products.id, held.id))
        }
        return c.json({ error: `Stok ${product.name} tidak mencukupi` }, 409)
      }
      reservedStock.push({ id: product.id, qty })
    }

    dbItems.push({
      id: genId(),
      orderId: '',
      productId: product.id,
      productName: product.name,
      productPrice: product.price,
      quantity: qty,
      type: product.type
    })
    subtotal += product.price * qty
    if (product.type === 'physical') hasPhysical = true
  }

  const shipping = hasPhysical ? getShippingCost(settings) : 0
  const tax = calcTax(subtotal, settings)
  let discountAmount = 0
  let discountLabel = ''
  const discountCode = body.discountCode || ''
  if (discountCode) {
    const dcKey = `discount_${discountCode.toUpperCase()}`
    const [discSetting] = await db.select().from(s.storeSettings).where(eq(s.storeSettings.key, dcKey)).limit(1)
    if (discSetting && discSetting.value) {
      const parts = discSetting.value.split(':')
      const dType = (parts[0] || '').toLowerCase()
      const dVal = parseInt(parts[1])
      const dProd = parts[2] || ''
      let discBase = subtotal
      if (dProd) {
        discBase = 0
        for (const dbItem of dbItems) {
          if (dbItem.productId === dProd) discBase += dbItem.productPrice * dbItem.quantity
        }
      }
      if (dType === 'percent' && dVal > 0 && dVal <= 100) { discountAmount = Math.round(discBase * dVal / 100); discountLabel = dVal + '%' }
      if (dType === 'fixed' && dVal > 0) { discountAmount = Math.min(dVal, discBase); discountLabel = 'Rp ' + dVal.toLocaleString('id-ID') }
    }
  }
  const total = Math.max(0, subtotal + shipping + tax - discountAmount)
  const isFreeOrder = total === 0
  const effectivePaymentMethod = isFreeOrder ? 'free' : (paymentMethod || 'manual')
  if (!isFreeOrder && paymentMethod === 'mayar' && String(customer_phone || '').replace(/\D/g, '').length < 9) {
    return c.json({ error: 'Nomor telepon wajib diisi untuk pembayaran otomatis (Mayar).' }, 400)
  }

  const orderId = genId()

  // Find or create customer
  let [customer] = await db.select().from(s.customers).where(eq(s.customers.email, customer_email)).limit(1)
  if (!customer) {
    const cid = genId()
    await db.insert(s.customers).values({ id: cid, name: customer_name, email: customer_email, phone: customer_phone || '' })
    customer = { id: cid, name: customer_name, email: customer_email, phone: customer_phone || '', createdAt: '' }
  }

  const signedInCustomer = await customerSession(c)
  if (signedInCustomer && signedInCustomer.email.toLowerCase() === String(customer_email).toLowerCase()) {
    await c.env.DB.prepare('UPDATE customer_accounts SET email = ?, display_name = ?, updated_at = CURRENT_TIMESTAMP WHERE google_sub = ?').bind(signedInCustomer.email, signedInCustomer.name || customer_name, signedInCustomer.sub).run()
  }

  await db.insert(s.orders).values({
    id: orderId,
    customerId: customer.id,
    customerName: customer_name,
    customerEmail: customer_email,
    customerPhone: customer_phone || '',
    shippingAddress: shipping_address || '',
    subtotal,
    shippingCost: shipping,
    taxAmount: tax,
    totalAmount: total,
    status: isFreeOrder ? 'paid' : 'pending',
    paymentMethod: effectivePaymentMethod,
    createdAt: now()
  })

  for (const di of dbItems) {
    di.orderId = orderId
    const { type, ...orderItem } = di
    await db.insert(s.orderItems).values(orderItem)
  }

  // Notifikasi Telegram: pesanan baru
  const lines = [
    `🛒 <b>Pesanan Baru</b> <code>${escapeHtml(orderId)}</code>`,
    ``,
    `👤 ${escapeHtml(customer_name)}`,
    `✉️ ${escapeHtml(customer_email)}`
  ]
  if (customer_phone) lines.push(`📱 ${escapeHtml(customer_phone)}`)
  if (shipping_address) lines.push(`📍 ${escapeHtml(shipping_address)}`)
  lines.push(``)
  for (const di of dbItems) lines.push(`• ${escapeHtml(di.productName)} × ${di.quantity} — ${idr(di.productPrice * di.quantity)}`)
  lines.push(``)
  lines.push(`Subtotal: ${idr(subtotal)}`)
  if (shipping) lines.push(`Ongkir: ${idr(shipping)}`)
  if (tax) lines.push(`Pajak: ${idr(tax)}`)
  if (discountAmount) lines.push(`Diskon ${escapeHtml(discountCode.toUpperCase())}: −${idr(discountAmount)}`)
  lines.push(`💰 <b>Total: ${idr(total)}</b>`)
  lines.push(`💳 Metode: ${isFreeOrder ? 'Gratis' : effectivePaymentMethod === 'mayar' ? 'Mayar' : 'Manual'}`)
  sendTelegramMessage(c.env, lines.join('\n'), { waitUntil: (p) => c.executionCtx.waitUntil(p) })

  if (isFreeOrder) {
    return c.json({ orderId, free: true, paymentUrl: `/checkout/success?orderId=${encodeURIComponent(orderId)}` })
  }

  if (effectivePaymentMethod === 'qris' || effectivePaymentMethod === 'qbiz') {
    if (!c.env.QBIZ_API_URL || !c.env.QBIZ_API_KEY || !c.env.QBIZ_MERCHANT_ID) {
      return c.json({ error: 'Pembayaran QRIS belum dikonfigurasi' }, 503)
    }
    const baseUrl = c.env.QBIZ_API_URL.replace(/\/$/, '')
    const webhookUrl = new URL('/api/webhooks/qbiz', c.req.url).toString()
    const invoiceRes = await fetch(`${baseUrl}/api/v1/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.env.QBIZ_API_KEY}` },
      body: JSON.stringify({
        merchant_id: c.env.QBIZ_MERCHANT_ID,
        order_id: orderId,
        amount: total,
        customer_name,
        customer_email,
        customer_phone,
        callback_url: webhookUrl,
        redirect_url: new URL(`/checkout/success?orderId=${encodeURIComponent(orderId)}`, c.req.url).toString(),
        items: dbItems.map(i => ({ name: i.productName, quantity: i.quantity, price: i.productPrice }))
      })
    })
    if (!invoiceRes.ok) return c.json({ error: 'Gagal membuat invoice QRIS' }, 502)
    const invoice = await invoiceRes.json() as any
    return c.json({ orderId, paymentUrl: invoice.invoice?.checkout_url || invoice.checkout_url, invoiceId: invoice.invoice?.id || invoice.id })
  }

  return c.json({ orderId })
})

// --- API: QBiz Webhook ---
app.post('/api/webhooks/qbiz', async (c) => {
  if (!c.env.QBIZ_WEBHOOK_SECRET) return c.json({ ok: false, error: 'Webhook belum dikonfigurasi' }, 503)
  const raw = await c.req.text()
  const signature = c.req.header('X-QBiz-Signature') || ''
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(c.env.QBIZ_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const signatureBytes = new Uint8Array(signature.match(/.{1,2}/g)?.map(x => parseInt(x, 16)) || [])
  const valid = signatureBytes.length === 32 && await crypto.subtle.verify('HMAC', key, signatureBytes, new TextEncoder().encode(raw))
  if (!valid) return c.json({ ok: false, error: 'signature tidak valid' }, 401)
  let body: any
  try { body = JSON.parse(raw) } catch { return c.json({ ok: false, error: 'invalid json' }, 400) }
  const orderId = body.data?.order_id || body.order_id
  const event = body.event || c.req.header('X-QBiz-Event')
  if (!orderId || event !== 'payment.success') return c.json({ ok: true })
  const db = getDb(c.env)
  const [order] = await db.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1)
  if (order && order.status !== 'paid') {
    await db.update(s.orders).set({ status: 'paid', paymentId: body.data?.invoice_id || order.paymentId, updatedAt: now() }).where(eq(s.orders.id, orderId))
  }
  return c.json({ ok: true })
})

// --- API: Mayar Checkout ---
app.post('/api/checkout/mayar', async (c) => {
  const body = await c.req.json()
  const { orderId } = body
  if (!c.env.MAYAR_API_KEY) return c.json({ error: 'Mayar tidak dikonfigurasi' }, 503)
  const db = getDb(c.env)
  const [order] = await db.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1)
  if (!order) return c.json({ error: 'Pesanan tidak ditemukan' }, 404)
  if (!order.customerPhone) return c.json({ error: 'Nomor telepon wajib diisi untuk pembayaran Mayar' }, 400)
  const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, orderId))

  try {
    const result = await createMayarInvoice(c.env.MAYAR_API_KEY, {
      name: order.customerName,
      email: order.customerEmail,
      mobile: order.customerPhone,
      description: `Pesanan ${orderId.slice(0, 8)}`,
      items: items.map(i => ({ quantity: i.quantity, rate: i.productPrice, description: i.productName })),
      expiredAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      extraData: { orderId }
    })

    await db.update(s.orders).set({ paymentId: result.data.id }).where(eq(s.orders.id, orderId))
    return c.json({ link: result.data.link })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[Mayar] Invoice creation failed:', message)
    // Mayar gagal: jangan biarkan order pending dan stok fisik tertahan.
    await db.update(s.orders).set({ status: 'cancelled', updatedAt: now() }).where(eq(s.orders.id, orderId))
    for (const item of items) {
      if (!item.productId) continue
      const [product] = await db.select().from(s.products).where(eq(s.products.id, item.productId)).limit(1)
      if (product?.type === 'physical') {
        await db.update(s.products).set({ stock: sql`${s.products.stock} + ${item.quantity}` }).where(eq(s.products.id, item.productId))
      }
    }
    const userMessage = message.includes('401') || message.toLowerCase().includes('unauthorized')
      ? 'Pembayaran Mayar sedang tidak tersedia. API key Mayar ditolak atau kedaluwarsa; pilih Transfer Bank Manual atau hubungi admin.'
      : 'Pembayaran Mayar gagal dibuat. Pesanan dibatalkan dan silakan coba lagi.'
    return c.json({ error: userMessage, code: 'MAYAR_INVOICE_FAILED' }, 502)
  }
})

// --- API: Mayar Webhook ---
app.get('/api/webhooks/mayar', async (c) => c.json({ ok: true }))
app.post('/api/webhooks/mayar', async (c) => {
  const raw = await c.req.text()
  let body: any
  try { body = JSON.parse(raw) } catch { return c.json({ ok: false, error: 'invalid json' }, 400) }
  const db = getDb(c.env)
  const isPaid = body.event === 'payment.success' || body.status === 'PAID' || body.status === 'paid'
  const orderId = body.extraData?.orderId || body.data?.invoice?.extraData?.orderId || body.data?.extraData?.orderId || body.invoice?.extraData?.orderId
  if (orderId && isPaid) {
    const [ord] = await db.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1)
    if (ord && ord.status !== 'paid') {
      await db.update(s.orders).set({ status: 'paid', updatedAt: now() }).where(eq(s.orders.id, orderId))
      // Notifikasi Telegram: pembayaran sukses via Mayar
      sendTelegramMessage(c.env,
        `✅ <b>Pembayaran Sukses (Mayar)</b>\nOrder <code>${escapeHtml(orderId)}</code> · ${escapeHtml(ord.customerName)} · <b>${idr(ord.totalAmount)}</b>`,
        { waitUntil: (p) => c.executionCtx.waitUntil(p) })
    }
  }
  return c.json({ ok: true })
})


// --- API: Validate Discount ---
app.post('/api/checkout/validate-discount', async (c) => {
  const limited = rateLimit(c, 'discount', 30)
  if (limited) return limited
  const body = await c.req.json()
  const code = (body.code || '').toUpperCase()
  if (!code) return c.json({ valid: false, error: 'Kode tidak boleh kosong' })
  const db = getDb(c.env)
  const [setting] = await db.select().from(s.storeSettings).where(eq(s.storeSettings.key, `discount_${code}`)).limit(1)
  if (!setting || !setting.value) return c.json({ valid: false, error: 'Kode diskon tidak ditemukan' })
  const parts = setting.value.split(':')
  const type = (parts[0] || '').toLowerCase()
  const value = parseInt(parts[1])
  const productId = parts[2] || ''
  if (type === 'percent' && value > 0 && value <= 100) {
    return c.json({ valid: true, type: 'percent', value: value, label: value + '%', productId: productId })
  }
  if (type === 'fixed' && value > 0) {
    return c.json({ valid: true, type: 'fixed', value: value, label: 'Rp ' + value.toLocaleString('id-ID'), productId: productId })
  }
  return c.json({ valid: false, error: 'Kode diskon tidak valid' })
})

// --- API: Order Status Polling ---
app.get('/api/orders/:id/status', async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const [order] = await db.select({ status: s.orders.status }).from(s.orders).where(eq(s.orders.id, id)).limit(1)
  if (!order) return c.json({ error: 'Not found' }, 404)
  return c.json({ status: order.status })
})

// --- API: Image Upload ---
app.post('/api/upload', adminRoute(async (c) => {
  const fd = await c.req.formData()
  const file = fd.get('file') as File
  if (!file) return c.json({ error: 'File diperlukan' }, 400)
  if (file.size > 50 * 1024 * 1024) return c.json({ error: 'File maksimal 50MB' }, 400)

  const name = `${genId()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`
  const ab = await file.arrayBuffer()
  const key = await uploadImage(c.env.BUCKET, name, file.type, ab)
  return c.json({ key })
}))

// --- API: Serve Image ---
app.get('/api/images/*', async (c) => {
  let key = c.req.path.replace(/^\/api\/images\//, '')
  let obj = await getImage(c.env.BUCKET, key)
  if (!obj) obj = await getImage(c.env.BUCKET, key.replace(/^products\//, ''))
  if (!obj) obj = await getImage(c.env.BUCKET, `products/${key}`)
  if (!obj) return c.notFound()
  const headers = new Headers()
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/jpeg')
  headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  headers.set('ETag', obj.etag)
  return new Response(obj.body, { headers })
})

// --- API: Download Digital Product ---
app.get('/api/download/:orderId/:itemId', async (c) => {
  const db = getDb(c.env)
  const { orderId, itemId } = c.req.param() as any
  const email = c.req.query('email')
  if (!email) return c.text('Email diperlukan', 400)
  const [order] = await db.select().from(s.orders).where(and(eq(s.orders.id, orderId), eq(s.orders.customerEmail, email))).limit(1)
  if (!order) return c.text('Pesanan tidak ditemukan', 404)
  if (order.status !== 'paid') return c.text('Pesanan belum dibayar', 402)
  const [item] = await db.select().from(s.orderItems).where(and(eq(s.orderItems.id, itemId), eq(s.orderItems.orderId, orderId))).limit(1)
  if (!item || !item.productId) return c.text('Item tidak ditemukan', 404)
  const [product] = await db.select().from(s.products).where(eq(s.products.id, item.productId)).limit(1)
  if (!product || !product.fileKey) return c.text('File tidak tersedia', 404)
  const obj = await getImage(c.env.BUCKET, product.fileKey)
  if (!obj) return c.text('File tidak ditemukan', 404)
  const headers = new Headers()
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'application/octet-stream')
  headers.set('Content-Disposition', 'attachment')
  headers.set('Cache-Control', 'no-cache')
  return new Response(obj.body, { headers })
})

// --- API: Track ---
app.get('/api/track', async (c) => {
  const db = getDb(c.env)
  const orderId = c.req.query('orderId')
  const email = c.req.query('email')
  if (!orderId || !email) return c.json({ error: 'orderId dan email diperlukan' }, 400)
  const [order] = await db.select().from(s.orders).where(and(eq(s.orders.id, orderId), eq(s.orders.customerEmail, email))).limit(1)
  if (!order) return c.json({ error: 'Pesanan tidak ditemukan' }, 404)
  const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, order.id))
  return c.json({ ...order, items })
})

// --- Admin: Login ---
app.get('/admin/login', async (c) => {
  const settings = await loadSettings(c)
  return c.html(<Layout title="Admin Login" isAdmin={true} settings={settings}>
    <div class="max-w-md mx-auto mt-20 p-8 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
      <h1 class="text-2xl font-bold mb-6 text-center">Login Admin</h1>
      <form action="/api/admin/login" method="post" class="space-y-4">
        <div>
          <label for="password" class="block text-sm font-medium mb-1">Password</label>
          <input type="password" id="password" name="password" required class="w-full rounded-md border px-3 py-2 text-sm bg-white dark:bg-zinc-800" />
        </div>
        <button type="submit" class="w-full rounded-md bg-primary-600 px-4 py-2 text-white font-medium hover:bg-primary-700">Login</button>
      </form>
    </div>
  </Layout>)
})

app.post('/api/admin/login', async (c) => {
  const limited = rateLimit(c, 'admin-login', 5)
  if (limited) return limited
  const fd = await c.req.formData()
  const password = fd.get('password')?.toString()
  if (c.env.ADMIN_SECRET && password === c.env.ADMIN_SECRET) {
    const session = await createSessionToken(c.env.ADMIN_SECRET)
    const headers = new Headers()
    headers.set('Set-Cookie', `${ADMIN_COOKIE}=${session.token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${session.maxAge}`)
    headers.set('Location', '/admin')
    return new Response(null, { status: 302, headers })
  }
  const headers = new Headers()
  headers.set('Location', '/admin/login?error=1')
  return new Response(null, { status: 302, headers })
})

app.post('/api/admin/logout', async (c) => {
  const headers = new Headers()
  headers.set('Set-Cookie', `${ADMIN_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`)
  headers.set('Location', '/admin/login')
  return new Response(null, { status: 302, headers })
})

// --- Admin: Dashboard ---
app.get('/admin', adminRoute(async (c) => {
  const db = getDb(c.env)
  const [prodCount] = await db.select({ count: count() }).from(s.products)
  const [orderCount] = await db.select({ count: count() }).from(s.orders)
  const [rev] = await db.select({ total: sql<number>`COALESCE(SUM(total_amount), 0)` }).from(s.orders).where(eq(s.orders.status, 'paid'))
  const [pending] = await db.select({ count: count() }).from(s.orders).where(eq(s.orders.status, 'pending'))
  const recent = await db.select().from(s.orders).orderBy(desc(s.orders.createdAt)).limit(5)
  const stats = { totalProducts: prodCount.count, totalOrders: orderCount.count, totalRevenue: rev.total, pendingOrders: pending.count }
  const settings = await loadSettings(c)
  return c.html(<Layout title="Dashboard" isAdmin={true} settings={settings}><DashboardPage stats={stats} recentOrders={recent} /></Layout>)
}))

// --- Admin: Products ---
app.get('/admin/products', adminRoute(async (c) => {
  const db = getDb(c.env)
  const page = parseInt(c.req.query('page') || '1')
  const total = (await db.select({ count: count() }).from(s.products))[0].count
  const products = await db.select().from(s.products).orderBy(desc(s.products.createdAt)).limit(PER_PAGE).offset((page - 1) * PER_PAGE)
  const cats = await db.select().from(s.categories)
  const settings = await loadSettings(c)
  return c.html(<Layout title="Produk" isAdmin={true} settings={settings}><AdminProductsPage products={products} categories={cats} page={page} totalPages={Math.ceil(total / PER_PAGE)} /></Layout>)
}))

app.post('/api/admin/products', adminRoute(async (c) => {
  const db = getDb(c.env)
  const body = await c.req.json()
  await db.insert(s.products).values({
    id: genId(),
    name: body.name,
    slug: slugify(body.name) + '-' + genId().slice(0, 4),
    description: body.description || '',
    price: parseInt(body.price),
    stock: parseInt(body.stock || '0'),
    categoryId: body.categoryId || null,
    type: body.type || 'physical',
    isActive: body.isActive ? 1 : 0,
    isFeatured: body.isFeatured ? 1 : 0,
    imageUrl: body.imageUrl || null,
    createdAt: now()
  })
  return c.json({ ok: true })
}))

app.put('/api/admin/products/:id', adminRoute(async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const body = await c.req.json()
  await db.update(s.products).set({ ...body, updatedAt: now() }).where(eq(s.products.id, id))
  return c.json({ ok: true })
}))

app.delete('/api/admin/products/:id', adminRoute(async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  await db.delete(s.products).where(eq(s.products.id, id))
  return c.json({ ok: true })
}))

// --- Admin: Orders ---
app.get('/admin/orders', adminRoute(async (c) => {
  const db = getDb(c.env)
  const page = parseInt(c.req.query('page') || '1')
  const statusFilter = c.req.query('status') || ''
  const conditions = statusFilter ? [eq(s.orders.status, statusFilter)] : []
  const total = (await db.select({ count: count() }).from(s.orders).where(and(...conditions)))[0].count
  const orders = await db.select().from(s.orders).where(and(...conditions)).orderBy(desc(s.orders.createdAt)).limit(PER_PAGE).offset((page - 1) * PER_PAGE)
  const result = []
  for (const o of orders) {
    const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, o.id))
    result.push({ ...o, items })
  }
  const settings = await loadSettings(c)
  return c.html(<Layout title="Pesanan" isAdmin={true} settings={settings}><AdminOrdersPage orders={result} page={page} totalPages={Math.ceil(total / PER_PAGE)} statusFilter={statusFilter} /></Layout>)
}))

app.get('/admin/orders/:id', adminRoute(async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const [order] = await db.select().from(s.orders).where(eq(s.orders.id, id)).limit(1)
  if (!order) return c.notFound()
  const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, order.id))
  const settings = await loadSettings(c)
  return c.html(<Layout title={`Pesanan ${id.slice(0, 8)}`} isAdmin={true} settings={settings}>
    <div class="space-y-6 max-w-3xl">
      <a href="/admin/orders" class="text-sm text-primary-600 hover:underline">&larr; Kembali</a>
      <h1 class="text-3xl font-bold">Pesanan #{id.slice(0, 8)}</h1>
      <div class="grid grid-cols-2 gap-6">
        <div class="p-6 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
          <h2 class="font-semibold mb-4">Data Pelanggan</h2>
          <p class="text-sm"><strong>Nama:</strong> {order.customerName}</p>
          <p class="text-sm"><strong>Email:</strong> {order.customerEmail}</p>
          <p class="text-sm"><strong>Telepon:</strong> {order.customerPhone || '-'}</p>
          <p class="text-sm"><strong>Alamat:</strong> {order.shippingAddress || '-'}</p>
        </div>
        <div class="p-6 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
          <h2 class="font-semibold mb-4">Pembayaran</h2>
          <p class="text-sm"><strong>Metode:</strong> {order.paymentMethod}</p>
          <p class="text-sm"><strong>Status:</strong> <span class={`px-2 py-0.5 rounded-full text-xs font-semibold ${
            order.status === 'paid' ? 'bg-green-100 text-green-700' : order.status === 'shipped' ? 'bg-blue-100 text-blue-700' : order.status === 'cancelled' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
          }`}>{order.status}</span></p>
          <p class="text-sm"><strong>Payment ID:</strong> {order.paymentId || '-'}</p>
        </div>
      </div>
      <div class="p-6 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
        <h2 class="font-semibold mb-4">Item Pesanan</h2>
        <table class="w-full text-sm">
          <thead><tr class="border-b"><th class="text-left py-2">Produk</th><th class="text-right py-2">Harga</th><th class="text-center py-2">Jumlah</th><th class="text-right py-2">Subtotal</th></tr></thead>
          <tbody>
            {items.map(i => <tr class="border-b">
              <td class="py-2">{i.productName}</td>
              <td class="text-right py-2">{idr(i.productPrice)}</td>
              <td class="text-center py-2">{i.quantity}</td>
              <td class="text-right py-2">{idr(i.productPrice * i.quantity)}</td>
            </tr>)}
          </tbody>
        </table>
        <div class="mt-4 space-y-1 text-sm text-right">
          <p>Subtotal: {idr(order.subtotal)}</p>
          <p>Pengiriman: {idr(order.shippingCost || 0)}</p>
          <p>Pajak: {idr(order.taxAmount || 0)}</p>
          <p class="font-bold text-lg">Total: {idr(order.totalAmount)}</p>
        </div>
      </div>
      <div class="flex gap-2">
        {order.status === 'pending' ? <>
          <button onclick={`adminPut('/api/admin/orders/${order.id}', { status: 'paid' })`} class="rounded-md bg-green-600 px-4 py-2 text-white text-sm font-medium hover:bg-green-700">Tandai Lunas</button>
          <button onclick={`adminPut('/api/admin/orders/${order.id}', { status: 'cancelled' })`} class="rounded-md bg-red-600 px-4 py-2 text-white text-sm font-medium hover:bg-red-700">Batalkan</button>
        </> : ''}
        {order.status === 'paid' ? <button onclick={`adminPut('/api/admin/orders/${order.id}', { status: 'shipped' })`} class="rounded-md bg-blue-600 px-4 py-2 text-white text-sm font-medium hover:bg-blue-700">Tandai Dikirim</button> : ''}
      </div>
    </div>
  </Layout>)
}))

app.put('/api/admin/orders/:id', adminRoute(async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const body = await c.req.json()
  const [ord] = await db.select().from(s.orders).where(eq(s.orders.id, id)).limit(1)
  await db.update(s.orders).set({ ...body, updatedAt: now() }).where(eq(s.orders.id, id))
  // Notifikasi Telegram: status diubah admin
  if (ord && body.status && body.status !== ord.status) {
    const labels: Record<string, string> = {
      paid: '✅ <b>Lunas (manual)</b>',
      shipped: '📦 <b>Dikirim</b>',
      cancelled: '❌ <b>Dibatalkan</b>'
    }
    const label = labels[body.status]
    if (label) {
      sendTelegramMessage(c.env,
        `${label}\nOrder <code>${escapeHtml(id)}</code> · ${escapeHtml(ord.customerName)} · <b>${idr(ord.totalAmount)}</b>`,
        { waitUntil: (p) => c.executionCtx.waitUntil(p) })
    }
  }
  return c.json({ ok: true })
}))

// --- Admin: Categories ---
app.get('/admin/categories', adminRoute(async (c) => {
  const db = getDb(c.env)
  const cats = await db.select({
    id: s.categories.id,
    name: s.categories.name,
    slug: s.categories.slug,
    description: s.categories.description,
    imageUrl: s.categories.imageUrl,
    sortOrder: s.categories.sortOrder,
    productCount: count()
  }).from(s.categories).leftJoin(s.products, eq(s.categories.id, s.products.categoryId)).groupBy(s.categories.id).orderBy(s.categories.sortOrder)
  const settings = await loadSettings(c)
  return c.html(<Layout title="Kategori" isAdmin={true} settings={settings}><AdminCategoriesPage categories={cats} /></Layout>)
}))

app.post('/api/admin/categories', adminRoute(async (c) => {
  const db = getDb(c.env)
  const body = await c.req.json()
  await db.insert(s.categories).values({
    id: genId(),
    name: body.name,
    slug: slugify(body.name) + '-' + genId().slice(0, 4),
    description: body.description || '',
    imageUrl: body.imageUrl || null
  })
  return c.json({ ok: true })
}))

app.put('/api/admin/categories/:id', adminRoute(async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const body = await c.req.json()
  await db.update(s.categories).set(body).where(eq(s.categories.id, id))
  return c.json({ ok: true })
}))

app.delete('/api/admin/categories/:id', adminRoute(async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  await db.delete(s.categories).where(eq(s.categories.id, id))
  return c.json({ ok: true })
}))

// --- Admin: Settings ---
app.get('/admin/settings', adminRoute(async (c) => {
  const db = getDb(c.env)
  const rows = await db.select().from(s.storeSettings)
  const settings: Record<string, string> = {}
  for (const r of rows) settings[r.key] = r.value || ''
  const products = await db.select({ id: s.products.id, name: s.products.name }).from(s.products).where(eq(s.products.isActive, 1)).orderBy(s.products.name)
  return c.html(<Layout title="Pengaturan" isAdmin={true} settings={settings}>
    <AdminSettingsPage settings={settings} products={products} mayarConfigured={!!c.env.MAYAR_API_KEY} />
  </Layout>)
}))

app.post('/api/admin/settings', adminRoute(async (c) => {
  const db = getDb(c.env)
  const body = await c.req.json()
  for (const [key, value] of Object.entries(body)) {
    if (key.startsWith('delete_')) {
      await db.delete(s.storeSettings).where(eq(s.storeSettings.key, key.replace('delete_', '')))
    } else {
      await db.insert(s.storeSettings).values({ key, value: String(value) }).onConflictDoUpdate({ target: s.storeSettings.key, set: { value: String(value) } })
    }
  }
  return c.json({ ok: true })
}))

// --- 404 ---
app.notFound(async (c) => {
  const settings = await loadSettings(c)
  return c.html(<Layout title="Halaman tidak ditemukan" settings={settings}><main class="max-w-md mx-auto py-16 text-center"><p class="text-6xl font-bold text-primary-600">404</p><h1 class="mt-4 text-2xl font-bold">Halaman tidak ditemukan</h1><p class="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Alamat yang Anda buka tidak ada atau produknya sudah tidak tersedia.</p><div class="mt-6 flex flex-wrap justify-center gap-3"><a href="/" class="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700">Ke Beranda</a><a href="/search" class="rounded-md border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium">Cari Produk</a><a href="/track" class="rounded-md border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium">Lacak Pesanan</a></div></main></Layout>, 404)
})

// --- Client JS ---
app.get('/client/app.js', (c) => {
  return new Response(APP_JS, { headers: { 'Content-Type': 'application/javascript', 'Cache-Control': 'public, max-age=3600' } })
})

export default app
