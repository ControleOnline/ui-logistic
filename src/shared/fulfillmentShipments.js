// Fulfillment shipments screen (ui-logistic#59): pure helpers shared by the pages and the tests. Data comes from
// /marketplace/integrations/fulfillment (api-platform-integration, PR #461). A shipment is a stock transfer order of
// the company to the marketplace warehouse; Mercado Livre has no API to create the inbound shipment, so it is registered
// here and scheduled in the marketplace panel.

export const FULFILLMENT_BASE = '/marketplace/integrations/fulfillment';
export const FULFILLMENT_PAGE_PATH = 'fulfillment/shipments';
export const TABS = ['in_progress', 'processed', 'history'];
export const MAX_HISTORY_WINDOWS = 6; // 6 windows of 60 days cover the 12 months the Full operations keep
export const HISTORY_WINDOW_DAYS = 59;
export const PERIODS = [7, 30, 90, 0]; // days; 0 = all

export const MARKETPLACES_FALLBACK = [
  {key: 'mercadolivre', name: 'Mercado Livre Full', available: true, status: 'available', panel_url: 'https://vendedores.mercadolivre.com.br/'},
  {key: 'amazon', name: 'Amazon FBA', available: false, status: 'coming_soon', panel_url: null},
  {key: 'magalu', name: 'Magalu Fulfillment', available: false, status: 'coming_soon', panel_url: null},
  {key: 'shopee', name: 'Shopee Full', available: false, status: 'coming_soon', panel_url: null},
];

// tone: theme token used by the screen
export const STAGES = Object.freeze({
  created: {label: 'Criado', tone: 'info'},
  preparing: {label: 'Em preparação', tone: 'warning'},
  awaiting_pickup: {label: 'Aguardando coleta', tone: 'warning'},
  in_transit: {label: 'Em trânsito', tone: 'warning'},
  awaiting_receipt: {label: 'Aguardando recebimento', tone: 'warning'},
  received: {label: 'Recebido', tone: 'success'},
  received_with_divergence: {label: 'Recebido com divergência', tone: 'error'},
  canceled: {label: 'Cancelado', tone: 'neutral'},
});

const FLOW = {
  created: ['preparing', 'awaiting_pickup', 'in_transit', 'awaiting_receipt'],
  preparing: ['awaiting_pickup', 'in_transit', 'awaiting_receipt'],
  awaiting_pickup: ['in_transit', 'awaiting_receipt'],
  in_transit: ['awaiting_receipt'],
  awaiting_receipt: [],
};

/** Next stages the user can pick by one tap, plus receiving and canceling while the shipment is open. */
export const nextStageActions = stage => {
  if (!FLOW[stage]) return {moves: [], canReceive: false, canCancel: false};
  return {moves: FLOW[stage], canReceive: true, canCancel: true};
};

export const stageMeta = stage => STAGES[stage] || STAGES.created;

const isoDay = date => date.toISOString().slice(0, 10);

/** Period filter: the last `days` days (inclusive of today), or null for everything. */
export const periodRange = (days, now = new Date()) => {
  const count = Number(days);
  if (!Number.isInteger(count) || count <= 0) return {date_from: null, date_to: null};
  const from = new Date(now.getTime() - (count - 1) * 86400000);
  return {date_from: isoDay(from), date_to: isoDay(now)};
};

/** Window of 59 days for the Mercado Livre history, `windowIndex` windows back from today (0 = latest). */
export const historyWindow = (windowIndex, now = new Date()) => {
  const index = Math.max(0, Math.min(MAX_HISTORY_WINDOWS - 1, Number(windowIndex) || 0));
  const to = new Date(now.getTime() - index * (HISTORY_WINDOW_DAYS + 1) * 86400000);
  const from = new Date(to.getTime() - HISTORY_WINDOW_DAYS * 86400000);
  return {date_from: isoDay(from), date_to: isoDay(to), windowIndex: index, hasOlder: index < MAX_HISTORY_WINDOWS - 1};
};

export const listParams = ({companyId, tab, marketplace, days, now}) => {
  const params = {provider_id: companyId, bucket: tab === 'processed' ? 'processed' : 'in_progress', limit: 50};
  if (marketplace && marketplace !== 'all') params.marketplace = marketplace;
  const range = periodRange(days, now);
  if (range.date_from) {
    params.date_from = range.date_from;
    params.date_to = range.date_to;
  }
  return params;
};

