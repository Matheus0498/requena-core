import Decimal from 'decimal.js';
import { type Money, toCents, ZERO } from './money.js';
import { splitInstallments } from './installments.js';

/**
 * Cronograma de financiamento com juros: PRICE (parcela fixa) ou SAC
 * (amortização constante). Função PURA — não toca infra, só Decimal.
 *
 * Convenções:
 *  - principal em REAIS (Decimal de 2 casas; mesmo "centavos" do resto do core);
 *  - a taxa pode vir AO ANO (annualRatePercent) ou AO MÊS (monthlyRatePercent);
 *    a taxa ao ano é convertida para a EFETIVA mensal: (1+i_a)^(1/12) − 1;
 *  - taxa 0 (ou ausente) → cai no rateio simples (splitInstallments), sem juros;
 *  - resíduo de arredondamento é absorvido na ÚLTIMA parcela, garantindo
 *    Σ(amortizacao) == principal e Σ(valorParcela) == principal + Σ(juros).
 */

export type AmortizationSystem = 'PRICE' | 'SAC' | 'NENHUM';

export interface AmortizationLine {
  /** número da parcela (1..n). */
  numero: number;
  /** offset em meses a partir da âncora (1 = primeiro vencimento mensal). */
  vencimentoOffsetMeses: number;
  /** valor da parcela (amortização + juros) em reais. */
  valorParcela: Money;
  /** juros do período em reais. */
  juros: Money;
  /** amortização do principal no período em reais. */
  amortizacao: Money;
  /** saldo devedor após esta parcela em reais. */
  saldo: Money;
}

export interface AmortizationInput {
  /** principal financiado (reais). */
  principal: Decimal.Value;
  /** número de parcelas (inteiro positivo). */
  months: number;
  /** sistema de amortização. NENHUM = rateio simples sem juros. */
  system?: AmortizationSystem;
  /** taxa de juros AO ANO em % (ex.: 12 = 12% a.a.). */
  annualRatePercent?: Decimal.Value;
  /** taxa de juros AO MÊS em % (tem precedência sobre a anual quando informada). */
  monthlyRatePercent?: Decimal.Value;
}

export interface AmortizationSchedule {
  system: AmortizationSystem;
  /** taxa mensal efetiva usada (decimal, ex.: 0.01 = 1% a.m.). */
  monthlyRate: Money;
  principal: Money;
  totalJuros: Money;
  totalPago: Money;
  lines: AmortizationLine[];
}

/** Taxa mensal efetiva (decimal) a partir das taxas de entrada. */
function resolveMonthlyRate(input: AmortizationInput): Decimal {
  if (input.monthlyRatePercent != null) {
    const m = new Decimal(input.monthlyRatePercent);
    if (!m.isFinite() || m.lessThan(0)) {
      throw new Error('monthlyRatePercent deve ser >= 0 e finito');
    }
    return m.div(100);
  }
  if (input.annualRatePercent != null) {
    const a = new Decimal(input.annualRatePercent);
    if (!a.isFinite() || a.lessThan(0)) {
      throw new Error('annualRatePercent deve ser >= 0 e finito');
    }
    if (a.isZero()) return new Decimal(0);
    // efetiva mensal: (1 + i_a)^(1/12) − 1
    return new Decimal(1)
      .plus(a.div(100))
      .pow(new Decimal(1).div(12))
      .minus(1);
  }
  return new Decimal(0);
}

/**
 * Gera o cronograma. Quando system=NENHUM ou taxa=0, delega a splitInstallments
 * (juros zero, parcelas iguais com resíduo na última) — preservando exatamente
 * o comportamento atual da venda parcelada sem juros.
 */
export function buildAmortizationSchedule(
  input: AmortizationInput,
): AmortizationSchedule {
  const principal = toCents(input.principal);
  const n = input.months;
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('O número de parcelas deve ser um inteiro positivo.');
  }
  if (!principal.isFinite() || principal.lessThan(0)) {
    throw new Error('principal deve ser >= 0 e finito');
  }
  const system: AmortizationSystem = input.system ?? 'NENHUM';
  const monthlyRate = resolveMonthlyRate(input);

  // Sem juros (ou sistema NENHUM): rateio simples, juros zero por parcela.
  if (system === 'NENHUM' || monthlyRate.isZero()) {
    const parts = splitInstallments(principal, n);
    let saldo = principal;
    const lines: AmortizationLine[] = parts.map((amount, i) => {
      saldo = toCents(saldo.minus(amount));
      return {
        numero: i + 1,
        vencimentoOffsetMeses: i + 1,
        valorParcela: amount,
        juros: ZERO,
        amortizacao: amount,
        saldo,
      };
    });
    return {
      system,
      monthlyRate: ZERO,
      principal,
      totalJuros: ZERO,
      totalPago: principal,
      lines,
    };
  }

  const lines: AmortizationLine[] =
    system === 'PRICE'
      ? buildPrice(principal, n, monthlyRate)
      : buildSac(principal, n, monthlyRate);

  let totalJuros = ZERO;
  let totalPago = ZERO;
  for (const l of lines) {
    totalJuros = toCents(totalJuros.plus(l.juros));
    totalPago = toCents(totalPago.plus(l.valorParcela));
  }
  return { system, monthlyRate, principal, totalJuros, totalPago, lines };
}

/** PRICE: parcela (PMT) fixa; juros decrescem, amortização cresce. */
function buildPrice(
  principal: Decimal,
  n: number,
  i: Decimal,
): AmortizationLine[] {
  // PMT = P * i / (1 − (1+i)^-n)
  const factor = new Decimal(1).plus(i).pow(-n); // (1+i)^-n
  const pmt = toCents(principal.mul(i).div(new Decimal(1).minus(factor)));

  const lines: AmortizationLine[] = [];
  let saldo = principal;
  for (let k = 1; k <= n; k++) {
    const juros = toCents(saldo.mul(i));
    let amort: Decimal;
    let parcela: Decimal;
    if (k === n) {
      // última: amortiza o saldo remanescente integralmente (absorve resíduo);
      // a parcela final = saldo + juros do período.
      amort = toCents(saldo);
      parcela = toCents(amort.plus(juros));
    } else {
      amort = toCents(pmt.minus(juros));
      parcela = pmt;
    }
    saldo = toCents(saldo.minus(amort));
    lines.push({
      numero: k,
      vencimentoOffsetMeses: k,
      valorParcela: parcela,
      juros,
      amortizacao: amort,
      saldo,
    });
  }
  return lines;
}

/** SAC: amortização constante; juros e parcela decrescem. */
function buildSac(
  principal: Decimal,
  n: number,
  i: Decimal,
): AmortizationLine[] {
  // amortização base por rateio exato em centavos (resíduo na última via split).
  const amorts = splitInstallments(principal, n);
  const lines: AmortizationLine[] = [];
  let saldo = principal;
  for (let k = 1; k <= n; k++) {
    const juros = toCents(saldo.mul(i));
    const amort = amorts[k - 1];
    const parcela = toCents(amort.plus(juros));
    saldo = toCents(saldo.minus(amort));
    lines.push({
      numero: k,
      vencimentoOffsetMeses: k,
      valorParcela: parcela,
      juros,
      amortizacao: amort,
      saldo,
    });
  }
  return lines;
}
