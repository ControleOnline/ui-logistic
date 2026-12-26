// Documents of a fulfillment shipment (ui-logistic#59): packing list rows and internal labels. The Mercado Livre labels
// (product barcode, box label with the inbound id) come from the Mercado Livre panel; these are the company's own.

// Code 128 patterns (bar/space widths), index = symbol value; 103/104/105 = start A/B/C, 106 = stop.
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212',
  '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131',
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321',
  '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212',
  '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
export const CODE128_PATTERNS = PATTERNS;
const START_B = 104;
const STOP = 106;

/** Printable ASCII only (Code 128 set B); anything else becomes "?" so the barcode never fails. */
export const barcodeText = value => String(value ?? '').replace(/[^\x20-\x7E]/g, '?').slice(0, 40);

export const code128Values = text => {
  const clean = barcodeText(text);
  const values = [START_B, ...[...clean].map(char => char.charCodeAt(0) - 32)];
  const checksum = values.reduce((sum, value, index) => sum + (index === 0 ? value : value * index), 0) % 103;
  return [...values, checksum, STOP];
};

/** Bars of the barcode: [{x, width}] in modules (bar starts at x), and the total width in modules. */
export const code128Bars = text => {
  const bars = [];
  let x = 0;
  code128Values(text).forEach(value => {
    [...PATTERNS[value]].forEach((digit, index) => {
      const width = Number(digit);
      if (index % 2 === 0) bars.push({x, width});
      x += width;
    });
  });
  return {bars, modules: x};
};

/** Keeps PDF standard fonts (WinAnsi) happy: Latin-1 only. */
export const pdfText = value =>
  String(value ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');

/** Packing list: one row per product with the codes the receiving dock needs. */
export const packingListRows = shipment =>
  (shipment?.items || []).map((item, index) => ({
    number: index + 1,
    title: item.title || '',
    sku: item.sku || '',
    marketplaceCode: item.inventory_id || item.user_product_id || item.listing_id || '',
    listingId: item.listing_id || '',
    quantity: Number(item.quantity) || 0,
    origin: item.out_inventory_name || '',
  }));

export const packingListTotals = shipment => {
  const rows = packingListRows(shipment);
  return {products: rows.length, units: rows.reduce((sum, row) => sum + row.quantity, 0)};
};

export const MAX_UNIT_LABELS = 1000;

/** One product label per unit (or one per product), capped so a typo cannot ask for thousands of pages. */
export const productLabels = (shipment, {perUnit = true} = {}) => {
  const labels = [];
  packingListRows(shipment).forEach(row => {
    const copies = perUnit ? row.quantity : 1;
    for (let i = 0; i < copies && labels.length < MAX_UNIT_LABELS; i += 1) {
      labels.push({title: row.title, sku: row.sku, code: row.marketplaceCode || row.sku, quantity: row.quantity});
    }
  });
  return {labels, truncated: perUnit && packingListTotals(shipment).units > MAX_UNIT_LABELS};
};

export const MAX_BOXES = 200;

export const boxCount = value => {
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= MAX_BOXES ? count : null;
};

/**
 * Box labels. When the shipment has its volumes saved, the API returns scannable codes FULL-<id>-<n>-<total>
 * (api-platform-integration#534): the barcode carries that code, so scanning a box shows its shipment and NF-e.
 */
export const boxLabels = (shipment, boxes) => {
  const saved = Array.isArray(shipment?.volume_labels) ? shipment.volume_labels : [];
  const total = saved.length ? saved.length : boxCount(boxes);
  if (!total) return [];
  const totals = packingListTotals(shipment);
  return Array.from({length: total}, (_, index) => ({
    box: index + 1,
    boxes: total,
    shipmentId: shipment.id,
    scanCode: saved[index]?.code || null,
    code: shipment.external_code || `ENVIO-${shipment.id}`,
    marketplace: shipment.marketplace_name,
    destination: shipment.destination || '',
    products: totals.products,
    units: totals.units,
  }));
};
