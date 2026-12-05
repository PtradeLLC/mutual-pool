// Fourthwall Open API client (https://docs.fourthwall.com).
//
// Auth: an "Open API user" (username + password from the shop's
// Settings > For developers page) sent as HTTP Basic auth.
// Base URL: https://api.fourthwall.com/open-api/v1.0
//
// Gear Studio uses four parts of the API:
//   1. product templates: the blank garments Fourthwall prints on;
//   2. media upload: the artwork for each print area;
//   3. design products: a template with our artwork on it (created hidden);
//   4. external orders: buy units of that product, shipped to an address.
//      Fourthwall charges the shop's payment method for these.

export const FOURTHWALL_DEFAULT_BASE_URL = 'https://api.fourthwall.com/open-api/v1.0';
// Every order we place carries this source, and the gear design id as its
// external order id. Fourthwall refuses a second order with the same pair, so a
// retried request can't buy the gear twice.
export const FOURTHWALL_EXTERNAL_SOURCE = 'mutualpool';

export interface FourthwallConfig {
  baseUrl: string;
  username: string;
  password: string;
}

export function fourthwallConfigFromEnv(env: NodeJS.ProcessEnv = process.env): FourthwallConfig | null {
  const username = String(env.FOURTHWALL_API_USERNAME || '').trim();
  const password = String(env.FOURTHWALL_API_PASSWORD || '').trim();
  if (!username || !password) return null;
  const baseUrl = String(env.FOURTHWALL_OPEN_API_URL || FOURTHWALL_DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return { baseUrl, username, password };
}

export class FourthwallApiError extends Error {
  status: number;
  code?: string;
  // true when the request may have reached Fourthwall and succeeded (timeout,
  // network drop, 5xx): the caller must look before trying again.
  unclear: boolean;
  constructor(message: string, status: number, code: string | undefined, unclear: boolean) {
    super(message);
    this.name = 'FourthwallApiError';
    this.status = status;
    this.code = code;
    this.unclear = unclear;
  }
}

export interface FwMoney { amount?: number; value?: number; currency: string }
export const moneyValue = (m?: FwMoney | null) => (m ? Number(m.value ?? m.amount ?? 0) : 0);

export interface FwTemplateSummary {
  productId: string;
  name: string;
  category?: string;
  brand?: string;
  thumbnail?: string;
  basePrice?: FwMoney;
  productionMethod?: string;
  supportsBackendRendering?: boolean;
}

export interface FwCustomizableArea {
  regionId?: string | null;
  name: string;
  type?: string;
  available: boolean;
  // DTG, DTFX, EMBROIDERY, SUBLIMATION, ...
  productionMethod?: string;
  supportsBackendRendering?: boolean | null;
  dimensions?: { dpi: number; pixelsWidth: number; pixelsHeight: number; inchesWidth: number; inchesHeight: number } | null;
}

export interface FwTemplateDetail {
  productId: string;
  name: string;
  brand?: string;
  minimumOrdersNumber?: number | null;
  supportsBackendRendering?: boolean;
  colorVariants: Array<{
    color: { name: string; hex: string };
    available: boolean;
    status?: string;
    sizeVariants: Array<{ variantId: string; size: string; available: boolean; price?: FwMoney }>;
  }>;
  customizableAreas: FwCustomizableArea[];
}

export interface FwDesignProductRequest {
  productTemplateId: string;
  name: string;
  description?: string;
  regions: Array<{ region: string; imageId: string; placementStrategy?: 'AUTO' | 'FILL_ALL' | 'FULL_REGION' }>;
  colors?: string[];
}

export interface FwCreatedProduct {
  productId: string;
  images: Array<{ url: string; color?: string; region?: string; style?: string }>;
}

export interface FwProduct {
  id: string;
  name?: string;
  variants: Array<{
    id: string;
    name?: string;
    attributes?: { color?: { name: string }; size?: { name: string } };
    unitCost?: FwMoney | null;
  }>;
}

export interface FwAddress {
  firstName: string;
  lastName: string;
  address1: string;
  address2?: string;
  city: string;
  state?: string;
  zip: string;
  country: string;
  phone?: string;
}

export interface FwExternalOrderRequest {
  externalOrderId: string;
  externalSource: string;
  items: Array<{ variantId: string; quantity: number }>;
  shippingAddress: FwAddress;
  billingAddress: FwAddress;
  customerEmail?: string;
  metadata?: Record<string, string>;
}

export interface FwCosts {
  fulfillmentFee?: FwMoney;
  manufacturingCost?: FwMoney;
  shippingCost?: FwMoney;
  totalCreatorCost?: FwMoney;
}

export interface FwValidation {
  valid: boolean;
  errors?: Array<{ code: string; field: string; message: string }>;
  estimatedCosts?: FwCosts;
  estimatedDelivery?: { minDate: string; maxDate: string };
}

export interface FwExternalOrder {
  orderId: string;
  externalOrderId: string;
  friendlyId: string;
  status: string;
  costs?: FwCosts;
  createdAt?: string;
  updatedAt?: string;
}

export interface FwOrder {
  id: string;
  friendlyId?: string;
  status: string;
  updatedAt?: string;
  metadata?: Record<string, unknown> | null;
}

export interface FourthwallApi {
  live: boolean;
  searchTemplates(query: string, page?: number): Promise<{ results: FwTemplateSummary[]; total: number }>;
  getTemplate(templateId: string): Promise<FwTemplateDetail>;
  uploadImage(png: Buffer, fileName: string, width: number, height: number): Promise<string>;
  createDesignProduct(req: FwDesignProductRequest): Promise<FwCreatedProduct>;
  getProduct(productId: string): Promise<FwProduct>;
  validateExternalOrder(req: FwExternalOrderRequest): Promise<FwValidation>;
  createExternalOrder(req: FwExternalOrderRequest): Promise<FwExternalOrder>;
  // null when Fourthwall has no order with this source and id.
  getExternalOrder(externalSource: string, externalOrderId: string): Promise<FwExternalOrder | null>;
  getOrder(orderId: string): Promise<FwOrder>;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export function createFourthwallClient(config: FourthwallConfig, fetchImpl: FetchLike = fetch): FourthwallApi {
  const auth = 'Basic ' + Buffer.from(`${config.username}:${config.password}`).toString('base64');

  async function call<T>(method: string, path: string, body?: unknown, timeoutMs = 30_000): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(`${config.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: auth,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err: any) {
      const what = err?.name === 'AbortError' ? 'timed out' : 'could not be reached';
      throw new FourthwallApiError(`Fourthwall ${what} (${method} ${path}).`, 0, undefined, true);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text().catch(() => '');
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      const code = data?.code || data?.errorCode || data?.error?.code || data?.type;
      const message = data?.message || data?.title || data?.error?.message || text.slice(0, 300) || res.statusText;
      if (res.status === 401 || res.status === 403) {
        throw new FourthwallApiError('Fourthwall refused the API username or password. Check FOURTHWALL_API_USERNAME and FOURTHWALL_API_PASSWORD.', res.status, code, false);
      }
      throw new FourthwallApiError(`Fourthwall: ${message}`, res.status, typeof code === 'string' ? code : undefined, res.status >= 500 || res.status === 429);
    }
    return data as T;
  }

  return {
    live: true,
    async searchTemplates(query, page = 1) {
      const q = query.trim();
      const p = Math.max(1, Math.floor(page));
      const path = q ? `/product-templates/search/${encodeURIComponent(q)}/page/${p}` : `/product-templates/page/${p}`;
      const data = await call<{ results?: FwTemplateSummary[]; total?: number }>('GET', path);
      return { results: data?.results || [], total: data?.total || 0 };
    },
    getTemplate(templateId) {
      return call<FwTemplateDetail>('GET', `/product-templates/${encodeURIComponent(templateId)}`);
    },
    async uploadImage(png, fileName, width, height) {
      const slot = await call<{ uploadUrl: string; fileUrl: string }>('POST', '/media/upload-url', { fileName, contentType: 'image/png', size: png.length });
      if (!slot?.uploadUrl || !slot.fileUrl) throw new FourthwallApiError('Fourthwall returned no upload URL.', 502, undefined, false);
      // The upload goes straight to storage, without Fourthwall credentials. Both
      // headers are part of the URL's signature and must match exactly.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60_000);
      let put: Response;
      try {
        put = await fetchImpl(slot.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'image/png', 'x-goog-content-length-range': `0,${png.length}` },
          body: new Uint8Array(png),
          signal: controller.signal,
        });
      } catch {
        throw new FourthwallApiError('The artwork upload to Fourthwall failed.', 0, undefined, false);
      } finally {
        clearTimeout(timer);
      }
      if (!put.ok) throw new FourthwallApiError(`The artwork upload to Fourthwall was refused (${put.status}).`, put.status, undefined, false);
      const image = await call<{ id: string }>('POST', '/media/images', { fileUrl: slot.fileUrl, width, height });
      if (!image?.id) throw new FourthwallApiError('Fourthwall did not register the uploaded artwork.', 502, undefined, false);
      return image.id;
    },
    async createDesignProduct(req) {
      // Fourthwall renders mockups while creating the product, so allow longer.
      const data = await call<FwCreatedProduct>('POST', '/products', { type: 'design', publishOnCreate: false, ...req }, 120_000);
      if (!data?.productId) throw new FourthwallApiError('Fourthwall created no product.', 502, undefined, true);
      return { productId: data.productId, images: data.images || [] };
    },
    getProduct(productId) {
      return call<FwProduct>('GET', `/products/${encodeURIComponent(productId)}`);
    },
    validateExternalOrder(req) {
      return call<FwValidation>('POST', '/external-orders/validate', req);
    },
    createExternalOrder(req) {
      return call<FwExternalOrder>('POST', '/external-orders', req, 60_000);
    },
    async getExternalOrder(externalSource, externalOrderId) {
      try {
        return await call<FwExternalOrder>('GET', `/external-orders/${encodeURIComponent(externalSource)}/${encodeURIComponent(externalOrderId)}`);
      } catch (err) {
        if (err instanceof FourthwallApiError && err.status === 404) return null;
        throw err;
      }
    },
    getOrder(orderId) {
      return call<FwOrder>('GET', `/order/${encodeURIComponent(orderId)}`);
    },
  };
}

// Offline stand-in used only in DEMO_MODE when no Fourthwall credentials are
// set: the same flow, nothing leaves the machine and nothing is charged.
export function createDemoFourthwall(): FourthwallApi {
  const sizes = ['S', 'M', 'L', 'XL', '2XL'];
  const colors = [
    { name: 'Black', hex: '#111111' }, { name: 'Navy', hex: '#1f2a44' }, { name: 'Safety Green', hex: '#c6f432' },
    { name: 'Safety Orange', hex: '#ff6a13' }, { name: 'Charcoal', hex: '#3b3f45' }, { name: 'White', hex: '#ffffff' },
  ];
  const area = (regionId: string, name: string, w: number, h: number): FwCustomizableArea =>
    ({ regionId, name, available: true, supportsBackendRendering: true, dimensions: { dpi: 300, pixelsWidth: w, pixelsHeight: h, inchesWidth: w / 300, inchesHeight: h / 300 } });
  const templates: FwTemplateDetail[] = [
    ['demo_tmpl_windbreaker', 'Demo Windbreaker Jacket', [area('front', 'Front', 1200, 1200), area('back', 'Back', 3600, 4200), area('left_sleeve', 'Left sleeve', 900, 3000)]],
    ['demo_tmpl_hoodie', 'Demo Heavyweight Hoodie', [area('front', 'Front', 3000, 1800), area('back', 'Back', 3600, 4500), area('left_sleeve', 'Left sleeve', 900, 3000), area('right_sleeve', 'Right sleeve', 750, 2400)]],
    ['demo_tmpl_backpack', 'Demo Insulated Delivery Backpack', [area('front', 'Front pocket', 4200, 3000)]],
    ['demo_tmpl_polo', 'Demo Performance Polo', [area('front', 'Left chest', 1200, 1200), area('back', 'Back', 3000, 1500)]],
    ['demo_tmpl_cap', 'Demo Structured Cap', [area('front', 'Front', 1350, 750)]],
  ].map(([productId, name, areas], i) => ({
    productId: productId as string,
    name: name as string,
    brand: 'Demo',
    supportsBackendRendering: true,
    customizableAreas: areas as FwCustomizableArea[],
    colorVariants: colors.map((color, c) => ({
      color,
      available: true,
      sizeVariants: (i >= 2 ? ['One size'] : sizes).map(size => ({ variantId: `demo_tv_${i}_${c}_${size}`, size, available: true, price: { amount: 30, currency: 'USD' } })),
    })),
  }));
  const products = new Map<string, FwProduct>();
  const orders = new Map<string, FwExternalOrder>();
  let n = 0;
  const costs = (req: FwExternalOrderRequest): FwCosts => {
    const units = req.items.reduce((s, i) => s + i.quantity, 0);
    const usd = (v: number) => ({ value: Math.round(v * 100) / 100, currency: 'USD' });
    return { manufacturingCost: usd(units * 24), fulfillmentFee: usd(units * 1.5), shippingCost: usd(12 + units * 0.75), totalCreatorCost: usd(units * 24 + units * 1.5 + 12 + units * 0.75) };
  };
  const checkItems = (req: FwExternalOrderRequest) => req.items.filter(i => ![...products.values()].some(p => p.variants.some(v => v.id === i.variantId)));
  return {
    live: false,
    async searchTemplates(query) {
      const q = query.trim().toLowerCase();
      const results = templates.filter(t => !q || t.name.toLowerCase().includes(q)).map(t => ({ productId: t.productId, name: t.name, brand: t.brand, category: 'Demo', basePrice: { amount: 30, currency: 'USD' }, productionMethod: 'DTG', supportsBackendRendering: true }));
      return { results, total: results.length };
    },
    async getTemplate(id) {
      const t = templates.find(x => x.productId === id);
      if (!t) throw new FourthwallApiError('Fourthwall: product template not found', 404, 'PRODUCT_CATALOG_PRODUCT_ID_NOT_FOUND', false);
      return t;
    },
    async uploadImage() {
      return `demo_img_${++n}`;
    },
    async createDesignProduct(req) {
      const t = await this.getTemplate(req.productTemplateId);
      const productId = `demo_prod_${++n}`;
      const wanted = t.colorVariants.filter(cv => !req.colors?.length || req.colors.includes(cv.color.name));
      products.set(productId, {
        id: productId,
        name: req.name,
        variants: wanted.flatMap(cv => cv.sizeVariants.map(sv => ({ id: `demo_var_${productId}_${cv.color.name}_${sv.size}`.replace(/\s+/g, '_'), name: `${req.name} - ${cv.color.name}, ${sv.size}`, attributes: { color: { name: cv.color.name }, size: { name: sv.size } } }))),
      });
      return { productId, images: [] };
    },
    async getProduct(id) {
      const p = products.get(id);
      if (!p) throw new FourthwallApiError('Fourthwall: product not found', 404, 'OFFER_NOT_FOUND_ERROR', false);
      return p;
    },
    async validateExternalOrder(req) {
      const missing = checkItems(req);
      if (missing.length) return { valid: false, errors: missing.map(m => ({ code: 'EXTERNAL_ORDER_VARIANT_NOT_FOUND', field: 'items', message: `Variant ${m.variantId} not found` })) };
      const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
      return { valid: true, estimatedCosts: costs(req), estimatedDelivery: { minDate: day(7), maxDate: day(12) } };
    },
    async createExternalOrder(req) {
      const key = `${req.externalSource}/${req.externalOrderId}`;
      if (orders.has(key)) throw new FourthwallApiError('Fourthwall: duplicate external order', 409, 'EXTERNAL_ORDER_DUPLICATE', false);
      if (checkItems(req).length) throw new FourthwallApiError('Fourthwall: variant not found', 400, 'EXTERNAL_ORDER_VARIANT_NOT_FOUND', false);
      const now = new Date().toISOString();
      const order: FwExternalOrder = { orderId: `demo_ord_${++n}`, externalOrderId: req.externalOrderId, friendlyId: `DEMO${String(1000 + n)}`, status: 'CONFIRMED', costs: costs(req), createdAt: now, updatedAt: now };
      orders.set(key, order);
      return order;
    },
    async getExternalOrder(source, id) {
      return orders.get(`${source}/${id}`) || null;
    },
    async getOrder(id) {
      const o = [...orders.values()].find(x => x.orderId === id);
      if (!o) throw new FourthwallApiError('Fourthwall: order not found', 404, undefined, false);
      return { id: o.orderId, friendlyId: o.friendlyId, status: o.status, updatedAt: o.updatedAt };
    },
  };
}
