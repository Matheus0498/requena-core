import Decimal from 'decimal.js';
import { type Money, money, ZERO, toCents, sum, pct } from './money.js';

/**
 * threeWaySplit — divide o pagamento do inquilino (boleto consolidado) em 3 destinos:
 *  - proprietario: aluguel - taxa de administracao
 *  - condominio:   condominio + outros pass-through (agua, luz, IPTU) repassados integralmente
 *  - imobiliaria:  a taxa de administracao
 *
 * Invariante critica: ownerShare + condoShare + agencyShare == totalPaid EXATAMENTE.
 * Qualquer residuo de arredondamento de centavo e jogado na ultima parte (proprietario).
 *
 * Funcao pura. Dinheiro em Decimal, arredondamento half-up.
 */

export interface ThreeWaySplitInput {
  /** valor total efetivamente pago pelo inquilino (deve casar com o boleto consolidado) */
  totalPaid: Decimal.Value;
  rent: Decimal.Value;
  /** taxa de administracao em percentual sobre o aluguel (ex.: 10) */
  adminPercent: Decimal.Value;
  /** valor de condominio (pass-through ao condominio); demais encargos pass-through somados aqui se quiser */
  condominio?: Decimal.Value;
  /** outros pass-through (agua, luz, iptu) que NAO ficam com a imobiliaria nem proprietario */
  passThrough?: Decimal.Value;
}

export interface ThreeWaySplitResult {
  totalPaid: Money;
  /** proprietario = rent - taxaAdm */
  ownerShare: Money;
  /** condominio + passThrough (repassado integralmente) */
  condoShare: Money;
  /** imobiliaria = taxa de administracao */
  agencyShare: Money;
  adminFee: Money;
}

/** Tolerancia de divergencia entre o boleto e a soma dos componentes: 1 centavo. */
const TOLERANCIA_CENTAVO = new Decimal('0.01');

function assertNaoNegativo(valor: Money, nome: string): void {
  if (valor.isNegative()) {
    throw new Error(`threeWaySplit: ${nome} nao pode ser negativo (${valor.toString()}).`);
  }
}

/**
 * Garante que o valor e um numero finito real (nao NaN, nao Infinity).
 * Decimal aceita NaN/Infinity como valores validos, e isNegative()/greaterThan()/lessThan()
 * retornam false para NaN — portanto sem esta checagem um NaN/Infinity passaria por todas as
 * validacoes e contaminaria o resultado financeiro silenciosamente.
 */
function assertFinito(valor: Money, nome: string): void {
  if (!valor.isFinite()) {
    throw new Error(`threeWaySplit: ${nome} deve ser um numero finito (recebido ${valor.toString()}).`);
  }
}

export function calcThreeWaySplit(input: ThreeWaySplitInput): ThreeWaySplitResult {
  // Parse defensivo: money()/toCents() lancam DecimalError em string nao-numerica;
  // NaN/Infinity sao capturados por assertFinito logo abaixo.
  const totalPaid = toCents(input.totalPaid);
  const rent = toCents(input.rent);
  const adminPercent = money(input.adminPercent);
  const condominio = toCents(input.condominio ?? ZERO);
  const passThrough = toCents(input.passThrough ?? ZERO);

  // Validacao: rejeitar NaN/Infinity ANTES de qualquer comparacao (guardas numericas
  // retornam false para NaN e deixariam o lixo passar).
  assertFinito(totalPaid, 'totalPaid');
  assertFinito(rent, 'rent');
  assertFinito(adminPercent, 'adminPercent');
  assertFinito(condominio, 'condominio');
  assertFinito(passThrough, 'passThrough');

  // Validacao: valores negativos lancam erro.
  assertNaoNegativo(totalPaid, 'totalPaid');
  assertNaoNegativo(rent, 'rent');
  assertNaoNegativo(condominio, 'condominio');
  assertNaoNegativo(passThrough, 'passThrough');

  // Validacao: adminPercent em [0, 100].
  if (adminPercent.lessThan(0) || adminPercent.greaterThan(100)) {
    throw new Error(
      `threeWaySplit: adminPercent deve estar em [0,100] (recebido ${adminPercent.toString()}).`,
    );
  }

  // Validacao: coerencia com o boleto consolidado.
  // rent + condominio + passThrough deve casar com totalPaid;
  // divergencia acima de 1 centavo lanca erro.
  const componentes = toCents(sum([rent, condominio, passThrough]));
  const divergencia = componentes.minus(totalPaid).abs();
  if (divergencia.greaterThan(TOLERANCIA_CENTAVO)) {
    throw new Error(
      `threeWaySplit: divergencia entre componentes (${componentes.toString()}) e ` +
        `totalPaid (${totalPaid.toString()}) excede 1 centavo (${divergencia.toString()}).`,
    );
  }

  // adminFee = pct(rent, adminPercent), half-up.
  const adminFee = pct(rent, adminPercent);

  // adminFee nunca maior que rent (ownerShare nunca negativo).
  if (adminFee.greaterThan(rent)) {
    throw new Error(
      `threeWaySplit: adminFee (${adminFee.toString()}) nao pode ser maior que rent (${rent.toString()}).`,
    );
  }

  let agencyShare = adminFee;
  const condoShare = toCents(sum([condominio, passThrough]));
  // ownerShare = rent - adminFee (provisorio; recebe o residuo abaixo).
  let ownerShare = toCents(rent.minus(adminFee));

  // Invariante critica: as 3 partes devem somar EXATAMENTE totalPaid.
  // Joga qualquer residuo (inclusive divergencia de ate 1 centavo do boleto) no proprietario.
  const somaPartes = sum([ownerShare, condoShare, agencyShare]);
  const residuo = toCents(totalPaid.minus(somaPartes));
  if (!residuo.isZero()) {
    ownerShare = toCents(ownerShare.plus(residuo));
    // Caso de borda: um residuo NEGATIVO (inquilino pagou ate 1 centavo a menos, dentro da
    // tolerancia) nao pode tornar o proprietario negativo. Quando isso acontece o deficit
    // remanescente sai da taxa de administracao (imobiliaria), nunca do condominio (pass-through
    // intocavel). Mantem a soma == totalPaid sem quebrar a tolerancia contratada.
    if (ownerShare.isNegative()) {
      const deficit = ownerShare; // negativo
      agencyShare = toCents(agencyShare.plus(deficit));
      ownerShare = ZERO;
    }
  }

  // Garantia final: nenhuma parte negativa apos absorver residuo.
  assertNaoNegativo(ownerShare, 'ownerShare');
  assertNaoNegativo(agencyShare, 'agencyShare');

  return {
    totalPaid,
    ownerShare,
    condoShare,
    agencyShare,
    adminFee,
  };
}