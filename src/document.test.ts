import { describe, it, expect } from 'vitest';
import { isValidCPF, isValidCNPJ, isValidDoc, onlyDigits } from './document.js';

describe('onlyDigits', () => {
  it('remove máscara e símbolos', () => {
    expect(onlyDigits('529.982.247-25')).toBe('52998224725');
    expect(onlyDigits('11.222.333/0001-81')).toBe('11222333000181');
    expect(onlyDigits('')).toBe('');
  });
});

describe('isValidCPF', () => {
  it('aceita CPFs válidos (com e sem máscara)', () => {
    expect(isValidCPF('529.982.247-25')).toBe(true);
    expect(isValidCPF('52998224725')).toBe(true);
    expect(isValidCPF('168.995.350-09')).toBe(true);
    expect(isValidCPF('11144477735')).toBe(true);
  });

  it('rejeita CPFs com dígito verificador errado', () => {
    expect(isValidCPF('529.982.247-24')).toBe(false);
    expect(isValidCPF('11144477730')).toBe(false);
  });

  it('rejeita sequências repetidas', () => {
    expect(isValidCPF('00000000000')).toBe(false);
    expect(isValidCPF('111.111.111-11')).toBe(false);
    expect(isValidCPF('99999999999')).toBe(false);
  });

  it('rejeita tamanho errado / vazio', () => {
    expect(isValidCPF('123')).toBe(false);
    expect(isValidCPF('')).toBe(false);
    expect(isValidCPF('5299822472')).toBe(false); // 10 dígitos
  });
});

describe('isValidCNPJ', () => {
  it('aceita CNPJs válidos (com e sem máscara)', () => {
    expect(isValidCNPJ('11.222.333/0001-81')).toBe(true);
    expect(isValidCNPJ('11222333000181')).toBe(true);
    expect(isValidCNPJ('04.252.011/0001-10')).toBe(true);
  });

  it('rejeita CNPJs com dígito verificador errado', () => {
    expect(isValidCNPJ('11.222.333/0001-82')).toBe(false);
    expect(isValidCNPJ('04252011000111')).toBe(false);
  });

  it('rejeita sequências repetidas', () => {
    expect(isValidCNPJ('00000000000000')).toBe(false);
    expect(isValidCNPJ('11111111111111')).toBe(false);
  });

  it('rejeita tamanho errado / vazio', () => {
    expect(isValidCNPJ('11222333')).toBe(false);
    expect(isValidCNPJ('')).toBe(false);
  });
});

describe('isValidDoc', () => {
  it('detecta CPF por tamanho (11)', () => {
    expect(isValidDoc('529.982.247-25')).toBe(true);
    expect(isValidDoc('52998224724')).toBe(false);
  });

  it('detecta CNPJ por tamanho (14)', () => {
    expect(isValidDoc('11.222.333/0001-81')).toBe(true);
    expect(isValidDoc('11222333000182')).toBe(false);
  });

  it('rejeita tamanhos que não são CPF nem CNPJ', () => {
    expect(isValidDoc('123456')).toBe(false);
    expect(isValidDoc('')).toBe(false);
    expect(isValidDoc('5299822472512345')).toBe(false);
  });

  it('rejeita repetidos em ambos os formatos', () => {
    expect(isValidDoc('00000000000')).toBe(false);
    expect(isValidDoc('00000000000000')).toBe(false);
  });
});
