## Ponto de entrada

- A documentação funcional e de regras deste módulo vive na wiki do próprio repositório e na wiki principal do app.
- Regras transversais de qualidade, modularização e limites de componente vivem em `https://github.com/ControleOnline/agents-brain-community/blob/master/skills/shared/code-quality.md`.
- Quando houver detalhe específico de implementação, prefira comentar no código em inglês perto da regra.
- Este arquivo deve ficar curto e servir apenas como ponte para as fontes oficiais.

## Documentação versionada

| Página | Destino |
| --- | --- |
| Recebíveis do motoboy / Pagamentos a motoboys | `docs/technical/Recebiveis-Motoboy-e-Pagamentos.md` |
| Envios para fulfillment (ML Full e outros marketplaces) | `docs/technical/Envios-Fulfillment.md` |

## Documentação (navegação humana)

| Categoria | Destino |
| --- | --- |
| Home do módulo | https://github.com/ControleOnline/ui-logistic/wiki |
| Home do app | https://github.com/ControleOnline/app-community/wiki |

### Por categoria — Fluxos de negócio / gates

| Página | O que documenta |
| --- | --- |
| [Own Delivery Handoff](https://github.com/ControleOnline/ui-logistic/wiki/Own-Delivery-Handoff) | Gate Ready → entrega nossa → ON DELIVERY → cobrança na entrega (`fluxo: logistica-entrega`, flowchart id=1, app-community#610) |
| [CT-e — Detalhe e PDF](https://github.com/ControleOnline/ui-logistic/wiki/CT-e-Detalhe-e-PDF) | Aba CTE: PDF (DACTE) + detalhe read-only `/cte/detail` (ui-logistic#34) |

### Módulos relacionados

| Módulo | Entrada |
| --- | --- |
| app-community (hub E2E) | https://github.com/ControleOnline/app-community/wiki/Flowchart-1-Venda-Producao-E2E-Smokes |
| Smoke Test Flows | https://github.com/ControleOnline/app-community/wiki/Smoke-Test-Flows |
| ui-orders | https://github.com/ControleOnline/ui-orders/wiki |
| ui-ppc | https://github.com/ControleOnline/ui-ppc/wiki |
