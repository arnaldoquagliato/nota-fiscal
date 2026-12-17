/** Tópico da mensagem de ida: o serviço pede o enriquecimento ao provedor. */
export const TOPICO_ENRIQUECIMENTO_SOLICITADO = 'nota.enriquecimento.solicitado';
/** Tópico da mensagem de volta: o provedor publica o resultado da consulta. */
export const TOPICO_ENRIQUECIMENTO_RESULTADO = 'nota.enriquecimento.resultado';

export interface MensagemEnriquecimentoSolicitado {
  /** Id da mensagem (id da linha na outbox). */
  messageId: string;
  notaId: string;
  chaveAcesso: string;
}

export interface MensagemResultadoEnriquecimento {
  /** Id único da mensagem, usado para descartar reentregas. */
  messageId: string;
  chaveAcesso: string;
  cnpj?: string | null;
  /** Decimal em texto, com ponto: "1500.75". */
  valor?: string | null;
  /** ISO 8601, ex.: "2026-12-01T10:30:00-03:00". */
  dataEmissao?: string | null;
  cancelada?: boolean | null;
}
