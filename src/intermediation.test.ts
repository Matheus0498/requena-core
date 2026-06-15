import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { calcIntermediation } from './intermediation.js';

describe('intermediation', () => {
  it('rent 2000, months default (1), agentPercent 70', () => {
    const r = calcIntermediation({ rent: 2000, agentPercent: 70 });
    expect(r.months).toBe(1);
    expect(r.totalFee.toString()).toBe('2000');
    expect(r.agentShare.toString()).toBe('1400');
    expect(r.agencyShare.toString()).toBe('600');
    expect(r.agentPercent.toString()).toBe('70');
    expect(r.agencyPercent.toString()).toBe('30');
  });

  it('rent 2000, months 2, agentPercent 70', () => {
    const r = calcIntermediation({ rent: 2000, months: 2, agentPercent: 70 });
    expect(r.totalFee.toString()).toBe('4000');
    expect(r.agentShare.toString()).toBe('2800');
    expect(r.agencyShare.toString()).toBe('1200');
  });

  it('invariante: agentShare + agencyShare == totalFee (residuo na imobiliaria) com rent 1999.99', () => {
    const r = calcIntermediation({ rent: '1999.99', agentPercent: 70 });
    expect(r.totalFee.toString()).toBe('1999.99');
    // 70% de 1999.99 = 1399.993 -> half-up = 1399.99
    expect(r.agentShare.toString()).toBe('1399.99');
    // residuo: 1999.99 - 1399.99 = 600.00
    expect(r.agencyShare.toString()).toBe('600');
    expect(r.agentShare.plus(r.agencyShare).equals(r.totalFee)).toBe(true);
  });

  it('invariante de soma exata para varios percentuais e valores quebrados', () => {
    const rents = ['1999.99', '1234.56', '0.01', '3333.33', '4999.95'];
    const percents = [0, 1, 7, 33.33, 50, 66.67, 70, 99, 100];
    for (const rent of rents) {
      for (const agentPercent of percents) {
        for (const months of [1, 2, 3]) {
          const r = calcIntermediation({ rent, months, agentPercent });
          expect(
            r.agentShare.plus(r.agencyShare).equals(r.totalFee),
            `falhou para rent=${rent} months=${months} pct=${agentPercent}`,
          ).toBe(true);
        }
      }
    }
  });

  it('agentPercent 100: agente leva tudo, imobiliaria zero', () => {
    const r = calcIntermediation({ rent: 2000, agentPercent: 100 });
    expect(r.agentShare.equals(r.totalFee)).toBe(true);
    expect(r.agencyShare.toString()).toBe('0');
    expect(r.agencyPercent.toString()).toBe('0');
  });

  it('agentPercent 0: agente zero, imobiliaria leva tudo', () => {
    const r = calcIntermediation({ rent: 2000, agentPercent: 0 });
    expect(r.agentShare.toString()).toBe('0');
    expect(r.agencyShare.equals(r.totalFee)).toBe(true);
    expect(r.agencyPercent.toString()).toBe('100');
  });

  it('agentPercent fora de [0,100] lanca erro', () => {
    expect(() => calcIntermediation({ rent: 2000, agentPercent: 120 })).toThrow();
    expect(() => calcIntermediation({ rent: 2000, agentPercent: -5 })).toThrow();
  });

  it('months invalido lanca erro', () => {
    expect(() => calcIntermediation({ rent: 2000, months: 0, agentPercent: 70 })).toThrow();
    expect(() => calcIntermediation({ rent: 2000, months: 1.5, agentPercent: 70 })).toThrow();
    expect(() => calcIntermediation({ rent: 2000, months: -1, agentPercent: 70 })).toThrow();
  });

  it('rent negativo lanca erro', () => {
    expect(() => calcIntermediation({ rent: -100, agentPercent: 70 })).toThrow();
  });

  it('resultado e Decimal', () => {
    const r = calcIntermediation({ rent: 2000, agentPercent: 70 });
    expect(r.totalFee).toBeInstanceOf(Decimal);
    expect(r.agentShare).toBeInstanceOf(Decimal);
    expect(r.agencyShare).toBeInstanceOf(Decimal);
    expect(r.agentPercent).toBeInstanceOf(Decimal);
    expect(r.agencyPercent).toBeInstanceOf(Decimal);
    expect(r.rent).toBeInstanceOf(Decimal);
  });

  it('rent 0 produz tudo zero', () => {
    const r = calcIntermediation({ rent: 0, agentPercent: 70 });
    expect(r.totalFee.toString()).toBe('0');
    expect(r.agentShare.toString()).toBe('0');
    expect(r.agencyShare.toString()).toBe('0');
  });

  // --- regressao: entradas nao finitas NUNCA podem produzir dinheiro corrompido ---

  it('agentPercent NaN lanca erro (nao pode vazar NaN para o dinheiro)', () => {
    expect(() => calcIntermediation({ rent: 2000, agentPercent: NaN as never })).toThrow();
  });

  it('agentPercent Infinity lanca erro', () => {
    expect(() => calcIntermediation({ rent: 2000, agentPercent: Infinity as never })).toThrow();
    expect(() => calcIntermediation({ rent: 2000, agentPercent: -Infinity as never })).toThrow();
  });

  it('rent NaN lanca erro (nao pode vazar NaN para o dinheiro)', () => {
    expect(() => calcIntermediation({ rent: NaN as never, agentPercent: 70 })).toThrow();
  });

  it('rent Infinity lanca erro', () => {
    expect(() => calcIntermediation({ rent: Infinity as never, agentPercent: 70 })).toThrow();
  });

  it('rent string invalida lanca erro (DecimalError)', () => {
    expect(() => calcIntermediation({ rent: 'abc', agentPercent: 70 })).toThrow();
  });

  it('agentPercent string invalida lanca erro (DecimalError)', () => {
    expect(() => calcIntermediation({ rent: 2000, agentPercent: 'xyz' })).toThrow();
  });

  it('nunca emite share NaO finito para qualquer entrada valida', () => {
    const r = calcIntermediation({ rent: '1234.56', months: 3, agentPercent: '33.33' });
    expect(r.totalFee.isFinite()).toBe(true);
    expect(r.agentShare.isFinite()).toBe(true);
    expect(r.agencyShare.isFinite()).toBe(true);
    expect(r.agentShare.plus(r.agencyShare).equals(r.totalFee)).toBe(true);
  });

  it('rent com 3 casas e arredondado half-up antes do split', () => {
    // 1000.005 -> half-up 2 casas -> 1000.01
    const r = calcIntermediation({ rent: '1000.005', agentPercent: 50 });
    expect(r.totalFee.toString()).toBe('1000.01');
    expect(r.agentShare.plus(r.agencyShare).equals(r.totalFee)).toBe(true);
  });

  it('shares nunca tem mais de 2 casas decimais', () => {
    const r = calcIntermediation({ rent: '999.99', months: 2, agentPercent: '66.67' });
    expect(r.agentShare.decimalPlaces()).toBeLessThanOrEqual(2);
    expect(r.agencyShare.decimalPlaces()).toBeLessThanOrEqual(2);
    expect(r.totalFee.decimalPlaces()).toBeLessThanOrEqual(2);
  });

  it('agentPercent decimal (ex.: 70.5) ainda respeita invariante de soma', () => {
    const r = calcIntermediation({ rent: '1999.99', agentPercent: '70.5' });
    expect(r.agentShare.plus(r.agencyShare).equals(r.totalFee)).toBe(true);
    expect(r.agencyPercent.toString()).toBe('29.5');
  });
});
