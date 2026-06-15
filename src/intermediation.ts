import Decimal from 'decimal.js';
import { type Money, money, toCents, pct } from './money.js';

/**
 * Taxa de intermediacao locaticia ("primeiro aluguel").
 *
 * Cobrada na assinatura do contrato de locacao: equivale a `months` alugueis
 * (default 1) e e dividida entre o agente (corretor) e a imobiliaria.
 */
export interface IntermediationInput {
  /** valor de um aluguel mensal */
  rent: Decimal.Value;
  /** quantidade de alugueis que compoem a taxa (default 1) */
  months?: number;
  /** percentual do agente sobre a taxa total (ex.: 70 = 70%); imobiliaria fica com o resto */
  agentPercent: Decimal.Value;
}

export interface IntermediationResult {
  rent: Money;
  months: number;
  /** taxa total = rent * months */
  totalFee: Money;
  agentPercent: Money;
  agencyPercent: Money; // 100 - agentPercent
  agentShare: Money;
  agencyShare: Money;
}

/**
 * Calcula a taxa de intermediacao e a divide entre agente e imobiliaria.
 *
 * Invariante: agentShare + agencyShare == totalFee (sem centavo perdido).
 * O residuo de arredondamento fica sempre com a imobiliaria (agencyShare).
 */
export function calcIntermediation(input: IntermediationInput): IntermediationResult {
  const months = input.months ?? 1;

  if (!Number.isInteger(months) || months < 1) {
    throw new Error(`months deve ser inteiro >= 1, recebido: ${input.months}`);
  }

  const rent = toCents(input.rent);
  if (!rent.isFinite()) {
    throw new Error(`rent deve ser um numero finito, recebido: ${String(input.rent)}`);
  }
  if (rent.isNegative()) {
    throw new Error(`rent nao pode ser negativo, recebido: ${rent.toString()}`);
  }

  const agentPercent = money(input.agentPercent);
  if (!agentPercent.isFinite()) {
    throw new Error(
      `agentPercent deve ser um numero finito, recebido: ${String(input.agentPercent)}`,
    );
  }
  if (agentPercent.lessThan(0) || agentPercent.greaterThan(100)) {
    throw new Error(`agentPercent deve estar em [0,100], recebido: ${agentPercent.toString()}`);
  }

  const agencyPercent = money(100).minus(agentPercent);

  const totalFee = toCents(rent.mul(months));
  const agentShare = pct(totalFee, agentPercent);
  // residuo na imobiliaria para garantir soma exata
  const agencyShare = toCents(totalFee.minus(agentShare));

  return {
    rent,
    months,
    totalFee,
    agentPercent,
    agencyPercent,
    agentShare,
    agencyShare,
  };
}
