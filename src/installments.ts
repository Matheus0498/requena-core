import Decimal from 'decimal.js';
import { Money, ZERO, toCents } from './money.js';

/**
 * Rateio EXATO em centavos de um total em N parcelas. Usa alvo cumulativo:
 * parcela_i = toCents(total * i / n) - jaAlocado. Garante Σ parcelas == total
 * exatamente (o resíduo dos centavos é absorvido pelo arredondamento cumulativo,
 * a última parcela fecha no alvo total), nenhuma parcela negativa.
 */
export function splitInstallments(total: Decimal.Value, n: number): Money[] {
  const t = toCents(total);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('O número de parcelas deve ser um inteiro positivo.');
  }
  const out: Money[] = [];
  let running = ZERO;
  for (let i = 1; i <= n; i++) {
    const cumulativeTarget = toCents(t.mul(i).div(n));
    out.push(cumulativeTarget.minus(running));
    running = cumulativeTarget;
  }
  return out;
}
