import { describe, it, expect } from 'vitest';
import { money } from './money.js';
import { calcMora } from './mora.js';

describe('calcMora — mora (multa + juros por atraso)', () => {
  it('daysLate 0: sem mora, total == amount', () => {
    const r = calcMora({ amount: 1000, daysLate: 0 });
    expect(r.fine.toFixed(2)).toBe('0.00');
    expect(r.interest.toFixed(2)).toBe('0.00');
    expect(r.total.toFixed(2)).toBe('1000.00');
    expect(r.total.equals(r.amount)).toBe(true);
  });

  it('daysLate 30, defaults (2% + 1% a.m.): multa 20, juros 10, total 1030', () => {
    const r = calcMora({ amount: 1000, daysLate: 30 });
    expect(r.fine.toFixed(2)).toBe('20.00');
    expect(r.interest.toFixed(2)).toBe('10.00');
    expect(r.total.toFixed(2)).toBe('1030.00');
  });

  it('daysLate 15, defaults: multa 20, juros 5 (1% * 15/30), total 1025', () => {
    const r = calcMora({ amount: 1000, daysLate: 15 });
    expect(r.fine.toFixed(2)).toBe('20.00');
    expect(r.interest.toFixed(2)).toBe('5.00');
    expect(r.total.toFixed(2)).toBe('1025.00');
  });

  it('daysLate 10, defaults: juros 1000*0.01*10/30 = 3.3333 -> 3.33 (half-up), total 1023.33', () => {
    const r = calcMora({ amount: 1000, daysLate: 10 });
    expect(r.fine.toFixed(2)).toBe('20.00');
    expect(r.interest.toFixed(2)).toBe('3.33');
    expect(r.total.toFixed(2)).toBe('1023.33');
  });

  it('half-up no juros: caso que arredonda para cima', () => {
    // amount 100, daysLate 5: 100*0.01*5/30 = 0.16666... -> 0.17
    const r = calcMora({ amount: 100, daysLate: 5 });
    expect(r.interest.toFixed(2)).toBe('0.17');
  });

  it('half-up em empate exato (.xx5) no juros: arredonda PARA CIMA', () => {
    // amount 15, daysLate 1: 15 * 0.01 * 1/30 = 0.005 -> half-up -> 0.01.
    // Garante half-up (não banker's/half-even, que daria 0.00).
    const r = calcMora({ amount: 15, daysLate: 1 });
    expect(r.interest.toFixed(2)).toBe('0.01');
  });

  it('half-up em empate exato (.xx5) na multa: arredonda PARA CIMA', () => {
    // amount 1.25, finePercent 10 -> 0.125 -> half-up -> 0.13.
    const r = calcMora({ amount: 1.25, daysLate: 30, finePercent: 10 });
    expect(r.fine.toFixed(2)).toBe('0.13');
  });

  it('INVARIANTE: total == amount + fine + interest exatamente', () => {
    const casos = [
      { amount: 1000, daysLate: 10 },
      { amount: 1234.56, daysLate: 7 },
      { amount: 999.99, daysLate: 23 },
      { amount: 1800, daysLate: 1 },
      { amount: 250.5, daysLate: 100 },
      { amount: 15, daysLate: 1 },
      { amount: 1.25, daysLate: 30, finePercent: 10 },
      { amount: 0.01, daysLate: 1 },
    ];
    for (const c of casos) {
      const r = calcMora(c);
      const soma = r.amount.plus(r.fine).plus(r.interest);
      expect(r.total.equals(soma)).toBe(true);
      // e o valor reconstruído bate ao centavo
      expect(r.total.toFixed(2)).toBe(soma.toFixed(2));
      // cada componente tem no máximo 2 casas decimais (sem centavo fantasma)
      expect(r.fine.decimalPlaces()).toBeLessThanOrEqual(2);
      expect(r.interest.decimalPlaces()).toBeLessThanOrEqual(2);
      expect(r.total.decimalPlaces()).toBeLessThanOrEqual(2);
    }
  });

  it('base é arredondada a centavos ANTES do cálculo (amount com >2 casas)', () => {
    // amount 1234.567 -> base 1234.57 (half-up).
    const r = calcMora({ amount: 1234.567, daysLate: 30 });
    expect(r.amount.toFixed(2)).toBe('1234.57');
    // fine = 1234.57 * 2% = 24.6914 -> 24.69
    expect(r.fine.toFixed(2)).toBe('24.69');
    // juros = 1234.57 * 1% * 30/30 = 12.3457 -> 12.35
    expect(r.interest.toFixed(2)).toBe('12.35');
    expect(r.total.equals(r.amount.plus(r.fine).plus(r.interest))).toBe(true);
  });

  it('parametros custom: finePercent 10, interestMonthlyPercent 2', () => {
    // multa = 1000 * 10% = 100
    // juros = 1000 * 2% * 30/30 = 20
    const r = calcMora({
      amount: 1000,
      daysLate: 30,
      finePercent: 10,
      interestMonthlyPercent: 2,
    });
    expect(r.fine.toFixed(2)).toBe('100.00');
    expect(r.interest.toFixed(2)).toBe('20.00');
    expect(r.total.toFixed(2)).toBe('1120.00');
  });

  it('daysInMonth custom (ex.: 31 dias)', () => {
    // juros = 1000 * 1% * 31/31 = 10
    const r = calcMora({ amount: 1000, daysLate: 31, daysInMonth: 31 });
    expect(r.interest.toFixed(2)).toBe('10.00');
  });

  it('atraso pro rata > 1 mês: juros acumula linearmente', () => {
    // 1000 * 1% * 90/30 = 30
    const r = calcMora({ amount: 1000, daysLate: 90 });
    expect(r.fine.toFixed(2)).toBe('20.00');
    expect(r.interest.toFixed(2)).toBe('30.00');
    expect(r.total.toFixed(2)).toBe('1050.00');
  });

  it('finePercent 0 e interestMonthlyPercent 0: sem encargos mesmo com atraso', () => {
    const r = calcMora({
      amount: 1000,
      daysLate: 50,
      finePercent: 0,
      interestMonthlyPercent: 0,
    });
    expect(r.fine.toFixed(2)).toBe('0.00');
    expect(r.interest.toFixed(2)).toBe('0.00');
    expect(r.total.toFixed(2)).toBe('1000.00');
  });

  it('amount 0: tudo zero', () => {
    const r = calcMora({ amount: 0, daysLate: 30 });
    expect(r.fine.toFixed(2)).toBe('0.00');
    expect(r.interest.toFixed(2)).toBe('0.00');
    expect(r.total.toFixed(2)).toBe('0.00');
  });

  it('daysLate negativo lança erro', () => {
    expect(() => calcMora({ amount: 1000, daysLate: -1 })).toThrow();
  });

  it('daysLate não inteiro (5.5) lança erro', () => {
    expect(() => calcMora({ amount: 1000, daysLate: 5.5 })).toThrow();
  });

  it('daysLate NaN lança erro', () => {
    expect(() => calcMora({ amount: 1000, daysLate: NaN })).toThrow();
  });

  it('daysLate Infinity lança erro', () => {
    expect(() => calcMora({ amount: 1000, daysLate: Infinity })).toThrow();
  });

  it('amount negativo lança erro', () => {
    expect(() => calcMora({ amount: -1000, daysLate: 10 })).toThrow();
  });

  it('amount Infinity lança erro (não deve produzir total Infinity)', () => {
    expect(() => calcMora({ amount: Infinity, daysLate: 10 })).toThrow();
  });

  it('amount Infinity como Decimal lança erro', () => {
    expect(() => calcMora({ amount: money(Infinity), daysLate: 10 })).toThrow();
  });

  it('amount NaN lança erro', () => {
    expect(() => calcMora({ amount: NaN, daysLate: 10 })).toThrow();
  });

  it('amount string inválida lança erro (DecimalError)', () => {
    expect(() => calcMora({ amount: 'abc', daysLate: 10 })).toThrow();
  });

  it('finePercent negativo lança erro', () => {
    expect(() =>
      calcMora({ amount: 1000, daysLate: 10, finePercent: -2 }),
    ).toThrow();
  });

  it('finePercent Infinity lança erro', () => {
    expect(() =>
      calcMora({ amount: 1000, daysLate: 10, finePercent: Infinity }),
    ).toThrow();
  });

  it('interestMonthlyPercent negativo lança erro', () => {
    expect(() =>
      calcMora({ amount: 1000, daysLate: 10, interestMonthlyPercent: -1 }),
    ).toThrow();
  });

  it('interestMonthlyPercent Infinity lança erro', () => {
    expect(() =>
      calcMora({
        amount: 1000,
        daysLate: 10,
        interestMonthlyPercent: Infinity,
      }),
    ).toThrow();
  });

  it('daysInMonth <= 0 lança erro', () => {
    expect(() =>
      calcMora({ amount: 1000, daysLate: 10, daysInMonth: 0 }),
    ).toThrow();
  });

  it('daysInMonth não inteiro lança erro', () => {
    expect(() =>
      calcMora({ amount: 1000, daysLate: 10, daysInMonth: 30.5 }),
    ).toThrow();
  });

  it('resultado é Decimal (aceita Decimal.Value na entrada)', () => {
    const r = calcMora({ amount: money(1000), daysLate: 30 });
    expect(typeof r.total.toFixed).toBe('function');
    expect(typeof r.fine.plus).toBe('function');
    expect(typeof r.interest.mul).toBe('function');
    expect(r.total.constructor.name).toBe('Decimal');
  });

  it('NUNCA float: nenhum campo monetário do resultado é number', () => {
    const r = calcMora({ amount: 1234.56, daysLate: 7 });
    expect(typeof r.amount).not.toBe('number');
    expect(typeof r.fine).not.toBe('number');
    expect(typeof r.interest).not.toBe('number');
    expect(typeof r.total).not.toBe('number');
  });

  it('função pura: mesma entrada -> mesma saída, sem mutação', () => {
    const input = { amount: 1000, daysLate: 15 };
    const a = calcMora(input);
    const b = calcMora(input);
    expect(a.total.toFixed(2)).toBe(b.total.toFixed(2));
    expect(input.amount).toBe(1000);
    expect(input.daysLate).toBe(15);
  });
});
