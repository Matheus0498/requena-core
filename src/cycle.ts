import type Decimal from 'decimal.js';
import { type Money, toCents, ZERO } from './money.js';
import {
  calcConsolidatedCharge,
  type ConsolidatedChargeResult,
} from './consolidatedCharge.js';
import {
  calcThreeWaySplit,
  type ThreeWaySplitResult,
} from './threeWaySplit.js';
import { calcPayout, type PayoutResult } from './payout.js';
import {
  calcIntermediation,
  type IntermediationResult,
} from './intermediation.js';

/**
 * Entrada do ciclo mensal de locação.
 * Compõe os módulos do domínio: boleto consolidado + repasse + split (+ intermediação).
 */
export interface MonthlyCycleInput {
  rent: Decimal.Value;
  /** taxa de administração em % sobre o aluguel (ex.: 10) */
  adminPercent: Decimal.Value;
  /** condomínio do mês (variável); pode já incluir água+luz */
  condominio?: Decimal.Value;
  agua?: Decimal.Value;
  luz?: Decimal.Value;
  iptu?: Decimal.Value;
  seguro?: Decimal.Value;
  /** inquilino pagou o boleto? */
  tenantPaid: boolean;
  /** há seguro fiança ativo? (garante o repasse em inadimplência) */
  hasInsurance: boolean;
  /** na 1ª cobrança de uma locação nova: dados da taxa de intermediação */
  intermediacao?: { months?: number; agentPercent: Decimal.Value };
}

export interface MonthlyCycleResult {
  /** boleto consolidado emitido ao inquilino */
  charge: ConsolidatedChargeResult;
  /** total devido pelo inquilino (== charge.total) */
  totalDue: Money;
  /** repasse ao proprietário (ciente de inadimplência/seguro) */
  payout: PayoutResult;
  /** quanto o proprietário efetivamente recebe (== payout.payout) */
  ownerReceives: Money;
  /** distribuição dos 3 destinos quando há recebimento (pago OU garantido por seguro) */
  split: ThreeWaySplitResult;
  /** intermediação (presente só quando informada — 1ª cobrança de locação nova) */
  intermediacao?: IntermediationResult;
}

/**
 * Orquestra o ciclo mensal de locação:
 *  1. monta o boleto consolidado (aluguel + condomínio + encargos);
 *  2. calcula o repasse ao proprietário (garantido por seguro se inadimplente);
 *  3. separa os 3 destinos (proprietário / condomínio+encargos / imobiliária);
 *  4. na 1ª cobrança de locação nova, calcula a taxa de intermediação.
 *
 * Conservação de dinheiro (quando há recebimento):
 *   split.ownerShare + split.condoShare + split.agencyShare == totalDue.
 * O dinheiro só é distribuído quando o inquilino paga OU o seguro garante o repasse.
 */
export function runMonthlyCycle(input: MonthlyCycleInput): MonthlyCycleResult {
  const charge = calcConsolidatedCharge({
    rent: input.rent,
    condominio: input.condominio,
    agua: input.agua,
    luz: input.luz,
    iptu: input.iptu,
    seguro: input.seguro,
  });
  const totalDue = charge.total;

  const rentCents = toCents(input.rent);
  const condominioCents = toCents(input.condominio ?? ZERO);
  // pass-through = todo encargo não-aluguel e não-condomínio (água/luz/iptu/seguro):
  // não é receita da imobiliária nem repasse do proprietário.
  const passThrough = toCents(totalDue.minus(rentCents).minus(condominioCents));

  const payout = calcPayout({
    rent: input.rent,
    adminPercent: input.adminPercent,
    tenantPaid: input.tenantPaid,
    hasInsurance: input.hasInsurance,
  });

  // Distribui só quando há entrada de caixa: inquilino pagou OU seguro garantiu.
  const recebido = input.tenantPaid || payout.guaranteedByInsurance;
  const split = calcThreeWaySplit({
    totalPaid: recebido ? totalDue : ZERO,
    rent: recebido ? rentCents : ZERO,
    adminPercent: input.adminPercent,
    condominio: recebido ? condominioCents : ZERO,
    passThrough: recebido ? passThrough : ZERO,
  });

  const result: MonthlyCycleResult = {
    charge,
    totalDue,
    payout,
    ownerReceives: payout.payout,
    split,
  };

  if (input.intermediacao) {
    result.intermediacao = calcIntermediation({
      rent: input.rent,
      months: input.intermediacao.months,
      agentPercent: input.intermediacao.agentPercent,
    });
  }

  return result;
}
