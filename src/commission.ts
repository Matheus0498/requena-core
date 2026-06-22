import Decimal from 'decimal.js';
import { type Money, ZERO, toCents, pct } from './money.js';

/**
 * Comissao de venda por plano.
 *
 * A base de comissao = valor da venda * totalPercent/100.
 * A base e dividida entre papeis (componentes) por percentuais sobre a base.
 *
 * Override de gerente: a parte do GERENTE "sai" da parte da IMOBILIARIA.
 * Modela-se o componente IMOBILIARIA como o percentual BRUTO da imobiliaria
 * (que ja inclui a fatia do gerente). Na distribuicao, o GERENTE recebe sua
 * fatia e a IMOBILIARIA recebe o liquido (imobiliaria - gerente). A soma
 * IMOBILIARIA_liquida + GERENTE == IMOBILIARIA_bruta original. Por isso o
 * GERENTE NAO e somado de novo na verificacao de 100% (carve-out, nao adicional).
 *
 * Distribuicao de centavos: usa o metodo do "alvo cumulativo" (largest-remainder
 * estavel). Cada parte i recebe `toCents(base * %acumulado_ate_i) - jaPago`.
 * Isso garante:
 *  - soma das partes == alvo total distribuido (sem centavo perdido);
 *  - erro de arredondamento de cada parte limitado a +/- 1 centavo;
 *  - NENHUMA parte negativa quando os percentuais sao >= 0 (o bug de jogar todo
 *    o residuo na ultima parte podia produzir parte negativa).
 */

export type CommissionRole = 'IMOBILIARIA' | 'CAPTADOR' | 'VENDEDOR' | 'GERENTE';

export interface CommissionComponent {
  role: CommissionRole;
  /** percentual sobre a base de comissao (ex.: 30 = 30%) */
  percent: Decimal.Value;
}

export interface CommissionPlan {
  /** percentual total da comissao sobre o valor da venda (ex.: 6 = 6%) */
  totalPercent: Decimal.Value;
  /** componentes por papel; soma dos percent deve ser <= 100 */
  components: CommissionComponent[];
}

export interface CommissionInput {
  /** valor da venda do imovel */
  saleValue: Decimal.Value;
  plan: CommissionPlan;
  /**
   * Comissao total FIXA em R$ (negociada). Quando informada, substitui o calculo
   * por percentual (base = este valor); a divisao entre papeis continua por %.
   */
  fixedCommission?: Decimal.Value;
}

export interface CommissionShare {
  role: CommissionRole;
  /** percentual (liquido) aplicado sobre a base para este papel */
  percent: Money;
  /** valor em BRL */
  amount: Money;
}

export interface CommissionResult {
  saleValue: Money;
  /** base de comissao = saleValue * totalPercent/100 */
  commissionBase: Money;
  shares: CommissionShare[];
  /** soma de todos os amounts (== commissionBase quando soma percent == 100) */
  distributed: Money;
  /** parcela nao distribuida da base (quando soma percent < 100) */
  retained: Money;
}

const HUNDRED = new Decimal(100);

/** Garante que o valor e um Decimal finito (rejeita NaN / Infinity). */
function finiteDecimal(v: Decimal.Value, label: string): Decimal {
  const d = new Decimal(v);
  if (!d.isFinite()) {
    throw new Error(`${label} deve ser um numero finito`);
  }
  return d;
}

/**
 * Calcula a comissao de venda e sua distribuicao por papel.
 *
 * Invariantes (todas com teste):
 *  - dinheiro sempre Decimal (nunca float);
 *  - soma das partes == parcela alocada da base, sem centavo perdido;
 *  - distributed + retained == commissionBase exatamente;
 *  - nenhuma parte (amount) negativa;
 *  - funcao pura, sem efeito colateral.
 */
