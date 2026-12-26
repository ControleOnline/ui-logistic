import {Platform} from 'react-native';
import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';
import {
  barcodeText,
  boxLabels,
  code128Bars,
  packingListRows,
  packingListTotals,
  pdfText,
  productLabels,
} from '@controleonline/ui-logistic/src/shared/fulfillmentLabels';
import {formatDate} from '@controleonline/ui-logistic/src/shared/fulfillmentShipments';

// PDFs of a fulfillment shipment (ui-logistic#59), built here with pdf-lib: packing list (lista de conferência), product
// labels (A4 grid) and box labels (10x15 cm). They are the company's internal documents; the marketplace's own
// labels are printed from the marketplace panel.

const MM = 72 / 25.4;
const A4 = [210 * MM, 297 * MM];
const BOX_PAGE = [100 * MM, 150 * MM];
const BLACK = rgb(0, 0, 0);
const GRAY = rgb(0.4, 0.4, 0.4);
const LABEL_COLUMNS = 3;
const LABEL_ROWS = 8;

const fit = (font, size, text, maxWidth) => {
  let value = pdfText(text);
  if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
  while (value.length > 1 && font.widthOfTextAtSize(`${value}...`, size) > maxWidth) value = value.slice(0, -1);
  return `${value}...`;
};

const drawBarcode = (page, text, x, y, width, height) => {
  const {bars, modules} = code128Bars(barcodeText(text));
  const unit = width / modules;
  bars.forEach(bar => page.drawRectangle({x: x + bar.x * unit, y, width: bar.width * unit, height, color: BLACK}));
};

const fonts = async doc => ({
  regular: await doc.embedFont(StandardFonts.Helvetica),
  bold: await doc.embedFont(StandardFonts.HelveticaBold),
});

/** Packing list (A4): header, one row per product with a tick box, totals and signature lines. */
export const buildPackingListPdf = async (shipment, {companyName = ''} = {}) => {
  const doc = await PDFDocument.create();
  const {regular, bold} = await fonts(doc);
  const rows = packingListRows(shipment);
  const totals = packingListTotals(shipment);
  const margin = 15 * MM;
  const columns = [
    {key: 'number', label: '#', x: margin, width: 22},
    {key: 'title', label: 'Produto', x: margin + 24, width: 190},
    {key: 'sku', label: 'SKU', x: margin + 218, width: 80},
    {key: 'marketplaceCode', label: 'Código ML / inventory_id', x: margin + 302, width: 110},
    {key: 'quantity', label: 'Qtd', x: margin + 416, width: 30},
    {key: 'check', label: 'Conf.', x: margin + 450, width: 30},
  ];
  const lineHeight = 22;
  let page = null;
  let y = 0;

  const header = () => {
    page = doc.addPage(A4);
    y = A4[1] - margin;
    page.drawText(pdfText('Lista de conferência - envio para fulfillment'), {x: margin, y: y - 14, size: 15, font: bold, color: BLACK});
    y -= 34;
    const meta = [
      `${pdfText(shipment.marketplace_name)}${shipment.external_code ? ` - nº ${pdfText(shipment.external_code)}` : ''}`,
      `Envio interno: ${shipment.id}   Data: ${formatDate(shipment.date)}   Status: ${pdfText(shipment.stage_label)}`,
      `Empresa: ${pdfText(companyName || shipment.company?.name || '')}   Destino: ${pdfText(shipment.destination || '')}`,
    ];
    meta.forEach(text => {
      page.drawText(text, {x: margin, y, size: 9.5, font: regular, color: GRAY});
      y -= 13;
    });
    drawBarcode(page, shipment.external_code || `ENVIO-${shipment.id}`, A4[0] - margin - 150, A4[1] - margin - 40, 150, 32);
    y -= 8;
    columns.forEach(column => page.drawText(pdfText(column.label), {x: column.x, y, size: 9, font: bold, color: BLACK}));
    y -= 6;
    page.drawLine({start: {x: margin, y}, end: {x: A4[0] - margin, y}, thickness: 0.8, color: BLACK});
    y -= lineHeight - 4;
  };

  header();
  rows.forEach(row => {
    if (y < margin + 90) header();
    columns.forEach(column => {
      if (column.key === 'check') {
        page.drawRectangle({x: column.x + 6, y: y - 2, width: 12, height: 12, borderColor: BLACK, borderWidth: 0.8});
        return;
      }
      const text = fit(regular, 9.5, row[column.key], column.width);
      page.drawText(text, {x: column.x, y, size: 9.5, font: column.key === 'quantity' ? bold : regular, color: BLACK});
    });
    page.drawLine({start: {x: margin, y: y - 7}, end: {x: A4[0] - margin, y: y - 7}, thickness: 0.3, color: GRAY});
    y -= lineHeight;
  });

  if (y < margin + 70) header();
  y -= 6;
  page.drawText(`${totals.products} produto(s) - ${totals.units} unidade(s)`, {x: margin, y, size: 11, font: bold, color: BLACK});
  y -= 44;
  ['Separado por', 'Conferido por', 'Data'].forEach((label, index) => {
    const x = margin + index * 170;
    page.drawLine({start: {x, y}, end: {x: x + 150, y}, thickness: 0.6, color: BLACK});
    page.drawText(label, {x, y: y - 11, size: 8.5, font: regular, color: GRAY});
  });

  return doc.save();
};

