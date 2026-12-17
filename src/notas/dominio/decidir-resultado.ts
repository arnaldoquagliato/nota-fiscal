export interface DadosEnriquecimento {
  cnpj?: string | null;
  valor?: string | null;
  dataEmissao?: string | null;
  cancelada?: boolean | null;
}

export type Decisao = { status: 'APROVADA' } | { status: 'REJEITADA'; motivo: string };

const VALOR_DECIMAL = /^\d{1,13}(\.\d{1,2})?$/;

const preenchido = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/**
 * Regra pura: decide o estado final a partir do resultado do provedor.
 * - cancelada → REJEITADA (precede qualquer outra checagem);
 * - CNPJ, valor, data e o indicador de cancelamento são obrigatórios;
 *   valor fora do formato decimal ou data que não pode ser lida contam como ausentes.
 */
export function decidirResultado(dados: DadosEnriquecimento): Decisao {
  if (dados.cancelada === true) {
    return { status: 'REJEITADA', motivo: 'NOTA_CANCELADA' };
  }

  const ausentes: string[] = [];
  if (!preenchido(dados.cnpj)) ausentes.push('cnpj');
  if (!preenchido(dados.valor) || !VALOR_DECIMAL.test(dados.valor.trim())) ausentes.push('valor');
  if (!preenchido(dados.dataEmissao) || Number.isNaN(Date.parse(dados.dataEmissao))) ausentes.push('dataEmissao');
  if (dados.cancelada !== false) ausentes.push('cancelada');

  if (ausentes.length > 0) {
    return { status: 'REJEITADA', motivo: `DADOS_INCOMPLETOS: ${ausentes.join(', ')}` };
  }
  return { status: 'APROVADA' };
}
