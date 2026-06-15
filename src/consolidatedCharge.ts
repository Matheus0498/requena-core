import Decimal from 'decimal.js';
import { type Money, toCents, sum } from './money.js';

/**
 * Boleto consolidado do inquilino.
 *
 * Junta numa unica cobranca o aluguel + condominio (variavel, pode embutir
 * agua e luz) + encargos opcionais (IPTU, seguro) + extras nomeados.
 * Produz o total e o breakdown item a item.
 *
 * Funcao pura. Dinheiro sempre Decimal, centavos via toCents (half-up).
 */

export type ChargeItemKind =
  | 'ALUGUEL'
  | 'CONDOMINIO'
  | 'AGUA'
  | 'LUZ'
  | 'IPTU'
  | 'SEGURO'
  | 'OUTRO';

export interface ConsolidatedChargeInput {
  rent: Decimal.Value;
  /** condominio do mes (variavel) */
  condominio?: Decimal.Value;
  agua?: Decimal.Value;
  luz?: Decimal.Value;
  iptu?: Decimal.Value;
  seguro?: Decimal.Value;
  /** encargos extras nomeados */
  extras?: { label: string; kind?: ChargeItemKind; amount: Decimal.Value }[];
}

export interface ChargeBreakdownItem {
  kind: ChargeItemKind;
  label: string;
  amount: Money;
}

export interface ConsolidatedChargeResult {
  breakdown: ChargeBreakdownItem[];
  total: Money;
}

/** Rotulos padrao (pt-BR) de cada componente fixo. */
const LABELS: Record<Exclude<ChargeItemKind, 'OUTRO'>, string> = {
  ALUGUEL: 'Aluguel',
  CONDOMINIO: 'Condomínio',
  AGUA: 'Água',
  LUZ: 'Luz',
  IPTU: 'IPTU',
  SEGURO: 'Seguro',
};

/**
 * Converte um valor monetario para centavos validando-o.
 *
 * Rejeita:
 *  - valor ausente (undefined/null) — chamador deve tratar antes;
 *  - valor nao finito (NaN/Infinity), que de outra forma contaminaria o total;
 *  - valor negativo (boleto nao tem item negativo).
 *
 * `new Decimal(...)` ja lanca para strings invalidas ("abc"); aqui cobrimos os
 * casos que passam por toCents sem erro mas corrompem o total silenciosamente.
 *
 * @throws Error quando o valor e ausente, nao finito ou negativo.
 */
function toCentsValidado(
  label: string,
  value: Decimal.Value | undefined | null,
): Money {
  if (value === undefined || value === null) {
    throw new Error(`Item "${label}" tem valor ausente (undefined/null).`);
  }
  const amount = toCents(value);
  if (!amount.isFinite()) {
    throw new Error(
      `Item "${label}" tem valor não finito (recebido ${amount.toString()}).`,
    );
  }
  if (amount.isNegative()) {
    throw new Error(
      `Item "${label}" não pode ter valor negativo (recebido ${amount.toString()}).`,
    );
  }
  return amount;
}

export function calcConsolidatedCharge(
  input: ConsolidatedChargeInput,
): ConsolidatedChargeResult {
  const breakdown: ChargeBreakdownItem[] = [];

  // Componentes fixos, na ordem canonica.
  // ALUGUEL e sempre incluido (obrigatorio); os demais so entram se informados.
  const fixos: { kind: Exclude<ChargeItemKind, 'OUTRO'>; value?: Decimal.Value }[] =
    [
      { kind: 'ALUGUEL', value: input.rent },
      { kind: 'CONDOMINIO', value: input.condominio },
      { kind: 'AGUA', value: input.agua },
      { kind: 'LUZ', value: input.luz },
      { kind: 'IPTU', value: input.iptu },
      { kind: 'SEGURO', value: input.seguro },
    ];

  for (const { kind, value } of fixos) {
    // valores ausentes/undefined sao omitidos (nao entram como 0),
    // EXCETO aluguel, que e obrigatorio.
    if (value === undefined || value === null) {
      if (kind === 'ALUGUEL') {
        throw new Error('Aluguel (rent) é obrigatório no boleto consolidado.');
      }
      continue;
    }
    const amount = toCentsValidado(LABELS[kind], value);
    breakdown.push({ kind, label: LABELS[kind], amount });
  }

  // Extras nomeados, na ordem informada.
  for (const extra of input.extras ?? []) {
    const label = extra.label;
    const amount = toCentsValidado(label, extra.amount);
    breakdown.push({ kind: extra.kind ?? 'OUTRO', label, amount });
  }

  // total = soma exata dos itens do breakdown (sem centavo perdido):
  // cada amount ja esta em centavos e e finito, entao a soma tambem esta.
  const total = sum(breakdown.map((i) => i.amount));

  return { breakdown, total };
}