export const normalizeMarketplaces = payload => {
  const rows = Array.isArray(payload?.marketplaces) ? payload.marketplaces : [];
  return rows.length ? rows.map(row => ({...row, available: Boolean(row.available)})) : MARKETPLACES_FALLBACK;
};

export const normalizeShipments = payload => {
  const rows = Array.isArray(payload?.shipments) ? payload.shipments : [];
  return {
    items: rows.map(row => ({...row, items: Array.isArray(row.items) ? row.items : []})),
    total: Number(payload?.paging?.total ?? rows.length) || 0,
  };
};

const toInt = value => {
  const number = Number(value);
  return Number.isInteger(number) ? number : NaN;
};

/** Selection is an object product_id => {productId, title, sku, quantity, inventoryId}. */
export const selectionFromSuggestion = row => ({
  productId: row.product_id,
  title: row.title || row.sku || `#${row.product_id}`,
  sku: row.sku || '',
  inventoryId: row.inventory_id || '',
  quantity: Math.max(0, toInt(row.suggested_quantity) || 0),
  suggested: toInt(row.suggested_quantity) || 0,
});

export const selectionFromProduct = product => ({
  productId: Number(product.id ?? String(product['@id'] || '').split('/').pop()),
  title: product.product || product.title || `#${product.id}`,
  sku: product.sku || '',
  inventoryId: '',
  quantity: 1,
  suggested: 0,
});

export const selectedLines = selection =>
  Object.values(selection || {}).filter(line => line && Number.isInteger(line.productId) && line.productId > 0);

/** Errors (translation-free keys) that block saving; empty list = ready. */
export const validateSelection = selection => {
  const lines = selectedLines(selection);
  if (!lines.length) return ['noItems'];
  const errors = [];
  if (lines.some(line => !Number.isInteger(toInt(line.quantity)) || toInt(line.quantity) <= 0)) errors.push('badQuantity');
  return errors;
};

export const createPayload = ({companyId, marketplace, selection, note, externalCode}) => ({
  provider_id: companyId,
  marketplace,
  items: selectedLines(selection).map(line => ({product_id: line.productId, quantity: toInt(line.quantity)})),
  ...(note ? {note: String(note).trim()} : {}),
  ...(externalCode ? {external_code: String(externalCode).trim()} : {}),
});

/** Receiving form: quantities typed per product; blank means "all arrived". */
export const receivedPayload = (items, typed) => {
  const rows = (items || []).map(item => {
    const raw = typed?.[item.product_id];
    const quantity = raw === undefined || raw === '' ? item.quantity : toInt(raw);
    return {product_id: item.product_id, quantity};
  });
  if (rows.some(row => !Number.isInteger(row.quantity) || row.quantity < 0)) return null;
  return rows;
};

export const divergenceOf = shipment =>
  (shipment?.items || [])
    .filter(item => item.received_quantity !== null && item.received_quantity !== undefined && item.received_quantity !== item.quantity)
    .map(item => ({...item, difference: item.received_quantity - item.quantity}));

export const shipmentTitle = shipment =>
  shipment?.external_code ? `${shipment.marketplace_name} #${shipment.external_code}` : `${shipment?.marketplace_name || ''} · envio interno ${shipment?.id ?? ''}`.trim();

export const formatDate = value => {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? String(value).slice(0, 10) : date.toLocaleDateString('pt-BR');
};

/** Receipts of the history tab: ready to show (the API already groups them). */
export const normalizeHistory = payload => ({
  receipts: Array.isArray(payload?.receipts) ? payload.receipts : [],
  nextOffset: Number.isInteger(payload?.next_offset) ? payload.next_offset : null,
  errors: Array.isArray(payload?.errors) ? payload.errors : [],
});

export const mergeReceipts = (current, incoming) => {
  const byKey = new Map(current.map(receipt => [receipt.key, {...receipt, products: [...receipt.products]}]));
  incoming.forEach(receipt => {
    const found = byKey.get(receipt.key);
    if (!found) {
      byKey.set(receipt.key, {...receipt, products: [...receipt.products]});
      return;
    }
    found.units += receipt.units;
    receipt.products.forEach(product => {
      const same = found.products.find(p => p.inventory_id === product.inventory_id);
      if (same) same.units += product.units;
      else found.products.push({...product});
    });
  });
  return [...byKey.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.key).localeCompare(String(b.key)));
};

