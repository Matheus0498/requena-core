import Decimal from 'decimal.js';
import { type Money, money, toCents, ZERO, pct } from './money.js';

/**
 * Repasse ao proprietario (Payout).
 *
 * Repasse = aluguel - taxa de administracao.
 *
 * Regra de seguro fianca: havendo apolice ativa, em caso de inadimplencia
 * do inquilino o repasse ao proprietario e GARANTIDO (mesmo valor, no prazo)
 * pelo seguro. Sem seguro, a imobiliaria NAO adianta capital proprio:
 * o repasse e zero ate a regularizacao.
 */
export interface PayoutInput {
  rent: Decimal.Value;
  /** taxa de administracao em percentual sobre o aluguel (ex.: 10) */
  adminPercent: Decimal.Value;
  /** inquilino pagou? se false e nao ha seguro, repasse = 0 */
  tenantPaid: boolean;
  /** ha apolice de seguro fianca ativa? */
  hasInsurance: boolean;
}

export interface PayoutResult {
  rent: Money;
  adminFee: Money;
  /** valor liquido repassado ao proprietario */
  payout: Money;
  /** true se o repasse foi garantido pelo seguro fianca em caso de inadimplencia */
  guaranteedByInsurance: boolean;
}

export function calcPayout(input: PayoutInput): PayoutResult {
  // Normaliza a entrada para centavos (half-up) ANTES de qualquer calculo.
  // Sem isso um aluguel com fracao de centavo (ex.: 1799.999) vaza valores
  // nao-monetarios para o resultado (rent/payout com 3+ casas).
  const rawRent = money(input.rent);
  const rawAdminPercent = money(input.adminPercent);

  if (!rawRent.isFinite()) {
    throw new Error('rent deve ser um numero finito');
  }
  if (!rawAdminPercent.isFinite()) {
    throw new Error('adminPercent deve ser um numero finito');
  }
  if (rawRent.isNegative()) {
    throw new Error('rent nao pode ser negativo');
  }
  if (rawAdminPercent.lessThan(0) || rawAdminPercent.greaterThan(100)) {
    throw new Error('adminPercent deve estar em [0, 100]');
  }

  const rent = toCents(rawRent);
  const adminFee = pct(rent, rawAdminPercent);

  // Invariante de seguranca: a taxa nunca pode exceder o aluguel.
  if (adminFee.greaterThan(rent)) {
    throw new Error('adminFee nao pode ser maior que rent');
  }

  // Ha repasse quando o inquilino pagou OU quando existe seguro fianca ativo.
  const hasPayout = input.tenantPaid || input.hasInsurance;
  // Garantido pelo seguro: somente quando houve inadimplencia coberta por apolice.
  const guaranteedByInsurance = !input.tenantPaid && input.hasInsurance;

  // Residuo de arredondamento (se houver) fica no repasse, garantindo a
  // invariante payout + adminFee == rent sem centavo perdido.
  const payout = hasPayout ? toCents(rent.minus(adminFee)) : ZERO;

  return {
    rent,
    adminFee,
    payout,
    guaranteedByInsurance,
  };
}
