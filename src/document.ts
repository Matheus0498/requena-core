/**
 * Validação de CPF/CNPJ (documentos brasileiros) — funções PURAS, sem infra.
 *
 * Regras (dígitos verificadores, módulo 11):
 *  - CPF: 11 dígitos; 2 dígitos verificadores.
 *  - CNPJ: 14 dígitos; 2 dígitos verificadores (pesos 5..2,9..2).
 * Normaliza removendo tudo que não é dígito. Rejeita sequências repetidas
 * (00000000000, 11111111111, …) que passam no módulo 11 mas são inválidas.
 */

/** Remove tudo que não é dígito. */
export function onlyDigits(str: string): string {
  return (str ?? '').replace(/\D/g, '');
}

/** Todos os dígitos iguais? (ex.: "00000000000"). */
function allSame(digits: string): boolean {
  return digits.length > 0 && /^(\d)\1*$/.test(digits);
}

/** Valida um CPF (com ou sem máscara). */
export function isValidCPF(str: string): boolean {
  const d = onlyDigits(str);
  if (d.length !== 11) return false;
  if (allSame(d)) return false;

  // 1º dígito verificador: pesos 10..2 sobre os 9 primeiros.
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * (10 - i);
  let check = (sum * 10) % 11;
  if (check === 10) check = 0;
  if (check !== Number(d[9])) return false;

  // 2º dígito verificador: pesos 11..2 sobre os 10 primeiros.
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(d[i]) * (11 - i);
  check = (sum * 10) % 11;
  if (check === 10) check = 0;
  if (check !== Number(d[10])) return false;

  return true;
}

/** Valida um CNPJ (com ou sem máscara). */
export function isValidCNPJ(str: string): boolean {
  const d = onlyDigits(str);
  if (d.length !== 14) return false;
  if (allSame(d)) return false;

  // 1º dígito: pesos 5,4,3,2,9,8,7,6,5,4,3,2 sobre os 12 primeiros.
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d[i]) * w1[i];
  let rest = sum % 11;
  const check1 = rest < 2 ? 0 : 11 - rest;
  if (check1 !== Number(d[12])) return false;

  // 2º dígito: pesos 6,5,4,3,2,9,8,7,6,5,4,3,2 sobre os 13 primeiros.
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(d[i]) * w2[i];
  rest = sum % 11;
  const check2 = rest < 2 ? 0 : 11 - rest;
  if (check2 !== Number(d[13])) return false;

  return true;
}

/**
 * Valida CPF OU CNPJ detectando pelo tamanho (11 = CPF, 14 = CNPJ). Qualquer
 * outro tamanho é inválido.
 */
export function isValidDoc(str: string): boolean {
  const d = onlyDigits(str);
  if (d.length === 11) return isValidCPF(d);
  if (d.length === 14) return isValidCNPJ(d);
  return false;
}
