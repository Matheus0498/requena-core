import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { sum } from './money.js';
import { calcThreeWaySplit } from './threeWaySplit.js';

describe('threeWaySplit', () => {
  it('caso base: totalPaid 2330, rent 1800, adm 10%, condominio 450, passThrough 80', () => {
    const r = calcThreeWaySplit({
      totalPaid: 2330,
      rent: 1800,
      adminPercent: 10,
      condominio: 450,
      passThrough: 80,
    });
    expect(r.adminFee.toString()).toBe('180');
    expect(r.ownerShare.toString()).toBe('1620');
    expect(r.condoShare.toString()).toBe('530');
    expect(r.agencyShare.toString()).toBe('180');
    // invariante: soma das partes == totalPaid
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('2330');
  });

  it('sem condominio nem passThrough: totalPaid 1800, rent 1800, adm 10%', () => {
    const r = calcThreeWaySplit({ totalPaid: 1800, rent: 1800, adminPercent: 10 });
    expect(r.ownerShare.toString()).toBe('1620');
    expect(r.condoShare.toString()).toBe('0');
    expect(r.agencyShare.toString()).toBe('180');
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('1800');
  });

  it('soma exata mesmo com centavos: rent 1800.33, adm 8.33%, residuo no proprietario', () => {
    const r = calcThreeWaySplit({
      totalPaid: '1800.33',
      rent: '1800.33',
      adminPercent: '8.33',
    });
    // adminFee = pct(1800.33, 8.33) = 149.967489 -> half-up 149.97
    expect(r.adminFee.toString()).toBe('149.97');
    expect(r.agencyShare.toString()).toBe('149.97');
    // ownerShare = 1800.33 - 149.97 = 1650.36 (+residuo 0)
    expect(r.ownerShare.toString()).toBe('1650.36');
    expect(r.condoShare.toString()).toBe('0');
    // invariante critica: soma EXATA == totalPaid
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('1800.33');
  });

  it('residuo de arredondamento e absorvido pelo proprietario', () => {
    // Escolhe valores onde adminFee arredonda e a soma poderia perder centavo.
    const r = calcThreeWaySplit({
      totalPaid: '100.10',
      rent: '100.10',
      adminPercent: '33.33',
    });
    const soma = sum([r.ownerShare, r.condoShare, r.agencyShare]);
    expect(soma.toString()).toBe('100.1');
    expect(r.agencyShare.plus(r.ownerShare).toString()).toBe('100.1');
  });

  it('adminPercent 100: ownerShare 0, agencyShare == rent', () => {
    const r = calcThreeWaySplit({ totalPaid: 1500, rent: 1500, adminPercent: 100 });
    expect(r.ownerShare.toString()).toBe('0');
    expect(r.agencyShare.toString()).toBe('1500');
    expect(r.adminFee.toString()).toBe('1500');
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('1500');
  });

  it('adminPercent 0: ownerShare == rent, agencyShare 0', () => {
    const r = calcThreeWaySplit({ totalPaid: 1000, rent: 1000, adminPercent: 0 });
    expect(r.ownerShare.toString()).toBe('1000');
    expect(r.agencyShare.toString()).toBe('0');
  });

  it('divergencia de ate 1 centavo e ajustada (jogada no proprietario), nao lanca', () => {
    // componentes = 1800.34, totalPaid = 1800.33 -> diferenca 0.01 (aceita)
    const r = calcThreeWaySplit({
      totalPaid: '1800.33',
      rent: '1800.34',
      adminPercent: 0,
    });
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('1800.33');
    // proprietario absorve o -0.01: 1800.34 - 0.01 = 1800.33
    expect(r.ownerShare.toString()).toBe('1800.33');
  });

  it('divergencia alem de 1 centavo lanca erro', () => {
    expect(() =>
      calcThreeWaySplit({ totalPaid: 2000, rent: 1800, adminPercent: 10, condominio: 450 }),
    ).toThrow(/divergencia/i);
  });

  it('valores negativos lancam erro', () => {
    expect(() => calcThreeWaySplit({ totalPaid: -100, rent: -100, adminPercent: 10 })).toThrow();
    expect(() =>
      calcThreeWaySplit({ totalPaid: 1800, rent: 1800, adminPercent: 10, condominio: -10 }),
    ).toThrow(/negativo/i);
  });

  it('adminPercent 150 lanca erro; adminPercent -5 lanca erro', () => {
    expect(() => calcThreeWaySplit({ totalPaid: 1800, rent: 1800, adminPercent: 150 })).toThrow(
      /adminPercent/i,
    );
    expect(() => calcThreeWaySplit({ totalPaid: 1800, rent: 1800, adminPercent: -5 })).toThrow(
      /adminPercent/i,
    );
  });

  it('resultado e Decimal', () => {
    const r = calcThreeWaySplit({ totalPaid: 1800, rent: 1800, adminPercent: 10 });
    expect(r.ownerShare).toBeInstanceOf(Decimal);
    expect(r.condoShare).toBeInstanceOf(Decimal);
    expect(r.agencyShare).toBeInstanceOf(Decimal);
    expect(r.adminFee).toBeInstanceOf(Decimal);
    expect(r.totalPaid).toBeInstanceOf(Decimal);
  });

  it('caso real: boleto consolidado com condominio + agua/luz como passThrough', () => {
    // aluguel 1800 (adm 10 -> 180), condominio 450, agua+luz 80 => total 2330
    const r = calcThreeWaySplit({
      totalPaid: 2330,
      rent: 1800,
      adminPercent: 10,
      condominio: 450,
      passThrough: 80,
    });
    // proprietario recebe aluguel liquido; imobiliaria so a adm; condominio repassa tudo
    expect(r.ownerShare.toString()).toBe('1620');
    expect(r.condoShare.toString()).toBe('530');
    expect(r.agencyShare.toString()).toBe('180');
  });

  // ---- Testes adversariais (furos encontrados na revisao) ----

  it('REGRESSAO: NaN em totalPaid lanca erro (nao contamina o resultado)', () => {
    expect(() =>
      calcThreeWaySplit({ totalPaid: NaN, rent: 1000, adminPercent: 10 }),
    ).toThrow(/finito/i);
  });

  it('REGRESSAO: NaN em rent lanca erro', () => {
    expect(() => calcThreeWaySplit({ totalPaid: 1000, rent: NaN, adminPercent: 10 })).toThrow(
      /finito/i,
    );
  });

  it('REGRESSAO: NaN em adminPercent lanca erro', () => {
    expect(() => calcThreeWaySplit({ totalPaid: 1000, rent: 1000, adminPercent: NaN })).toThrow(
      /finito/i,
    );
  });

  it('REGRESSAO: NaN em condominio / passThrough lanca erro', () => {
    expect(() =>
      calcThreeWaySplit({ totalPaid: 1000, rent: 1000, adminPercent: 10, condominio: NaN }),
    ).toThrow(/finito/i);
    expect(() =>
      calcThreeWaySplit({ totalPaid: 1000, rent: 1000, adminPercent: 10, passThrough: NaN }),
    ).toThrow(/finito/i);
  });

  it('REGRESSAO: Infinity lanca erro (nao retorna Infinity como dinheiro)', () => {
    expect(() =>
      calcThreeWaySplit({ totalPaid: Infinity, rent: Infinity, adminPercent: 10 }),
    ).toThrow(/finito/i);
    expect(() =>
      calcThreeWaySplit({ totalPaid: -Infinity, rent: 1000, adminPercent: 10 }),
    ).toThrow(/finito/i);
  });

  it('string nao-numerica lanca erro (nunca produz resultado silencioso)', () => {
    expect(() =>
      calcThreeWaySplit({ totalPaid: 'abc' as unknown as number, rent: 1000, adminPercent: 10 }),
    ).toThrow();
  });

  it('REGRESSAO: divergencia tolerada de -1c NAO torna proprietario negativo (deficit sai da imobiliaria)', () => {
    // rent 1, adm 100% -> owner provisorio 0, agency 1. totalPaid 0.99 (diverge -1c, dentro da tolerancia).
    // residuo = -0.01 nao pode jogar owner para -0.01: o deficit sai da agencyShare.
    const r = calcThreeWaySplit({ totalPaid: '0.99', rent: 1, adminPercent: 100 });
    expect(r.ownerShare.toString()).toBe('0');
    expect(r.agencyShare.toString()).toBe('0.99');
    expect(r.ownerShare.isNegative()).toBe(false);
    expect(r.agencyShare.isNegative()).toBe(false);
    // invariante critica preservada
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('0.99');
  });

  it('REGRESSAO: divergencia tolerada de -1c com condominio nao toca o pass-through', () => {
    // rent 1 adm 100 -> owner 0, agency 1; condo 100. componentes=101, totalPaid 100.99 (-1c).
    const r = calcThreeWaySplit({
      totalPaid: '100.99',
      rent: 1,
      adminPercent: 100,
      condominio: 100,
    });
    // condominio (pass-through) permanece intocado; o deficit sai da imobiliaria.
    expect(r.condoShare.toString()).toBe('100');
    expect(r.ownerShare.toString()).toBe('0');
    expect(r.agencyShare.toString()).toBe('0.99');
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('100.99');
  });

  it('divergencia tolerada de +1c continua indo para o proprietario', () => {
    // componentes 1100, totalPaid 1100.01 (+1c). owner = rent-adm = 900 -> +0.01 = 900.01.
    const r = calcThreeWaySplit({
      totalPaid: '1100.01',
      rent: 1000,
      adminPercent: 10,
      condominio: 100,
    });
    expect(r.ownerShare.toString()).toBe('900.01');
    expect(r.condoShare.toString()).toBe('100');
    expect(r.agencyShare.toString()).toBe('100');
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('1100.01');
  });

  it('adminFee meio-centavo arredonda half-up e soma fecha', () => {
    // pct(999.99, 50) = 499.995 -> half-up 500.00 ; owner = 999.99 - 500 = 499.99
    const r = calcThreeWaySplit({ totalPaid: '999.99', rent: '999.99', adminPercent: 50 });
    expect(r.adminFee.toString()).toBe('500');
    expect(r.ownerShare.toString()).toBe('499.99');
    expect(sum([r.ownerShare, r.condoShare, r.agencyShare]).toString()).toBe('999.99');
  });

  it('partial / underpayment alem da tolerancia lanca divergencia', () => {
    expect(() =>
      calcThreeWaySplit({ totalPaid: 500, rent: 1000, adminPercent: 10, condominio: 100 }),
    ).toThrow(/divergencia/i);
  });
});