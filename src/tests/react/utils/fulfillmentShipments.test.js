const {describe, expect, it} = global;

const shipments = require('../../../shared/fulfillmentShipments');
const labels = require('../../../shared/fulfillmentLabels');

describe('fulfillment shipments helpers', () => {
  it('builds the list params per tab, marketplace and period', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    expect(shipments.listParams({companyId: 7, tab: 'processed', marketplace: 'mercadolivre', days: 30, now})).toEqual({
      provider_id: 7, bucket: 'processed', limit: 50, marketplace: 'mercadolivre', date_from: '2026-11-23', date_to: '2026-12-22',
    });
    expect(shipments.listParams({companyId: 7, tab: 'in_progress', marketplace: 'all', days: 0, now})).toEqual({
      provider_id: 7, bucket: 'in_progress', limit: 50,
    });
  });

  it('slides the history window back in 60-day steps and stops at 12 months', () => {
    const now = new Date('2026-12-22T00:00:00Z');
    expect(shipments.historyWindow(0, now)).toMatchObject({date_from: '2026-10-24', date_to: '2026-12-22', hasOlder: true});
    expect(shipments.historyWindow(1, now)).toMatchObject({date_to: '2026-10-23', date_from: '2026-08-25'});
    expect(shipments.historyWindow(99, now)).toMatchObject({windowIndex: 5, hasOlder: false});
  });

  it('falls back to the known marketplaces and keeps the others "coming soon"', () => {
    const list = shipments.normalizeMarketplaces(null);
    expect(list.map(m => [m.key, m.available])).toEqual([['mercadolivre', true], ['amazon', false], ['magalu', false], ['shopee', false]]);
    expect(list.filter(m => !m.available).every(m => m.status === 'coming_soon')).toBe(true);
  });

  it('starts the selection from the replenishment suggestion and validates it', () => {
    const line = shipments.selectionFromSuggestion({product_id: 5, title: 'Caneca', sku: 'CAN-1', inventory_id: 'ABC123', suggested_quantity: 12});
    expect(line).toMatchObject({productId: 5, quantity: 12, suggested: 12, inventoryId: 'ABC123'});
    expect(shipments.validateSelection({})).toEqual(['noItems']);
    expect(shipments.validateSelection({5: {...line, quantity: 0}})).toEqual(['badQuantity']);
    expect(shipments.validateSelection({5: {...line, quantity: '3'}})).toEqual([]);
    expect(shipments.validateSelection({5: {...line, quantity: 1.5}})).toEqual(['badQuantity']);
  });

  it('builds the create payload with integer quantities only for selected products', () => {
    const selection = {
      5: {productId: 5, quantity: '12'},
      6: {productId: 6, quantity: 3},
      x: {productId: null, quantity: 9},
    };
    expect(shipments.createPayload({companyId: 7, marketplace: 'mercadolivre', selection, note: ' caixa 1 ', externalCode: ''})).toEqual({
      provider_id: 7, marketplace: 'mercadolivre', items: [{product_id: 5, quantity: 12}, {product_id: 6, quantity: 3}], note: 'caixa 1',
    });
  });

  it('receives everything when no quantity is typed and rejects invalid ones', () => {
    const items = [{product_id: 1, quantity: 5}, {product_id: 2, quantity: 3}];
    expect(shipments.receivedPayload(items, {})).toEqual([{product_id: 1, quantity: 5}, {product_id: 2, quantity: 3}]);
    expect(shipments.receivedPayload(items, {2: '1'})).toEqual([{product_id: 1, quantity: 5}, {product_id: 2, quantity: 1}]);
    expect(shipments.receivedPayload(items, {2: '-1'})).toBeNull();
    expect(shipments.receivedPayload(items, {2: 'abc'})).toBeNull();
  });

  it('offers only forward moves while the shipment is open', () => {
    expect(shipments.nextStageActions('created').moves).toEqual(['preparing', 'in_transit', 'awaiting_receipt']);
    expect(shipments.nextStageActions('in_transit')).toMatchObject({moves: ['awaiting_receipt'], canReceive: true, canCancel: true});
    expect(shipments.nextStageActions('received')).toEqual({moves: [], canReceive: false, canCancel: false});
  });

  it('lists the divergences of a received shipment', () => {
    const d = shipments.divergenceOf({items: [{quantity: 5, received_quantity: 4}, {quantity: 2, received_quantity: 2}, {quantity: 1, received_quantity: null}]});
    expect(d).toHaveLength(1);
    expect(d[0].difference).toBe(-1);
  });

  it('merges history receipts of the next page into the same receipt', () => {
    const a = [{key: 'day:2026-12-01', date: '2026-12-01', units: 4, products: [{inventory_id: 'A', units: 4}]}];
    const b = [
      {key: 'day:2026-12-01', date: '2026-12-01', units: 6, products: [{inventory_id: 'A', units: 1}, {inventory_id: 'B', units: 5}]},
      {key: 'ref:9', date: '2026-12-05', units: 2, products: [{inventory_id: 'C', units: 2}]},
    ];
    const merged = shipments.mergeReceipts(a, b);
    expect(merged.map(r => r.key)).toEqual(['ref:9', 'day:2026-12-01']);
    expect(merged[1].units).toBe(10);
    expect(merged[1].products).toEqual([{inventory_id: 'A', units: 5}, {inventory_id: 'B', units: 5}]);
    expect(a[0].units).toBe(4);
  });
});

