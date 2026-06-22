import { describe, it, expect } from 'vitest';
import { splitInstallments } from './installments.js';
import { sum } from './money.js';

describe('splitInstallments', () => {
  it('divide exatamente quando não há resíduo', () => {
    const p = splitInstallments('1200.00', 12);
    expect(p.map((x) => x.toFixed(2))).toEqual(Array(12).fill('100.00'));
    expect(sum(p).toFixed(2)).toBe('1200.00');
  });

  it('distribui o resíduo de centavos e fecha o total exatamente', () => {
    const p = splitInstallments('100.00', 3);
    // alvo cumulativo (half-up): 33.33 / 33.34 / 33.33 — soma exata 100.00
    expect(p.map((x) => x.toFixed(2))).toEqual(['33.33', '33.34', '33.33']);
    expect(sum(p).toFixed(2)).toBe('100.00');
  });

  it('uma única parcela = total', () => {
    expect(splitInstallments('999.99', 1).map((x) => x.toFixed(2))).toEqual(['999.99']);
  });

  it('rejeita n inválido', () => {
    expect(() => splitInstallments('100', 0)).toThrow();
    expect(() => splitInstallments('100', 1.5)).toThrow();
  });

  it('soma sempre bate para valores quebrados', () => {
    const p = splitInstallments('100000.01', 7);
    expect(sum(p).toFixed(2)).toBe('100000.01');
  });
});
