import Decimal from 'decimal.js';
import { type Money, ZERO, toCents, sum, pct } from './money.js';

/**
 * Mora (encargos por atraso de pagamento).
 *
 * Regra de negócio (Requena — docs/03 e 07):
 *   - multa: percentual fixo sobre o valor em atraso (default 2%).
 *   - juros: percentual ao mês, aplicado pro rata por dias de atraso
 *     (default 1% a.m., considerando 30 dias no mês).
 *
 * Função pura, dinheiro sempre Decimal, arredondamento half-up apenas no
 * final de cada componente (juros calculado em precisão plena de Decimal).
 */
export interface MoraInput {
  /** valor original em atraso */
  amount: Decimal.Value;
  /** dias de atraso (inteiro >= 0) */
  daysLate: number;
  /** multa percentual fixa (default 2) */
  finePercent?: Decimal.Value;
  /** juros ao mes percentual (default 1) aplicado pro rata por dia */
  interestMonthlyPercent?: Decimal.Value;
  /** dias considerados no mes para pro rata (default 30) */
  daysInMonth?: number;
}

export interface MoraResult {
  amount: Money;
  daysLate: number;
  /** multa = amount * finePercent/100 */
  fine: Money;
  /** juros = amount * (interestMonthlyPercent/100) * (daysLate/daysInMonth) */
  interest: Money;
  /** total = amount + fine + interest */
  total: Money;
}

/**
 * Valor monetário/percentual válido: finito (não NaN, não Infinity) e >= 0.
 * Rejeitar não-finitos é crítico num módulo financeiro — um Infinity/NaN que
 * passasse silenciosamente contaminaria o ledger inteiro.
 */
const isValidNonNegative = (v: Decimal.Value): boolean => {
  const d = new Decimal(v);
  return d.isFinite() && d.greaterThanOrEqualTo(0);
};

/** Calcula multa + juros de mora sobre um valor em atraso. */
export function calcMora(input: MoraInput): MoraResult {
  const {
    amount,
    daysLate,
    finePercent = 2,
    interestMonthlyPercent = 1,
    daysInMonth = 30,
  } = input;

  // ----- validações -----
  if (!Number.isInteger(daysLate) || daysLate < 0) {
    throw new Error(
      `calcMora: daysLate deve ser inteiro >= 0 (recebido: ${daysLate}).`,
    );
  }
  if (!Number.isInteger(daysInMonth) || daysInMonth <= 0) {
    throw new Error(
      `calcMora: daysInMonth deve ser inteiro > 0 (recebido: ${daysInMonth}).`,
    );
  }
  if (!isValidNonNegative(amount)) {
    throw new Error(
      `calcMora: amount deve ser um número finito >= 0 (recebido: ${amount}).`,
    );
  }
  if (!isValidNonNegative(finePercent)) {
    throw new Error(
      `calcMora: finePercent deve ser um número finito >= 0 (recebido: ${finePercent}).`,
    );
  }
  if (!isValidNonNegative(interestMonthlyPercent)) {
    throw new Error(
      `calcMora: interestMonthlyPercent deve ser um número finito >= 0 (recebido: ${interestMonthlyPercent}).`,
    );
  }

  const base = toCents(amount);

  // Sem mora antes/no vencimento: total == amount.
  if (daysLate === 0) {
    return {
      amount: base,
      daysLate,
      fine: ZERO,
      interest: ZERO,
      total: base,
    };
  }

  // multa fixa percentual sobre o valor.
  const fine = pct(base, finePercent);

  // juros pro rata: amount * (taxa/100) * (dias/diasNoMes).
  // Precisão plena de Decimal; arredonda a centavos apenas no final.
  const interest = toCents(
    base
      .mul(new Decimal(interestMonthlyPercent).div(100))
      .mul(new Decimal(daysLate).div(daysInMonth)),
  );

  // total = soma dos componentes já arredondados (cada um já em 2 casas),
  // logo o toCents externo é identidade e a invariante
  // total == amount + fine + interest vale ao centavo.
  const total = toCents(sum([base, fine, interest]));

  return {
    amount: base,
    daysLate,
    fine,
    interest,
    total,
  };
}
