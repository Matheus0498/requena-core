import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { calcPayout } from './payout.js';
import { money, toCents } from './money.js';

describe('calcPayout — repasse ao proprietario', () => {
  it('caso normal: rent 1800, adminPercent 10, tenantPaid true', () => {
    const r = calcPayout({
      rent: 1800,
      adminPercent: 10,
      tenantPaid: true,
      hasInsurance: false,
    });
    expect(r.adminFee.equals(money(180))).toBe(true);
    expect(r.payout.equals(money(1620))).toBe(true);
    expect(r.guaranteedByInsurance).toBe(false);
  });

  it('inadimplencia COM seguro fianca: repasse garantido, mesmo valor', () => {
    const r = calcPayout({
      rent: 1800,
      adminPercent: 10,
      tenantPaid: false,
      hasInsurance: true,
    });
    expect(r.payout.equals(money(1620))).toBe(true);
    expect(r.adminFee.equals(money(180))).toBe(true);
    expect(r.guaranteedByInsurance).toBe(true);
  });

  it('repasse garantido = repasse normal (mesmo valor)', () => {
    const normal = calcPayout({
      rent: 1800,
      adminPercent: 10,
      tenantPaid: true,
      hasInsurance: false,
    });
    const garantido = calcPayout({
      rent: 1800,
      adminPercent: 10,
      tenantPaid: false,
      hasInsurance: true,
    });
    expect(garantido.payout.equals(normal.payout)).toBe(true);
  });

  it('inadimplencia SEM seguro: payout 0, sem garantia (nao adianta capital)', () => {
    const r = calcPayout({
      rent: 1800,
      adminPercent: 10,
      tenantPaid: false,
      hasInsurance: false,
    });
    expect(r.payout.equals(money(0))).toBe(true);
    expect(r.guaranteedByInsurance).toBe(false);
    // adminFee continua calculada, mas nao ha repasse
    expect(r.adminFee.equals(money(180))).toBe(true);
  });

  it('seguro presente mas inquilino PAGOU: nao e repasse garantido', () => {
    const r = calcPayout({
      rent: 1800,
      adminPercent: 10,
      tenantPaid: true,
      hasInsurance: true,
    });
    expect(r.payout.equals(money(1620))).toBe(true);
    expect(r.guaranteedByInsurance).toBe(false);
  });

  describe('invariante: payout + adminFee == rent (em centavos) quando ha repasse', () => {
    it('caso pago', () => {
      const r = calcPayout({
        rent: 1800,
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      });
      expect(r.payout.plus(r.adminFee).equals(r.rent)).toBe(true);
    });

    it('caso garantido pelo seguro', () => {
      const r = calcPayout({
        rent: 1800,
        adminPercent: 10,
        tenantPaid: false,
        hasInsurance: true,
      });
      expect(r.payout.plus(r.adminFee).equals(r.rent)).toBe(true);
    });

    it('caso sem repasse: payout == 0', () => {
      const r = calcPayout({
        rent: 1800,
        adminPercent: 10,
        tenantPaid: false,
        hasInsurance: false,
      });
      expect(r.payout.equals(money(0))).toBe(true);
    });
  });

  describe('casos de borda de adminPercent', () => {
    it('adminPercent 0: payout == rent, adminFee == 0', () => {
      const r = calcPayout({
        rent: 1800,
        adminPercent: 0,
        tenantPaid: true,
        hasInsurance: false,
      });
      expect(r.adminFee.equals(money(0))).toBe(true);
      expect(r.payout.equals(r.rent)).toBe(true);
    });

    it('adminPercent 100: payout == 0, adminFee == rent (e invariante)', () => {
      const r = calcPayout({
        rent: 1800,
        adminPercent: 100,
        tenantPaid: true,
        hasInsurance: false,
      });
      expect(r.adminFee.equals(money(1800))).toBe(true);
      expect(r.payout.equals(money(0))).toBe(true);
      expect(r.payout.plus(r.adminFee).equals(r.rent)).toBe(true);
    });

    it('percentual com centavos arredonda half-up (rent 1799.99, 10%)', () => {
      const r = calcPayout({
        rent: 1799.99,
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      });
      // 179.999 -> 180.00 (half-up)
      expect(r.adminFee.equals(money('180.00'))).toBe(true);
      expect(r.payout.plus(r.adminFee).equals(r.rent)).toBe(true);
    });
  });

  describe('arredondamento: resultado SEMPRE em centavos (2 casas)', () => {
    it('rent com fracao de centavo (1799.999) e normalizado para 1800.00', () => {
      const r = calcPayout({
        rent: 1799.999,
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      });
      // 1799.999 -> half-up -> 1800.00
      expect(r.rent.equals(money('1800.00'))).toBe(true);
      // rent normalizado tem no maximo 2 casas
      expect(r.rent.equals(toCents(r.rent))).toBe(true);
      expect(r.adminFee.equals(money('180.00'))).toBe(true);
      expect(r.payout.equals(money('1620.00'))).toBe(true);
    });

    it('rent string sub-centavo (1234.567): rent, adminFee e payout em centavos', () => {
      const r = calcPayout({
        rent: '1234.567',
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      });
      // 1234.567 -> half-up -> 1234.57
      expect(r.rent.equals(money('1234.57'))).toBe(true);
      // todos os valores tem no maximo 2 casas decimais
      expect(r.rent.equals(toCents(r.rent))).toBe(true);
      expect(r.adminFee.equals(toCents(r.adminFee))).toBe(true);
      expect(r.payout.equals(toCents(r.payout))).toBe(true);
      // invariante mantida sem centavo perdido
      expect(r.payout.plus(r.adminFee).equals(r.rent)).toBe(true);
    });

    it('residuo de arredondamento cai no payout (rent 100.05, 33%)', () => {
      const r = calcPayout({
        rent: 100.05,
        adminPercent: 33,
        tenantPaid: true,
        hasInsurance: false,
      });
      // 100.05 * 33% = 33.0165 -> 33.02 (half-up)
      expect(r.adminFee.equals(money('33.02'))).toBe(true);
      // payout absorve o residuo: 100.05 - 33.02 = 67.03
      expect(r.payout.equals(money('67.03'))).toBe(true);
      expect(r.payout.plus(r.adminFee).equals(r.rent)).toBe(true);
      expect(r.payout.equals(toCents(r.payout))).toBe(true);
    });
  });

  describe('validacoes (lancam erro)', () => {
    it('adminPercent 150 lanca erro', () => {
      expect(() =>
        calcPayout({
          rent: 1800,
          adminPercent: 150,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });

    it('adminPercent negativo lanca erro', () => {
      expect(() =>
        calcPayout({
          rent: 1800,
          adminPercent: -1,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });

    it('rent negativo lanca erro', () => {
      expect(() =>
        calcPayout({
          rent: -100,
          adminPercent: 10,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });

    it('rent NaN lanca erro (nao vaza NaN para o resultado)', () => {
      expect(() =>
        calcPayout({
          rent: NaN,
          adminPercent: 10,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });

    it('rent Infinity lanca erro', () => {
      expect(() =>
        calcPayout({
          rent: Infinity,
          adminPercent: 10,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });

    it('adminPercent NaN lanca erro', () => {
      expect(() =>
        calcPayout({
          rent: 1800,
          adminPercent: NaN,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });

    it('adminPercent Infinity lanca erro', () => {
      expect(() =>
        calcPayout({
          rent: 1800,
          adminPercent: Infinity,
          tenantPaid: true,
          hasInsurance: false,
        }),
      ).toThrow();
    });
  });

  describe('tipos e pureza', () => {
    it('resultados sao Decimal', () => {
      const r = calcPayout({
        rent: 1800,
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      });
      expect(r.rent).toBeInstanceOf(Decimal);
      expect(r.adminFee).toBeInstanceOf(Decimal);
      expect(r.payout).toBeInstanceOf(Decimal);
    });

    it('rent 0 e valido: tudo zero', () => {
      const r = calcPayout({
        rent: 0,
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      });
      expect(r.payout.equals(money(0))).toBe(true);
      expect(r.adminFee.equals(money(0))).toBe(true);
    });

    it('nao muta o input', () => {
      const input = {
        rent: 1800,
        adminPercent: 10,
        tenantPaid: true,
        hasInsurance: false,
      };
      calcPayout(input);
      expect(input.rent).toBe(1800);
      expect(input.adminPercent).toBe(10);
      expect(input.tenantPaid).toBe(true);
      expect(input.hasInsurance).toBe(false);
    });
  });
});
