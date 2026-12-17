import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  MensagemEnriquecimentoSolicitado,
  MensagemResultadoEnriquecimento,
  TOPICO_ENRIQUECIMENTO_RESULTADO,
  TOPICO_ENRIQUECIMENTO_SOLICITADO,
} from '../mensageria/contratos';
import { MessageBroker } from '../mensageria/message-broker';

/**
 * Só para demonstração local (PROVEDOR_SIMULADO=true). Faz o papel do
 * provedor externo: escuta a mensagem de ida e publica a de volta no broker.
 * O resultado depende do último dígito da chave:
 *   1 → nota cancelada; 2 → sem CNPJ; qualquer outro → resultado completo.
 * Cada resultado é publicado duas vezes, para mostrar a idempotência.
 */
@Injectable()
export class ProvedorSimuladoService implements OnModuleInit {
  private readonly logger = new Logger('ProvedorSimulado');

  constructor(private readonly broker: MessageBroker) {}

  onModuleInit() {
    this.broker.subscribe<MensagemEnriquecimentoSolicitado>(TOPICO_ENRIQUECIMENTO_SOLICITADO, async (m) => {
      // Responde fora do fluxo de publicação, como um sistema externo faria.
      setTimeout(() => void this.responder(m), 500);
    });
  }

  private async responder({ chaveAcesso }: MensagemEnriquecimentoSolicitado) {
    const ultimo = chaveAcesso.at(-1);
    const resultado: MensagemResultadoEnriquecimento = {
      messageId: randomUUID(),
      chaveAcesso,
      cnpj: ultimo === '2' ? null : '12345678000195',
      valor: '1500.75',
      dataEmissao: '2026-12-01T10:30:00-03:00',
      cancelada: ultimo === '1',
    };
    try {
      await this.broker.publish(TOPICO_ENRIQUECIMENTO_RESULTADO, resultado);
      await this.broker.publish(TOPICO_ENRIQUECIMENTO_RESULTADO, resultado);
    } catch (erro) {
      this.logger.error(`Falha ao publicar resultado de ${chaveAcesso}: ${String(erro)}`);
    }
  }
}