describe('fulfillment documents', () => {
  const shipment = {
    id: 12, external_code: '3344', marketplace_name: 'Mercado Livre Full', destination: 'Full Mercado Livre',
    items: [
      {title: 'Caneca', sku: 'CAN-1', inventory_id: 'ABC123', quantity: 3, out_inventory_name: 'Estoque'},
      {title: 'Copo', sku: 'COP-1', inventory_id: null, user_product_id: 'MLBU9', quantity: 2},
    ],
  };

  it('has 107 Code 128 symbols with the right module widths', () => {
    expect(labels.CODE128_PATTERNS).toHaveLength(107);
    labels.CODE128_PATTERNS.slice(0, 106).forEach(p => {
      expect([...p].reduce((s, d) => s + Number(d), 0)).toBe(11);
      expect(p).toHaveLength(6);
    });
    expect([...labels.CODE128_PATTERNS[106]].reduce((s, d) => s + Number(d), 0)).toBe(13);
  });

  it('computes the Code 128 B check symbol (Wikipedia PJJ123C: 54 with start A, 55 with start B)', () => {
    const values = labels.code128Values('PJJ123C');
    expect(values[0]).toBe(104);
    expect(values[values.length - 2]).toBe(55);
    expect(values[values.length - 1]).toBe(106);
    const {bars, modules} = labels.code128Bars('PJJ123C');
    expect(modules).toBe(11 * 9 + 13);
    expect(bars.length).toBe(9 * 3 + 4);
  });

  it('replaces characters a barcode or standard PDF font cannot hold', () => {
    expect(labels.barcodeText('ã-1')).toBe('?-1');
    expect(labels.pdfText('Caneca – “azul” ç')).toBe('Caneca - "azul" ç');
    expect(labels.pdfText('日本')).toBe('??');
  });

  it('builds the packing list with the codes of each product', () => {
    const rows = labels.packingListRows(shipment);
    expect(rows.map(r => [r.number, r.sku, r.marketplaceCode, r.quantity])).toEqual([[1, 'CAN-1', 'ABC123', 3], [2, 'COP-1', 'MLBU9', 2]]);
    expect(labels.packingListTotals(shipment)).toEqual({products: 2, units: 5});
  });

  it('makes one product label per unit, capped, or one per product', () => {
    expect(labels.productLabels(shipment).labels).toHaveLength(5);
    expect(labels.productLabels(shipment, {perUnit: false}).labels).toHaveLength(2);
    const big = {items: [{title: 'x', sku: 'X', quantity: 5000}]};
    const result = labels.productLabels(big);
    expect(result.labels).toHaveLength(labels.MAX_UNIT_LABELS);
    expect(result.truncated).toBe(true);
  });

  it('makes box labels numbered i of n with the marketplace number', () => {
    const boxes = labels.boxLabels(shipment, '3');
    expect(boxes).toHaveLength(3);
    expect(boxes[2]).toMatchObject({box: 3, boxes: 3, code: '3344', products: 2, units: 5});
    expect(labels.boxLabels(shipment, 0)).toEqual([]);
    expect(labels.boxLabels({...shipment, external_code: null}, 1)[0].code).toBe('ENVIO-12');
  });
});