export const errorMessage = error => {
  const body = error?.body && typeof error.body === 'object' ? error.body : {};
  return body.message || error?.message || '';
};

// Pickup, destination center and transfer NF-e of a Full shipment (api-platform-integration#534).
export const TRANSPORTS = Object.freeze({
  marketplace_pickup: 'Coleta do marketplace',
  own_delivery: 'Envio próprio até o centro',
});

const onlyDigits = value => String(value ?? '').replace(/\D/g, '');

/** Form values of the logistics/NF-e card, from the shipment the API returned. */
export const logisticsForm = shipment => {
  const logistics = shipment?.logistics || {};
  const invoice = shipment?.invoice || {};
  return {
    pickup_date: logistics.pickup_date || '',
    pickup_window: logistics.pickup_window || '',
    origin: logistics.origin || '',
    destination_center: logistics.destination_center || '',
    transport: logistics.transport || '',
    volumes: logistics.volumes ? String(logistics.volumes) : '',
    number: invoice.number || '',
    series: invoice.series || '',
    key: invoice.key || '',
    protocol: invoice.protocol || '',
  };
};

/** PATCH body of the card, or {error} with the message to show. Empty fields clear the value. */
export const logisticsPayload = form => {
  const date = String(form.pickup_date || '').trim();
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return {error: 'Data da coleta no formato AAAA-MM-DD.'};
  const volumes = onlyDigits(form.volumes);
  if (volumes && (Number(volumes) < 1 || Number(volumes) > 500)) return {error: 'Volumes de 1 a 500.'};
  const key = onlyDigits(form.key);
  if (key && key.length !== 44) return {error: 'A chave da NF-e tem 44 dígitos.'};
  return {
    logistics: {
      pickup_date: date || null,
      pickup_window: String(form.pickup_window || '').trim() || null,
      origin: String(form.origin || '').trim() || null,
      destination_center: String(form.destination_center || '').trim() || null,
      transport: TRANSPORTS[form.transport] ? form.transport : null,
      volumes: volumes ? Number(volumes) : null,
    },
    invoice: {
      number: onlyDigits(form.number) || null,
      series: onlyDigits(form.series) || null,
      key: key || null,
      protocol: onlyDigits(form.protocol) || null,
    },
  };
};

/** One line for the header: pickup date, transport and destination center. */
export const logisticsSummary = shipment => {
  const logistics = shipment?.logistics || {};
  const parts = [];
  if (logistics.pickup_date) parts.push(`coleta ${logistics.pickup_date.split('-').reverse().join('/')}${logistics.pickup_window ? ` ${logistics.pickup_window}` : ''}`);
  if (logistics.transport) parts.push(TRANSPORTS[logistics.transport] || logistics.transport);
  if (logistics.origin) parts.push(`sai de ${logistics.origin}`);
  if (logistics.destination_center) parts.push(`para ${logistics.destination_center}`);
  if (logistics.volumes) parts.push(`${logistics.volumes} volume(s)`);
  return parts.join(' · ');
};

// Courier pickup term (api-platform-integration#145): state of the card and the body of the generation.
export const termState = shipment => {
  const term = shipment?.term || null;
  const hasInvoice = Boolean(shipment?.invoice?.number || shipment?.invoice?.key);
  if (!hasInvoice && !term) return {key: 'no_invoice', label: 'Falta a NF-e de transferência', tone: 'warning', canGenerate: false};
  if (!term?.contract_id) return {key: 'empty', label: 'Nenhum termo gerado para este envio.', tone: 'info', canGenerate: hasInvoice};
  if (term.status === 'signed') return {key: 'signed', label: 'Assinado', tone: 'success', canGenerate: hasInvoice, version: term.version};
  return {key: 'generated', label: 'Aguardando assinatura', tone: 'warning', canGenerate: hasInvoice, version: term.version};
};

export const courierPayload = courier => {
  const cpf = String(courier?.cpf || '').replace(/\D/g, '');
  if (cpf && cpf.length !== 11) return {error: 'O CPF tem 11 dígitos.'};
  const plate = String(courier?.plate || '').toUpperCase().replace(/[\s-]/g, '');
  if (plate && !/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(plate)) return {error: 'Placa no formato ABC1D23 ou ABC1234.'};
  return {courier: {name: String(courier?.name || '').trim() || null, cpf: cpf || null, plate: plate || null}};
};
