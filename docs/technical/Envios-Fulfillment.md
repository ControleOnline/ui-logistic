# Envios para fulfillment (ui-logistic#59)

Tela do gerente para acompanhar e registrar os envios da empresa aos depósitos de fulfillment dos marketplaces.

- Rotas (`src/react/router/routes.js`): `FulfillmentShipmentsPage` (`fulfillment/shipments`), `FulfillmentShipmentFormPage` (`fulfillment/shipments/new`) e `FulfillmentShipmentDetailPage` (`fulfillment/shipments/detail?id=`). O item de menu do gerente é cadastro (menu do tema/admin) apontando para `FulfillmentShipmentsPage`.
- Abas: **Em andamento** (criado, em preparação, em trânsito, aguardando recebimento), **Processados** (recebido, recebido com divergência, cancelado) e **Histórico** (recebimentos que o Mercado Livre já registrou no Full, lidos das operações de estoque, 60 dias por vez).
- Filtro por marketplace: Mercado Livre Full tem dados; Amazon FBA, Magalu e Shopee aparecem como "em breve" e não mostram nada até existir a integração.
- Novo envio: parte da sugestão de reposição do ML (casada com os produtos por SKU), permite buscar outros produtos e ajustar quantidades; o envio é registrado como transferência de estoque (ver `api-platform-integration/docs/technical/fulfillment-shipments.md`).
- Documentação impressa (PDF gerado no navegador com `pdf-lib`, `pages/fulfillment/documents.js`): lista de conferência/romaneio (produto, SKU, código ML/inventory_id, quantidade, campo de conferência), etiquetas de produto (A4 3x8, código de barras Code 128 do `inventory_id` ou SKU, uma por unidade, máx. 1000) e etiquetas de volume 10x15 cm (nº do envio, volume i/n, destino, totais).
- O ML não tem API para criar ou agendar o envio de reposição: o agendamento e as etiquetas oficiais do ML (código de barras do produto, etiqueta do volume com o número do envio) são feitos no painel do ML; o número do envio é informado depois no detalhe do envio.
- Recebimento: informe as quantidades recebidas (em branco = tudo); se diferirem, o envio fica "recebido com divergência" e mostra as diferenças.

Puro e testado: `src/shared/fulfillmentShipments.js` e `src/shared/fulfillmentLabels.js` (`src/tests/react/utils/fulfillmentShipments.test.js`, `fulfillmentDocuments.test.js`).
