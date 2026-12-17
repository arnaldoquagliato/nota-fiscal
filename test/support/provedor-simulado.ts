import { randomUUID } from 'node:crypto';
import { MessageBroker } from '../../src/mensageria/message-broker';
import {
  MensagemEnriquecimentoSolicitado,
  MensagemResultadoEnriquecimento,
  TOPICO_ENRIQUECIMENTO_RESULTADO,
  TOPICO_ENRIQUECIMENTO_SOLICITADO,
} from '../../src/mensageria/contratos';

/**
 * Faz o papel do provedor externo: escuta a mensagem de ida e,
 * quando o teste mandar, publica a mensagem de volta no broker.
 * Não chama nada do serviço diretamente: tudo passa pela fila.
 */
export class ProvedorSimulado {
  readonly solicitacoesRecebidas: MensagemEnriquecimentoSolicitado[] = [];

  constructor(private readonly broker: MessageBroker) {
    broker.subscribe<MensagemEnriquecimentoSolicitado>(TOPICO_ENRIQUECIMENTO_SOLICITADO, async (m) => {
      this.solicitacoesRecebidas.push(m);
    });
  }

  reset() {
    this.solicitacoesRecebidas.length = 0;
  }

  /** Resultado completo e válido; os overrides montam os casos de rejeição. */
  resultado(
    chaveAcesso: string,
    overrides: Partial<MensagemResultadoEnriquecimento> = {},
  ): MensagemResultadoEnriquecimento {
    return {
      messageId: randomUUID(),
      chaveAcesso,
      cnpj: '12345678000195',
      valor: '1500.75',
      dataEmissao: '2026-12-01T10:30:00-03:00',
      cancelada: false,
      ...overrides,
    };
  }

  async publicar(mensagem: MensagemResultadoEnriquecimento | Record<string, unknown>) {
    await this.broker.publish(TOPICO_ENRIQUECIMENTO_RESULTADO, mensagem);
  }
}
