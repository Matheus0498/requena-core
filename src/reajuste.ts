import Decimal from 'decimal.js';
import { type Money, money, toCents } from './money.js';

/** Índice de reajuste contratual (informativo). */
export type IndiceReajuste = 'IGPM' | 'IPCA' | 'INPC' | 'OUTRO';

export interface ReajusteInput {
  /** aluguel atual */
  rent: Decimal.Value;
  /** índice de reajuste em percentual acumulado (ex.: 4.5 = 4,5%) */
  indexPercent: Decimal.Value;
  /** identificação do índice (informativo) */
  index?: IndiceReajuste;
}

export interface ReajusteResult {
  rentBefore: Money;
  /**
   * Índice aplicado, em percentual acumulado, em PRECISÃO PLENA.
   * Não é dinheiro: não é arredondado para centavos (índices como IGP-M/IPCA
   * são publicados com mais de 2 casas, ex.: 12.345).
   */
  indexPercent: Decimal;
  index: IndiceReajuste;
  /** novo aluguel = rent * (1 + indexPercent/100) */
  rentAfter: Money;
  /** diferença = rentAfter - rentBefore */
  delta: Money;
}

/**
 * Reajuste anual de aluguel.
 *
 * Regra: novo aluguel = aluguel × (1 + índice/100).
 * O índice (IGP-M/IPCA/INPC/...) é informado em percentual acumulado e pode ser
 * negativo (deflação → aluguel cai). O cálculo é feito em precisão plena de
 * Decimal, arredondando apenas o valor monetário final (half-up).
 *
 * Invariantes:
 *  - rentAfter == rentBefore + delta (exatamente, em centavos).
 *  - rentAfter nunca negativo (lança erro se resultaria < 0).
 *  - rent negativo lança erro.
 *  - entradas não finitas (NaN/Infinity) lançam erro (nunca propaga NaN).
 *
 * Função pura, sem efeitos colaterais.
 */
export function calcReajuste(input: ReajusteInput): ReajusteResult {
  const rent = money(input.rent);
  // Rejeita NaN/Infinity ANTES de qualquer guarda de sinal: new Decimal(NaN)
  // não é "negative", então isNegative() sozinho deixaria NaN vazar no resultado.
  if (!rent.isFinite()) {
    throw new Error('reajuste: rent (aluguel) deve ser um número finito');
  }
  if (rent.isNegative()) {
    throw new Error('reajuste: rent (aluguel) não pode ser negativo');
  }

  const indexPercent = money(input.indexPercent);
  if (!indexPercent.isFinite()) {
    throw new Error('reajuste: indexPercent (índice) deve ser um número finito');
  }

  const index: IndiceReajuste = input.index ?? 'OUTRO';

  // rentBefore: o aluguel atual normalizado em centavos.
  const rentBefore = toCents(rent);

  // Cálculo em precisão plena; arredonda só no valor monetário final.
  const factor = new Decimal(1).plus(indexPercent.div(100));
  const rentAfter = toCents(rent.mul(factor));

  if (rentAfter.isNegative()) {
    throw new Error(
      'reajuste: rentAfter (novo aluguel) não pode ser negativo (índice muito negativo)',
    );
  }

  // delta derivado do par já arredondado garante rentAfter == rentBefore + delta.
  const delta = rentAfter.minus(rentBefore);

  return {
    rentBefore,
    // Índice em precisão plena: NÃO é dinheiro, não arredonda para centavos.
    indexPercent,
    index,
    rentAfter,
    delta,
  };
}