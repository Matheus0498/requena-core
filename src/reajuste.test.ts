import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { toCents } from './money.js';
import { calcReajuste } from './reajuste.js';

describe('reajuste', () => {
  it('rent 1800, indexPercent 4.5 (IGPM): rentAfter 1881, delta 81', () => {
    const r = calcReajuste({ rent: 1800, indexPercent: 4.5, index: 'IGPM' });
    expect(r.rentBefore.toString()).toBe('1800');
    expect(r.rentAfter.toString()).toBe('1881');
    expect(r.delta.toString()).toBe('81');
    expect(r.index).toBe('IGPM');
  });

  it('rent 2000, indexPercent 10: rentAfter 2200, delta 200', () => {
    const r = calcReajuste({ rent: 2000, indexPercent: 10 });
    expect(r.rentAfter.toString()).toBe('2200');
    expect(r.delta.toString()).toBe('200');
  });

  it('rent 1234.56, indexPercent 3.33: rentAfter == toCents(1234.56*1.0333)', () => {
    const r = calcReajuste({ rent: 1234.56, indexPercent: 3.33 });
    const esperado = toCents(new Decimal('1234.56').mul('1.0333'));
    expect(r.rentAfter.equals(esperado)).toBe(true);
    // delta consistente com o par arredondado
    expect(r.delta.equals(r.rentAfter.minus(r.rentBefore))).toBe(true);
  });

  it('indexPercent 0: rentAfter == rentBefore, delta 0', () => {
    const r = calcReajuste({ rent: 1800, indexPercent: 0 });
    expect(r.rentAfter.equals(r.rentBefore)).toBe(true);
    expect(r.delta.isZero()).toBe(true);
  });

  it('indexPercent negativo (-2, deflação): rentAfter < rentBefore, delta negativo', () => {
    const r = calcReajuste({ rent: 2000, indexPercent: -2 });
    expect(r.rentAfter.lessThan(r.rentBefore)).toBe(true);
    expect(r.delta.isNegative()).toBe(true);
    expect(r.rentAfter.toString()).toBe('1960');
    expect(r.delta.toString()).toBe('-40');
  });

  it('INVARIANTE: rentAfter == rentBefore + delta exatamente', () => {
    const casos = [
      { rent: 1800, indexPercent: 4.5 },
      { rent: 1234.56, indexPercent: 3.33 },
      { rent: 999.99, indexPercent: 7.77 },
      { rent: 2000, indexPercent: -2 },
      { rent: 0, indexPercent: 10 },
      { rent: 5432.1, indexPercent: 0.01 },
    ];
    for (const c of casos) {
      const r = calcReajuste(c);
      expect(r.rentBefore.plus(r.delta).equals(r.rentAfter)).toBe(true);
    }
  });

  it('rent negativo lança erro', () => {
    expect(() => calcReajuste({ rent: -100, indexPercent: 5 })).toThrow();
  });

  it('rentAfter que resultaria negativo lança erro (índice < -100%)', () => {
    expect(() => calcReajuste({ rent: 1000, indexPercent: -150 })).toThrow();
  });

  it('rentAfter nunca negativo: índice exatamente -100% zera o aluguel', () => {
    const r = calcReajuste({ rent: 1000, indexPercent: -100 });
    expect(r.rentAfter.isZero()).toBe(true);
    expect(r.delta.toString()).toBe('-1000');
  });

  it('index default OUTRO quando não informado', () => {
    const r = calcReajuste({ rent: 1800, indexPercent: 4.5 });
    expect(r.index).toBe('OUTRO');
  });

  it('aceita índice IPCA e INPC', () => {
    expect(calcReajuste({ rent: 1000, indexPercent: 3, index: 'IPCA' }).index).toBe('IPCA');
    expect(calcReajuste({ rent: 1000, indexPercent: 3, index: 'INPC' }).index).toBe('INPC');
  });

  it('resultado é Decimal (Money)', () => {
    const r = calcReajuste({ rent: 1800, indexPercent: 4.5 });
    expect(Decimal.isDecimal(r.rentBefore)).toBe(true);
    expect(Decimal.isDecimal(r.rentAfter)).toBe(true);
    expect(Decimal.isDecimal(r.delta)).toBe(true);
    expect(Decimal.isDecimal(r.indexPercent)).toBe(true);
  });

  it('aceita strings e Decimal como entrada (precisão plena)', () => {
    const r = calcReajuste({ rent: '1234.56', indexPercent: new Decimal('3.33') });
    expect(r.rentAfter.equals(toCents(new Decimal('1234.56').mul('1.0333')))).toBe(true);
  });

  it('função pura: não muta a entrada', () => {
    const input = { rent: new Decimal('1800'), indexPercent: new Decimal('4.5') };
    const snapRent = input.rent.toString();
    const snapIdx = input.indexPercent.toString();
    calcReajuste(input);
    expect(input.rent.toString()).toBe(snapRent);
    expect(input.indexPercent.toString()).toBe(snapIdx);
  });

  it('arredondamento half-up apenas no final (não acumula erro float)', () => {
    // 100 * (1 + 12.345/100) = 112.345 -> half-up -> 112.35
    const r = calcReajuste({ rent: 100, indexPercent: 12.345 });
    expect(r.rentAfter.toString()).toBe('112.35');
    expect(r.delta.toString()).toBe('12.35');
  });

  // --- Testes adicionais do revisor adversarial ---

  it('FURO 1: rent NaN lança erro (nunca propaga NaN no resultado)', () => {
    expect(() => calcReajuste({ rent: NaN, indexPercent: 5 })).toThrow();
  });

  it('FURO 1: rent string inválida lança erro', () => {
    expect(() => calcReajuste({ rent: 'abc', indexPercent: 5 })).toThrow();
  });

  it('FURO 1: rent Infinity lança erro', () => {
    expect(() => calcReajuste({ rent: Infinity, indexPercent: 5 })).toThrow();
  });

  it('FURO 1: indexPercent NaN lança erro', () => {
    expect(() => calcReajuste({ rent: 1000, indexPercent: NaN })).toThrow();
  });

  it('FURO 1: indexPercent Infinity lança erro', () => {
    expect(() => calcReajuste({ rent: 1000, indexPercent: Infinity })).toThrow();
  });

  it('FURO 2: indexPercent de saída preserva precisão plena (não arredonda para centavos)', () => {
    // Índices reais (IGP-M/IPCA) têm mais de 2 casas. Antes era arredondado
    // para 4.56 (half-up), corrompendo o índice efetivamente aplicado.
    const r = calcReajuste({ rent: 1000, indexPercent: 4.555, index: 'IGPM' });
    expect(r.indexPercent.toString()).toBe('4.555');
    // e o rentAfter usa o índice pleno: 1000 * 1.04555 = 1045.55 (half-up)
    expect(r.rentAfter.toString()).toBe('1045.55');
  });

  it('FURO 2: indexPercent de saída com 3 casas (12.345) é preservado', () => {
    const r = calcReajuste({ rent: 100, indexPercent: 12.345 });
    expect(r.indexPercent.toString()).toBe('12.345');
  });

  it('FURO 2: indexPercent negativo com decimais é preservado', () => {
    const r = calcReajuste({ rent: 2000, indexPercent: -1.234 });
    expect(r.indexPercent.toString()).toBe('-1.234');
  });

  it('rent zero com índice positivo: tudo zero', () => {
    const r = calcReajuste({ rent: 0, indexPercent: 10 });
    expect(r.rentBefore.isZero()).toBe(true);
    expect(r.rentAfter.isZero()).toBe(true);
    expect(r.delta.isZero()).toBe(true);
  });

  it('precisão plena: índice 0.005 sobre 100 = 100.005 -> half-up 100.01', () => {
    const r = calcReajuste({ rent: 100, indexPercent: 0.005 });
    expect(r.rentAfter.toString()).toBe('100.01');
    expect(r.indexPercent.toString()).toBe('0.005');
  });
});