/** Product labels, 3 x 8 per A4 sheet: title, SKU, barcode of the marketplace code (or SKU) and the shipment. */
export const buildProductLabelsPdf = async (shipment, options = {}) => {
  const {labels} = productLabels(shipment, options);
  const doc = await PDFDocument.create();
  const {regular, bold} = await fonts(doc);
  const slotWidth = A4[0] / LABEL_COLUMNS;
  const slotHeight = A4[1] / LABEL_ROWS;
  const pad = 8;
  labels.forEach((label, index) => {
    if (index % (LABEL_COLUMNS * LABEL_ROWS) === 0) doc.addPage(A4);
    const page = doc.getPages()[doc.getPageCount() - 1];
    const slot = index % (LABEL_COLUMNS * LABEL_ROWS);
    const x = (slot % LABEL_COLUMNS) * slotWidth + pad;
    const top = A4[1] - Math.floor(slot / LABEL_COLUMNS) * slotHeight - pad;
    const width = slotWidth - pad * 2;
    page.drawText(fit(bold, 9, label.title, width), {x, y: top - 10, size: 9, font: bold, color: BLACK});
    page.drawText(fit(regular, 8, `SKU ${label.sku}`, width), {x, y: top - 21, size: 8, font: regular, color: BLACK});
    drawBarcode(page, label.code, x, top - 55, width, 28);
    page.drawText(fit(regular, 7.5, `${label.code}  |  envio ${shipment.external_code || shipment.id}`, width), {x, y: top - 64, size: 7.5, font: regular, color: GRAY});
  });
  if (!labels.length) doc.addPage(A4);

  return doc.save();
};

/** Box labels (10 x 15 cm), one page per box: "VOLUME i/n", marketplace number with barcode, destination and totals. */
export const buildBoxLabelsPdf = async (shipment, boxes) => {
  const doc = await PDFDocument.create();
  const {regular, bold} = await fonts(doc);
  const pad = 10 * MM;
  const width = BOX_PAGE[0] - pad * 2;
  boxLabels(shipment, boxes).forEach(label => {
    const page = doc.addPage(BOX_PAGE);
    let y = BOX_PAGE[1] - pad;
    page.drawText(fit(bold, 12, label.marketplace, width), {x: pad, y: y - 12, size: 12, font: bold, color: BLACK});
    y -= 40;
    page.drawText(`VOLUME ${label.box}/${label.boxes}`, {x: pad, y: y - 24, size: 30, font: bold, color: BLACK});
    y -= 70;
    page.drawText(fit(bold, 14, `Envio ${label.code}`, width), {x: pad, y, size: 14, font: bold, color: BLACK});
    y -= 12;
    drawBarcode(page, label.scanCode || label.code, pad, y - 60, width, 56);
    if (label.scanCode) {
      page.drawText(label.scanCode, {x: pad, y: y - 69, size: 7, font: regular, color: GRAY});
    }
    y -= 80;
    page.drawText(fit(regular, 10, `Destino: ${label.destination}`, width), {x: pad, y, size: 10, font: regular, color: BLACK});
    y -= 16;
    page.drawText(`${label.products} produto(s) - ${label.units} unidade(s) no envio`, {x: pad, y, size: 10, font: regular, color: BLACK});
    y -= 16;
    page.drawText(`Envio interno ${label.shipmentId}`, {x: pad, y, size: 9, font: regular, color: GRAY});
  });

  return doc.save();
};

let printFrame = null;

export const canPrintDocuments = () =>
  Platform.OS === 'web' && typeof document !== 'undefined' && typeof URL?.createObjectURL === 'function';

/** Opens the browser print dialog for the PDF bytes (web). Falls back to a new tab when the frame cannot print. */
export const printPdf = bytes => {
  const url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
  if (printFrame) {
    printFrame.remove();
    printFrame = null;
  }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0'});
  frame.onload = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch {
      window.open(url, '_blank');
    }
  };
  frame.src = url;
  document.body.appendChild(frame);
  printFrame = frame;
};

/** Opens the browser print dialog for an HTML document (the courier term rendered by the contract model). */
export const printHtml = html => printPdfLike(new Blob([String(html || '')], {type: 'text/html'}));

const printPdfLike = blob => {
  const url = URL.createObjectURL(blob);
  if (printFrame) {
    printFrame.remove();
    printFrame = null;
  }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0'});
  frame.onload = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch {
      window.open(url, '_blank');
    }
  };
  frame.src = url;
  document.body.appendChild(frame);
  printFrame = frame;
};

/** Saves the PDF as a file (web): the printer dialog is not always what the user wants for labels. */
export const downloadPdf = (bytes, name) => {
  const url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
};
