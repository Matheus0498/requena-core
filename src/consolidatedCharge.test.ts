import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { sum } from './money.js';
import {
  calcConsolidatedCharge,
  type ConsolidatedChargeInput,
} from './consolidatedCharge.js';

describe('consolidatedCharge', () => {
  it('rent 1800, condominio 450, agua 80, luz 120: 4 itens; total 2450', () => {
    const r = calcConsolidatedCharge({
      rent: 1800,
      condominio: 450,
      agua: 80,
      luz: 120,
    });
    expect(r.breakdown).toHaveLength(4);
    expect(r.breakdown.map((i) => i.kind)).toEqual([
      'ALUGUEL',
      'CONDOMINIO',
      'AGUA',
      'LUZ',
    ]);
    expect(r.total.toString()).toBe('2450');
  });

  it('apenas rent 1800 (sem opcionais): 1 item; total 1800', () => {
    const r = calcConsolidatedCharge({ rent: 1800 });
    expect(r.breakdown).toHaveLength(1);
    expect(r.breakdown[0].kind).toBe('ALUGUEL');
    expect(r.breakdown[0].label).toBe('Aluguel');
    expect(r.total.toString()).toBe('1800');
  });

  it('com iptu, seguro e extras: total == soma e ordem correta', () => {
    const r = calcConsolidatedCharge({
      rent: 1800,
      condominio: 450,
      iptu: 90,
      seguro: 35,
      extras: [{ label: 'Multa portão', amount: 50 }],
    });
    expect(r.breakdown.map((i) => i.kind)).toEqual([
      'ALUGUEL',
      'CONDOMINIO',
      'IPTU',
      'SEGURO',
      'OUTRO',
    ]);
    expect(r.breakdown.map((i) => i.label)).toEqual([
      'Aluguel',
      'Condomínio',
      'IPTU',
      'Seguro',
      'Multa portão',
    ]);
    const esperado = sum(r.breakdown.map((i) => i.amount));
    expect(r.total.toString()).toBe(esperado.toString());
    expect(r.total.toString()).toBe('2425');
  });

  it('extra preserva o kind informado quando dado', () => {
    const r = calcConsolidatedCharge({
      rent: 1000,
      extras: [{ label: 'Gás canalizado', kind: 'OUTRO', amount: 30 }],
    });
    expect(r.breakdown[1].kind).toBe('OUTRO');
    expect(r.breakdown[1].label).toBe('Gás canalizado');
  });

  it('total == soma dos breakdown exatamente, incluindo centavos', () => {
    const r = calcConsolidatedCharge({ rent: '1800.33', condominio: '450.34' });
    const esperado = sum(r.breakdown.map((i) => i.amount));
    expect(r.total.toString()).toBe(esperado.toString());
    expect(r.total.toString()).toBe('2250.67');
  });

  it('invariante: total == soma exata para conjunto rico com extras e centavos', () => {
    const input: ConsolidatedChargeInput = {
      rent: '1799.99',
      condominio: '450.01',
      agua: '79.99',
      luz: '120.01',
      iptu: '90.50',
      seguro: '35.49',
      extras: [
        { label: 'Multa portão', amount: '49.99' },
        { label: 'Limpeza', kind: 'OUTRO', amount: '10.01' },
      ],
    };
    const r = calcConsolidatedCharge(input);
    const esperado = sum(r.breakdown.map((i) => i.amount));
    expect(r.total.equals(esperado)).toBe(true);
    // nenhum centavo perdido vs. soma manual dos arredondamentos
    expect(r.total.toString()).toBe('2635.99');
  });

  it('arredonda cada amount a centavos (half-up) antes de somar', () => {
    const r = calcConsolidatedCharge({ rent: '1800.005', condominio: '0.004' });
    // 1800.005 -> 1800.01 (half-up); 0.004 -> 0.00
    expect(r.breakdown[0].amount.toString()).toBe('1800.01');
    expect(r.breakdown[1].amount.toString()).toBe('0');
    expect(r.total.toString()).toBe('1800.01');
  });

  it('item negativo (condominio -10) lanca erro', () => {
    expect(() =>
      calcConsolidatedCharge({ rent: 1800, condominio: -10 }),
    ).toThrow(/negativo/);
  });

  it('extra negativo lanca erro', () => {
    expect(() =>
      calcConsolidatedCharge({
        rent: 1800,
        extras: [{ label: 'Desconto', amount: -5 }],
      }),
    ).toThrow(/negativo/);
  });

  it('rent negativo lanca erro', () => {
    expect(() => calcConsolidatedCharge({ rent: -1 })).toThrow(/negativo/);
  });

  it('valores undefined nao geram itens 0 no breakdown', () => {
    const r = calcConsolidatedCharge({
      rent: 1800,
      condominio: undefined,
      agua: undefined,
      luz: undefined,
      iptu: undefined,
      seguro: undefined,
    });
    expect(r.breakdown).toHaveLength(1);
    expect(r.breakdown[0].kind).toBe('ALUGUEL');
    expect(r.breakdown.some((i) => i.amount.isZero())).toBe(false);
  });

  it('valor zero informado explicitamente gera item (zero != ausente)', () => {
    const r = calcConsolidatedCharge({ rent: 1800, condominio: 0 });
    expect(r.breakdown).toHaveLength(2);
    expect(r.breakdown[1].kind).toBe('CONDOMINIO');
    expect(r.breakdown[1].amount.isZero()).toBe(true);
    expect(r.total.toString()).toBe('1800');
  });

  it('resultado e Decimal', () => {
    const r = calcConsolidatedCharge({ rent: 1800, condominio: 450 });
    expect(r.total).toBeInstanceOf(Decimal);
    expect(r.breakdown[0].amount).toBeInstanceOf(Decimal);
  });

  it('extras vazio nao adiciona itens', () => {
    const r = calcConsolidatedCharge({ rent: 1800, extras: [] });
    expect(r.breakdown).toHaveLength(1);
  });

  it('mantem ordem dos extras conforme informado', () => {
    const r = calcConsolidatedCharge({
      rent: 1000,
      extras: [
        { label: 'A', amount: 1 },
        { label: 'B', amount: 2 },
        { label: 'C', amount: 3 },
      ],
    });
    expect(r.breakdown.slice(1).map((i) => i.label)).toEqual(['A', 'B', 'C']);
    expect(r.total.toString()).toBe('1006');
  });

  // --- Regressao: valores nao finitos contaminando o total (bug encontrado) ---

  it('rent NaN lanca erro (nao corrompe o total com NaN)', () => {
    // Antes da correcao: toCents(NaN) -> NaN passava no guard isNegative()
    // e o total virava NaN silenciosamente.
    expect(() => calcConsolidatedCharge({ rent: NaN })).toThrow(/finito/);
  });

  it('condominio NaN lanca erro', () => {
    expect(() =>
      calcConsolidatedCharge({ rent: 1800, condominio: NaN }),
    ).toThrow(/finito/);
  });

  it('extra NaN lanca erro', () => {
    expect(() =>
      calcConsolidatedCharge({
        rent: 1800,
        extras: [{ label: 'Bug', amount: NaN }],
      }),
    ).toThrow(/finito/);
  });

  it('rent Infinity lanca erro (nao gera total Infinity)', () => {
    expect(() =>
      calcConsolidatedCharge({ rent: Number.POSITIVE_INFINITY }),
    ).toThrow(/finito/);
  });

  it('iptu Infinity lanca erro', () => {
    expect(() =>
      calcConsolidatedCharge({ rent: 1800, iptu: Number.POSITIVE_INFINITY }),
    ).toThrow(/finito/);
  });

  it('-Infinity e tratado como invalido (negativo ou nao finito)', () => {
    expect(() =>
      calcConsolidatedCharge({ rent: 1800, luz: Number.NEGATIVE_INFINITY }),
    ).toThrow(/negativo|finito/);
  });

  it('string invalida em rent lanca (decimal.js)', () => {
    // 'abc' nao e um Decimal.Value valido; new Decimal lanca antes do guard.
    expect(() =>
      // @ts-expect-error testando entrada invalida em runtime
      calcConsolidatedCharge({ rent: 'abc' }),
    ).toThrow();
  });

  it('total nunca e NaN nem Infinity (invariante de saida)', () => {
    const r = calcConsolidatedCharge({
      rent: '1234.56',
      condominio: '78.90',
      extras: [{ label: 'X', amount: '0.01' }],
    });
    expect(r.total.isFinite()).toBe(true);
    expect(r.total.isNaN()).toBe(false);
    for (const item of r.breakdown) {
      expect(item.amount.isFinite()).toBe(true);
    }
  });

  it('extra com amount ausente lanca erro (nao vira NaN)', () => {
    expect(() =>
      calcConsolidatedCharge({
        rent: 1800,
        // @ts-expect-error testando amount ausente em runtime
        extras: [{ label: 'Sem valor' }],
      }),
    ).toThrow(/ausente|finito/);
  });
});
