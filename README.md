# @requena/core

Regras de **domínio puras** do Requena (sem infra, 100% testável). Consumido pelo
`apps/api` (e futuramente web/mobile). **Dinheiro sempre em `Decimal`, nunca float.**

Módulos do MVP (financeiro — ver `docs/03` e `docs/07`):
- `money` — base (Decimal, centavos, BRL) ✅
- `commission` — comissão por plano (componentes por papel)
- `intermediation` — taxa de intermediação (1º aluguel) agente × imobiliária
- `consolidatedCharge` — boleto consolidado (aluguel + condomínio + encargos)
- `threeWaySplit` — split proprietário / condomínio (pass-through) / imobiliária
- `payout` — repasse (garantido por seguro)
- `mora` — multa + juros pro rata
- `reajuste` — IGP-M / IPCA

```bash
npm install
npm test
```
