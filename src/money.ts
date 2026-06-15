import Decimal from 'decimal.js';

/** Dinheiro = Decimal (nunca float). Tudo em BRL, 2 casas. */
export type Money = Decimal;

export const money = (v: Decimal.Value): Money => new Decimal(v);
export const ZERO: Money = new Decimal(0);

/** Arredonda para centavos (2 casas, half-up). */
export const toCents = (v: Decimal.Value): Money =>
  new Decimal(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Soma uma lista de valores. */
export const sum = (vals: Decimal.Value[]): Money =>
  vals.reduce<Money>((acc, v) => acc.plus(v), new Decimal(0));

/** Aplica um percentual (ex.: pct(2000, 10) = 200). */
export const pct = (base: Decimal.Value, percent: Decimal.Value): Money =>
  toCents(new Decimal(base).mul(new Decimal(percent)).div(100));

/** Formata em BRL: 1800 -> "R$ 1.800,00". */
export const reais = (m: Decimal.Value): string => {
  const fixed = new Decimal(m).toDecimalPlaces(2).toFixed(2);
  const [int, dec] = fixed.split('.');
  const intBr = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${intBr},${dec}`;
};
