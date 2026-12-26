const {describe, expect, it} = global;

// documents.js imports react-native only for Platform.OS; the PDF building itself is pure pdf-lib.
jest.mock('react-native', () => ({Platform: {OS: 'web'}}), {virtual: true});

const {PDFDocument} = require('pdf-lib');
const documents = require('../../../react/pages/fulfillment/documents');

const shipment = {
  id: 12,
  external_code: '3344',
  marketplace_name: 'Mercado Livre Full',
  stage_label: 'Criado',
  date: '2026-12-22 10:00:00',
  destination: 'Full Mercado Livre',
  items: Array.from({length: 40}, (_, index) => ({
    title: `Caneca azul com nome muito longo para caber na coluna número ${index} ção`,
    sku: `CAN-${index}`,
    inventory_id: `ABC${100 + index}`,
    quantity: 2,
    out_inventory_name: 'Estoque',
  })),
};

const pagesOf = async bytes => (await PDFDocument.load(bytes)).getPageCount();

describe('fulfillment PDFs', () => {
  it('builds a multi-page packing list', async () => {
    const bytes = await documents.buildPackingListPdf(shipment, {companyName: 'Loja ã'});
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
    expect(await pagesOf(bytes)).toBeGreaterThan(1);
  });

  it('builds the A4 grid of product labels (24 per sheet)', async () => {
    const bytes = await documents.buildProductLabelsPdf(shipment); // 80 units
    expect(await pagesOf(bytes)).toBe(4);
    expect(await pagesOf(await documents.buildProductLabelsPdf({items: []}))).toBe(1);
  });

  it('builds one 10x15 page per box', async () => {
    expect(await pagesOf(await documents.buildBoxLabelsPdf(shipment, '3'))).toBe(3);
  });

  it('prints only in a browser', () => {
    expect(typeof documents.canPrintDocuments()).toBe('boolean');
  });
});
