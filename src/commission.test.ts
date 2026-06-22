import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { money } from './money.js';
import {
  calcCommission,
  type CommissionInput,
  type CommissionResult,
} from './commission.js';

const find = (r: CommissionResult, role: string) =>
  r.shares.find((s) => s.role === role)!;

describe('calcCommission', () => {
  it('venda 500000, 6%, IMOBILIARIA 40 / CAPTADOR 30 / VENDEDOR 30', () => {
    const input: CommissionInput = {
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 40 },
          { role: 'CAPTADOR', percent: 30 },
          { role: 'VENDEDOR', percent: 30 },
        ],
      },
    };
    const r = calcCommission(input);

    expect(r.commissionBase.toFixed(2)).toBe('30000.00');
    expect(find(r, 'IMOBILIARIA').amount.toFixed(2)).toBe('12000.00');
    expect(find(r, 'CAPTADOR').amount.toFixed(2)).toBe('9000.00');
    expect(find(r, 'VENDEDOR').amount.toFixed(2)).toBe('9000.00');
    expect(r.distributed.toFixed(2)).toBe('30000.00');
    expect(r.distributed.equals(r.commissionBase)).toBe(true);
    expect(r.retained.toFixed(2)).toBe('0.00');
  });

  it('soma dos amounts == commissionBase exatamente (sem centavo perdido) com arredondamento', () => {
    // base = 10000.01: totalPercent tal que saleValue*totalPercent/100 = 10000.01
    // usamos saleValue = 1000001, totalPercent = 1 => base = 10000.01
    const input: CommissionInput = {
      saleValue: 1000001,
      plan: {
        totalPercent: 1,
        components: [
          { role: 'CAPTADOR', percent: new Decimal('33.33') },
          { role: 'VENDEDOR', percent: new Decimal('33.33') },
          { role: 'IMOBILIARIA', percent: new Decimal('33.34') },
        ],
      },
    };
    const r = calcCommission(input);

    expect(r.commissionBase.toFixed(2)).toBe('10000.01');
    // soma fecha exatamente com a base (100% alocado)
    expect(r.distributed.equals(r.commissionBase)).toBe(true);
    expect(r.retained.toFixed(2)).toBe('0.00');

    const soma = r.shares.reduce((a, s) => a.plus(s.amount), money(0));
    expect(soma.equals(r.commissionBase)).toBe(true);
    // nenhum centavo perdido na soma manual tambem
    expect(soma.toFixed(2)).toBe('10000.01');
  });

  it('override de gerente sai da imobiliaria: IMOBILIARIA 40 inclui GERENTE 10', () => {
    const input: CommissionInput = {
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 40 },
          { role: 'GERENTE', percent: 10 },
          { role: 'CAPTADOR', percent: 30 },
          { role: 'VENDEDOR', percent: 30 },
        ],
      },
    };
    const r = calcCommission(input);

    // base 30000; imobiliaria liquida = 30% = 9000; gerente = 10% = 3000
    expect(r.commissionBase.toFixed(2)).toBe('30000.00');
    expect(find(r, 'IMOBILIARIA').percent.toFixed(2)).toBe('30.00');
    expect(find(r, 'IMOBILIARIA').amount.toFixed(2)).toBe('9000.00');
    expect(find(r, 'GERENTE').amount.toFixed(2)).toBe('3000.00');

    // imobiliaria liquida + gerente == 40% original (12000)
    const imobMaisGerente = find(r, 'IMOBILIARIA').amount.plus(
      find(r, 'GERENTE').amount,
    );
    expect(imobMaisGerente.toFixed(2)).toBe('12000.00');

    // soma total ainda fecha com a base (100% alocado: 40+30+30)
    expect(r.distributed.equals(r.commissionBase)).toBe(true);
    expect(r.retained.toFixed(2)).toBe('0.00');
  });

  it('soma dos componentes 90 (< 100): retained = 10% da base', () => {
    const input: CommissionInput = {
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 40 },
          { role: 'CAPTADOR', percent: 30 },
          { role: 'VENDEDOR', percent: 20 },
        ],
      },
    };
    const r = calcCommission(input);

    expect(r.commissionBase.toFixed(2)).toBe('30000.00');
    // distribuido = 90% = 27000; retido = 10% = 3000
    expect(r.distributed.toFixed(2)).toBe('27000.00');
    expect(r.retained.toFixed(2)).toBe('3000.00');
    // invariante: distributed + retained == base exatamente
    expect(r.distributed.plus(r.retained).equals(r.commissionBase)).toBe(true);
    expect(r.retained.isNegative()).toBe(false);
  });

  it('soma dos componentes > 100 lanca erro', () => {
    const input: CommissionInput = {
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 50 },
          { role: 'CAPTADOR', percent: 30 },
          { role: 'VENDEDOR', percent: 30 },
        ],
      },
    };
    expect(() => calcCommission(input)).toThrow(/excede 100%/);
  });

  it('override de gerente maior que a parte da imobiliaria lanca erro', () => {
    const input: CommissionInput = {
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 20 },
          { role: 'GERENTE', percent: 30 },
          { role: 'CAPTADOR', percent: 30 },
        ],
      },
    };
    expect(() => calcCommission(input)).toThrow(/override de gerente/);
  });

  it('saleValue negativo lanca erro', () => {
    expect(() =>
      calcCommission({
        saleValue: -1,
        plan: { totalPercent: 6, components: [{ role: 'IMOBILIARIA', percent: 100 }] },
      }),
    ).toThrow(/saleValue/);
  });

  it('percent negativo lanca erro', () => {
    expect(() =>
      calcCommission({
        saleValue: 500000,
        plan: {
          totalPercent: 6,
          components: [
            { role: 'IMOBILIARIA', percent: -10 },
            { role: 'CAPTADOR', percent: 30 },
          ],
        },
      }),
    ).toThrow(/nao pode ser negativo/);
  });

  it('totalPercent negativo lanca erro', () => {
    expect(() =>
      calcCommission({
        saleValue: 500000,
        plan: { totalPercent: -1, components: [{ role: 'IMOBILIARIA', percent: 100 }] },
      }),
    ).toThrow(/totalPercent/);
  });

  it('resultado e Decimal (instanceof) e nenhuma parte e float', () => {
    const r = calcCommission({
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 40 },
          { role: 'CAPTADOR', percent: 30 },
          { role: 'VENDEDOR', percent: 30 },
        ],
      },
    });
    expect(r.saleValue).toBeInstanceOf(Decimal);
    expect(r.commissionBase).toBeInstanceOf(Decimal);
    expect(r.distributed).toBeInstanceOf(Decimal);
    expect(r.retained).toBeInstanceOf(Decimal);
    for (const s of r.shares) {
      expect(s.percent).toBeInstanceOf(Decimal);
      expect(s.amount).toBeInstanceOf(Decimal);
      expect(typeof (s.amount as unknown) === 'number').toBe(false);
    }
  });

  it('caso completo com gerente e residuo: tudo fecha (distributed + retained == base)', () => {
    const r = calcCommission({
      saleValue: 333333,
      plan: {
        totalPercent: new Decimal('5.5'),
        components: [
          { role: 'IMOBILIARIA', percent: new Decimal('45.5') },
          { role: 'GERENTE', percent: new Decimal('12.5') },
          { role: 'CAPTADOR', percent: new Decimal('27.5') },
          { role: 'VENDEDOR', percent: new Decimal('14') },
        ],
      },
    });
    expect(r.distributed.plus(r.retained).equals(r.commissionBase)).toBe(true);
    // soma das partes == distributed
    const soma = r.shares.reduce((a, s) => a.plus(s.amount), money(0));
    expect(soma.equals(r.distributed)).toBe(true);
  });

  // --- regressao: bugs encontrados na revisao adversarial --------------------

  it('REGRESSAO: nenhuma parte pode ser negativa mesmo com muitos arredondamentos para cima', () => {
    // 100 papeis de 0.5% sobre base 1.00: cada pct(1.00, 0.5) arredondaria
    // para 0.01 (half-up de 0.005), 99x = 0.99, alvo distribuido = 0.50.
    // A implementacao antiga jogava o residuo na ultima parte -> -0.49.
    const components = Array.from({ length: 100 }, () => ({
      role: 'CAPTADOR' as const,
      percent: new Decimal('0.5'),
    }));
    const r = calcCommission({
      saleValue: 100, // base = pct(100, 1) = 1.00
      plan: { totalPercent: 1, components },
    });
    expect(r.commissionBase.toFixed(2)).toBe('1.00');
    for (const s of r.shares) {
      expect(s.amount.isNegative()).toBe(false);
    }
    // soma das partes == alvo alocado (50% de 1.00 = 0.50), sem centavo perdido
    const soma = r.shares.reduce((a, s) => a.plus(s.amount), money(0));
    expect(soma.equals(r.distributed)).toBe(true);
    expect(r.distributed.toFixed(2)).toBe('0.50');
    expect(r.distributed.plus(r.retained).equals(r.commissionBase)).toBe(true);
    // erro de cada parte limitado a +/- 1 centavo (0.00 ou 0.01)
    for (const s of r.shares) {
      expect(['0.00', '0.01']).toContain(s.amount.toFixed(2));
    }
  });

  it('REGRESSAO: erro de arredondamento de cada parte limitado a 1 centavo (33/33/33...)', () => {
    const components = [
      { role: 'CAPTADOR' as const, percent: new Decimal('33.33') },
      { role: 'VENDEDOR' as const, percent: new Decimal('33.33') },
      { role: 'IMOBILIARIA' as const, percent: new Decimal('33.34') },
    ];
    const r = calcCommission({
      saleValue: 1000001,
      plan: { totalPercent: 1, components },
    });
    // base 10000.01, alocacao 100% -> distributed == base
    expect(r.distributed.equals(r.commissionBase)).toBe(true);
    // valor "ideal" de cada parte vs alocado difere no maximo 1 centavo
    for (const s of r.shares) {
      const ideal = r.commissionBase.mul(s.percent).div(100);
      expect(s.amount.minus(ideal).abs().lessThanOrEqualTo('0.01')).toBe(true);
      expect(s.amount.isNegative()).toBe(false);
    }
  });

  it('REGRESSAO: carve-out do gerente aplicado UMA vez com multiplos componentes IMOBILIARIA', () => {
    // duas linhas IMOBILIARIA (20% + 20%) com GERENTE 10%. O carve-out de 10%
    // deve sair UMA vez do agregado da imobiliaria (40% bruto -> 30% liquido),
    // nao 10% de cada (que daria 10% + 10% = 20% liquido, errado).
    const r = calcCommission({
      saleValue: 500000,
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 20 },
          { role: 'IMOBILIARIA', percent: 20 },
          { role: 'GERENTE', percent: 10 },
          { role: 'CAPTADOR', percent: 30 },
          { role: 'VENDEDOR', percent: 20 },
        ],
      },
    });
    expect(r.commissionBase.toFixed(2)).toBe('30000.00');
    // IMOBILIARIA liquida total = 40 - 10 = 30% => 9000.00
    const imobTotal = r.shares
      .filter((s) => s.role === 'IMOBILIARIA')
      .reduce((a, s) => a.plus(s.amount), money(0));
    expect(imobTotal.toFixed(2)).toBe('9000.00');
    expect(find(r, 'GERENTE').amount.toFixed(2)).toBe('3000.00');
    // IMOBILIARIA liquida + GERENTE == 40% bruto = 12000.00
    expect(imobTotal.plus(find(r, 'GERENTE').amount).toFixed(2)).toBe('12000.00');
    // alocacao efetiva (gerente e carve-out, nao adicional):
    //   imob bruto 40 + captador 30 + vendedor 20 = 90% -> retem 10%
    //   distribuido por papel: imob_liq 30 + gerente 10 + capt 30 + vend 20 = 90%
    expect(r.distributed.toFixed(2)).toBe('27000.00');
    expect(r.retained.toFixed(2)).toBe('3000.00');
    expect(r.distributed.plus(r.retained).equals(r.commissionBase)).toBe(true);
    for (const s of r.shares) {
      expect(s.amount.isNegative()).toBe(false);
    }
  });

  it('lista de componentes vazia: nada distribuido, tudo retido', () => {
    const r = calcCommission({
      saleValue: 500000,
      plan: { totalPercent: 6, components: [] },
    });
    expect(r.commissionBase.toFixed(2)).toBe('30000.00');
    expect(r.distributed.toFixed(2)).toBe('0.00');
    expect(r.retained.toFixed(2)).toBe('30000.00');
    expect(r.distributed.plus(r.retained).equals(r.commissionBase)).toBe(true);
  });

  it('saleValue com mais de 2 casas e arredondado (half-up) para centavos', () => {
    const r = calcCommission({
      saleValue: new Decimal('100.005'), // -> 100.01
      plan: { totalPercent: 100, components: [{ role: 'IMOBILIARIA', percent: 100 }] },
    });
    expect(r.saleValue.toFixed(2)).toBe('100.01');
    expect(r.commissionBase.toFixed(2)).toBe('100.01');
    expect(find(r, 'IMOBILIARIA').amount.toFixed(2)).toBe('100.01');
  });

  it('entrada nao finita (NaN/Infinity) lanca erro', () => {
    expect(() =>
      calcCommission({
        saleValue: NaN,
        plan: { totalPercent: 6, components: [{ role: 'IMOBILIARIA', percent: 100 }] },
      }),
    ).toThrow(/finito/);
    expect(() =>
      calcCommission({
        saleValue: 500000,
        plan: {
          totalPercent: 6,
          components: [{ role: 'IMOBILIARIA', percent: Infinity }],
        },
      }),
    ).toThrow(/finito/);
  });

  it('GERENTE sem IMOBILIARIA lanca erro (override excede 0% da imobiliaria)', () => {
    expect(() =>
      calcCommission({
        saleValue: 500000,
        plan: {
          totalPercent: 6,
          components: [
            { role: 'GERENTE', percent: 10 },
            { role: 'CAPTADOR', percent: 50 },
          ],
        },
      }),
    ).toThrow(/override de gerente/);
  });

  it('comissao FIXA (R$) substitui o calculo por % e mantem a divisao', () => {
    const r = calcCommission({
      saleValue: 1000000,
      fixedCommission: 30000, // R$ 30.000 negociado (ignora os 6%)
      plan: {
        totalPercent: 6,
        components: [
          { role: 'IMOBILIARIA', percent: 50 },
          { role: 'CAPTADOR', percent: 25 },
          { role: 'VENDEDOR', percent: 25 },
        ],
      },
    });
    expect(r.commissionBase.toFixed(2)).toBe('30000.00');
    expect(find(r, 'IMOBILIARIA').amount.toFixed(2)).toBe('15000.00');
    expect(find(r, 'CAPTADOR').amount.toFixed(2)).toBe('7500.00');
    expect(find(r, 'VENDEDOR').amount.toFixed(2)).toBe('7500.00');
    expect(r.distributed.toFixed(2)).toBe('30000.00');
  });
});