export function calcCommission(input: CommissionInput): CommissionResult {
  const saleValue = toCents(finiteDecimal(input.saleValue, 'saleValue'));
  const totalPercent = finiteDecimal(input.plan.totalPercent, 'totalPercent');
  const components = input.plan.components ?? [];

  // --- validacoes de entrada -------------------------------------------------
  if (saleValue.isNegative()) {
    throw new Error('saleValue nao pode ser negativo');
  }
  if (totalPercent.isNegative()) {
    throw new Error('totalPercent nao pode ser negativo');
  }
  for (const c of components) {
    const p = finiteDecimal(c.percent, `percent do papel ${c.role}`);
    if (p.isNegative()) {
      throw new Error(`percent do papel ${c.role} nao pode ser negativo`);
    }
  }

  // override de gerente: a parte do GERENTE sai da parte da IMOBILIARIA.
  // Logo, o percentual BRUTO da imobiliaria ja inclui a fatia do gerente; este
  // NAO e somado de novo na verificacao de 100% (e carve-out, nao adicional).
  const imobiliariaPercent = components
    .filter((c) => c.role === 'IMOBILIARIA')
    .reduce<Decimal>((acc, c) => acc.plus(new Decimal(c.percent)), new Decimal(0));
  const gerentePercent = components
    .filter((c) => c.role === 'GERENTE')
    .reduce<Decimal>((acc, c) => acc.plus(new Decimal(c.percent)), new Decimal(0));
  if (gerentePercent.greaterThan(imobiliariaPercent)) {
    throw new Error(
      `override de gerente (${gerentePercent.toString()}%) excede a parte da ` +
        `imobiliaria (${imobiliariaPercent.toString()}%)`,
    );
  }

  // soma EFETIVA dos percentuais (gerente ja descontado da imobiliaria) <= 100
  const sumPercent = components.reduce<Decimal>((acc, c) => {
    if (c.role === 'GERENTE') return acc; // ja contido no bruto da imobiliaria
    return acc.plus(new Decimal(c.percent));
  }, new Decimal(0));
  if (sumPercent.greaterThan(HUNDRED)) {
    throw new Error(
      `soma dos componentes (${sumPercent.toString()}%) excede 100%`,
    );
  }

  // --- base de comissao ------------------------------------------------------
  // Comissao fixa (R$) negociada substitui o calculo por percentual.
  let commissionBase: Money;
  if (input.fixedCommission != null) {
    const fixed = toCents(finiteDecimal(input.fixedCommission, 'fixedCommission'));
    if (fixed.isNegative()) throw new Error('fixedCommission nao pode ser negativo');
    commissionBase = fixed;
  } else {
    commissionBase = pct(saleValue, totalPercent);
  }

  // --- percentuais liquidos por papel ---------------------------------------
  // A IMOBILIARIA recebe seu percentual liquido (bruto - gerente); o GERENTE
  // recebe sua fatia. O carve-out do gerente deve ser aplicado UMA UNICA VEZ
  // sobre o agregado da imobiliaria (bug anterior: subtraia gerentePercent de
  // CADA componente IMOBILIARIA, descontando em dobro quando havia mais de um).
  let imobCarveRemaining = gerentePercent;
  const effective: { role: CommissionRole; percent: Decimal }[] = components.map(
    (c) => {
      const raw = new Decimal(c.percent);
      if (c.role === 'IMOBILIARIA' && imobCarveRemaining.greaterThan(0)) {
        const cut = Decimal.min(raw, imobCarveRemaining);
        imobCarveRemaining = imobCarveRemaining.minus(cut);
        return { role: c.role, percent: raw.minus(cut) };
      }
      return { role: c.role, percent: raw };
    },
  );

  // --- distribuicao em centavos (alvo cumulativo) ---------------------------
  // Para cada parte i: amount_i = toCents(base * %acumulado_ate_i / 100) - jaPago.
  // O ultimo amount fecha exatamente com o alvo total alocado, e nenhuma parte
  // fica negativa (os percentuais sao >= 0, logo o alvo cumulativo e monotono).
  const shares: CommissionShare[] = [];
  let cumulativePercent = ZERO;
  let running = ZERO;
  for (const e of effective) {
    cumulativePercent = cumulativePercent.plus(e.percent);
    const cumulativeTarget = pct(commissionBase, cumulativePercent);
    const amount = cumulativeTarget.minus(running);
    running = cumulativeTarget;
    shares.push({
      role: e.role,
      percent: toCents(e.percent),
      amount,
    });
  }

  const distributed = shares.reduce<Money>(
    (acc, s) => acc.plus(s.amount),
    ZERO,
  );

  // --- retido (parcela nao alocada da base) ----------------------------------
  // distributed + retained == commissionBase por construcao.
  let retained = toCents(commissionBase.minus(distributed));
  if (retained.isNegative()) {
    // proteção: nunca negativo (não deve ocorrer pois soma efetiva <= 100)
    retained = ZERO;
  }

  return {
    saleValue,
    commissionBase,
    shares,
    distributed,
    retained,
  };
}
