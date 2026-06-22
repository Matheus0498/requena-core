import { describe, it, expect } from 'vitest';
import { buildAmortizationSchedule } from './amortization.js';
import { sum } from './money.js';

describe('buildAmortizationSchedule', () => {
  it('taxa 0 / NENHUM cai no rateio simples (juros zero, soma exata)', () => {
    const s = buildAmortizationSchedule({ principal: '1200.00', months: 12, system: 'NENHUM' });
    expect(s.lines.map((l) => l.valorParcela.toFixed(2))).toEqual(Array(12).fill('100.00'));
    expect(s.totalJuros.toFixed(2)).toBe('0.00');
    expect(sum(s.lines.map((l) => l.amortizacao.toString())).toFixed(2)).toBe('1200.00');
    expect(s.lines[11].saldo.toFixed(2)).toBe('0.00');
  });

  it('PRICE com taxa zero = rateio simples (delegação)', () => {
    const s = buildAmortizationSchedule({ principal: '1000.00', months: 4, system: 'PRICE', annualRatePercent: 0 });
    expect(s.lines.map((l) => l.valorParcela.toFixed(2))).toEqual(['250.00', '250.00', '250.00', '250.00']);
    expect(s.totalJuros.toFixed(2)).toBe('0.00');
  });

  it('PRICE: parcela fixa, juros decrescentes, saldo zera, soma fecha', () => {
    // 1000 em 3x a 1% a.m. → PMT ≈ 340,02
    const s = buildAmortizationSchedule({ principal: '1000.00', months: 3, system: 'PRICE', monthlyRatePercent: 1 });
    expect(s.system).toBe('PRICE');
    // parcelas 1..n-1 iguais (PMT); juros estritamente decrescentes
    expect(s.lines[0].valorParcela.toFixed(2)).toBe('340.02');
    expect(s.lines[1].valorParcela.toFixed(2)).toBe('340.02');
    expect(s.lines[0].juros.greaterThan(s.lines[1].juros)).toBe(true);
    expect(s.lines[1].juros.greaterThan(s.lines[2].juros)).toBe(true);
    // saldo final exatamente zero
    expect(s.lines[2].saldo.toFixed(2)).toBe('0.00');
    // amortização soma o principal exatamente (resíduo absorvido na última)
    expect(sum(s.lines.map((l) => l.amortizacao.toString())).toFixed(2)).toBe('1000.00');
    // total pago = principal + juros
    expect(s.totalPago.toFixed(2)).toBe(s.principal.plus(s.totalJuros).toFixed(2));
  });

  it('SAC: amortização constante, parcela decrescente, soma fecha', () => {
    // 1000 em 4x a 1% a.m. → amort 250 fixa
    const s = buildAmortizationSchedule({ principal: '1000.00', months: 4, system: 'SAC', monthlyRatePercent: 1 });
    expect(s.system).toBe('SAC');
    expect(s.lines.map((l) => l.amortizacao.toFixed(2))).toEqual(['250.00', '250.00', '250.00', '250.00']);
    // juros: 1000*1%=10, 750*1%=7.5, 500*1%=5, 250*1%=2.5
    expect(s.lines.map((l) => l.juros.toFixed(2))).toEqual(['10.00', '7.50', '5.00', '2.50']);
    // parcela decrescente
    expect(s.lines[0].valorParcela.greaterThan(s.lines[3].valorParcela)).toBe(true);
    expect(s.lines[3].saldo.toFixed(2)).toBe('0.00');
    expect(s.totalJuros.toFixed(2)).toBe('25.00');
    expect(s.totalPago.toFixed(2)).toBe('1025.00');
  });

  it('SAC com resíduo: principal quebrado fecha exato no principal', () => {
    const s = buildAmortizationSchedule({ principal: '100000.01', months: 7, system: 'SAC', monthlyRatePercent: 0.5 });
    expect(sum(s.lines.map((l) => l.amortizacao.toString())).toFixed(2)).toBe('100000.01');
    expect(s.lines[6].saldo.toFixed(2)).toBe('0.00');
    expect(s.totalPago.toFixed(2)).toBe(s.principal.plus(s.totalJuros).toFixed(2));
  });

  it('taxa anual converte para efetiva mensal (12% a.a. > 0 juros)', () => {
    const s = buildAmortizationSchedule({ principal: '12000.00', months: 12, system: 'PRICE', annualRatePercent: 12 });
    // efetiva mensal de 12% a.a. ≈ 0,9489% → algum juro presente, saldo zera
    expect(s.totalJuros.greaterThan('0')).toBe(true);
    expect(s.lines[11].saldo.toFixed(2)).toBe('0.00');
    expect(sum(s.lines.map((l) => l.amortizacao.toString())).toFixed(2)).toBe('12000.00');
  });

  it('rejeita n inválido', () => {
    expect(() => buildAmortizationSchedule({ principal: '100', months: 0, system: 'PRICE', monthlyRatePercent: 1 })).toThrow();
    expect(() => buildAmortizationSchedule({ principal: '100', months: 1.5, system: 'SAC', monthlyRatePercent: 1 })).toThrow();
  });

  it('rejeita taxa negativa', () => {
    expect(() => buildAmortizationSchedule({ principal: '100', months: 3, system: 'PRICE', monthlyRatePercent: -1 })).toThrow();
    expect(() => buildAmortizationSchedule({ principal: '100', months: 3, system: 'SAC', annualRatePercent: -5 })).toThrow();
  });
});
