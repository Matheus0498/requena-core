import { describe, it, expect } from 'vitest';
import { toCents, sum, pct, reais } from './money.js';

describe('money', () => {
  it('soma sem erro de ponto flutuante', () => {
    expect(toCents(sum(['0.1', '0.2'])).toString()).toBe('0.3');
  });

  it('percentual', () => {
    expect(pct(2000, 10).toString()).toBe('200');
  });

  it('formata BRL com milhar', () => {
    expect(reais(1800)).toBe('R$ 1.800,00');
    expect(reais('1290000')).toBe('R$ 1.290.000,00');
  });
});
