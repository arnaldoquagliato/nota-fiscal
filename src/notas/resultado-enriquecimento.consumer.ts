import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MensagemResultadoEnriquecimento, TOPICO_ENRIQUECIMENTO_RESULTADO } from '../mensageria/contratos';
import { MessageBroker } from '../mensageria/message-broker';
import { decidirResultado } from './dominio/decidir-resultado';
import { Nota } from './nota.entity';

export type DesfechoConsumo = 'PROCESSADA' | 'DUPLICADA' | 'NOTA_INEXISTENTE' | 'NOTA_JA_FINALIZADA' | 'INVALIDA';

const VALOR_DECIMAL = /^\d{1,13}(\.\d{1,2})?$/;

@Injectable()
export class ResultadoEnriquecimentoConsumer implements OnModuleInit {
  private readonly logger = new Logger(ResultadoEnriquecimentoConsumer.name);

  constructor(
    private readonly db: DataSource,
    private readonly broker: MessageBroker,
  ) {}

  onModuleInit() {
    this.broker.subscribe<MensagemResultadoEnriquecimento>(TOPICO_ENRIQUECIMENTO_RESULTADO, async (m) => {
      await this.consumir(m);
    });
  }

  /**
   * Idempotência em duas camadas, na mesma transação:
   * 1. trava a linha da nota (FOR UPDATE): entregas simultâneas da mesma chave fazem fila;
   * 2. registra o messageId em mensagens_processadas: se já existe, é reentrega e nada muda.
   * Além disso só uma nota em ANALISE muda de estado.
   * Chave inexistente: a transação termina sem gravar nada.
   */
  async consumir(m: MensagemResultadoEnriquecimento): Promise<DesfechoConsumo> {
    if (typeof m?.messageId !== 'string' || m.messageId === '' || typeof m.chaveAcesso !== 'string') {
      this.logger.warn(`Mensagem de resultado inválida descartada: ${JSON.stringify(m)}`);
      return 'INVALIDA';
    }

    const desfecho = await this.db.transaction(async (em): Promise<DesfechoConsumo> => {
      const nota = await em
        .getRepository(Nota)
        .createQueryBuilder('n')
        .where('n.chave_acesso = :chave', { chave: m.chaveAcesso })
        .setLock('pessimistic_write')
        .getOne();
      if (!nota) return 'NOTA_INEXISTENTE';

      const registradas: unknown[] = await em.query(
        `INSERT INTO mensagens_processadas (message_id, chave_acesso) VALUES ($1, $2)
         ON CONFLICT (message_id) DO NOTHING
         RETURNING message_id`,
        [m.messageId, m.chaveAcesso],
      );
      if (registradas.length === 0) return 'DUPLICADA';
      if (nota.status !== 'ANALISE') return 'NOTA_JA_FINALIZADA';

      const decisao = decidirResultado(m);
      await em.update(Nota, nota.id, {
        cnpj: typeof m.cnpj === 'string' && m.cnpj.trim() ? m.cnpj.trim() : null,
        valor: typeof m.valor === 'string' && VALOR_DECIMAL.test(m.valor.trim()) ? m.valor.trim() : null,
        dataEmissao: typeof m.dataEmissao === 'string' && !Number.isNaN(Date.parse(m.dataEmissao)) ? new Date(m.dataEmissao) : null,
        cancelada: typeof m.cancelada === 'boolean' ? m.cancelada : null,
        status: decisao.status,
        aprovadaEm: decisao.status === 'APROVADA' ? new Date() : null,
        motivoRejeicao: decisao.status === 'REJEITADA' ? decisao.motivo : null,
      });
      return 'PROCESSADA';
    });

    this.logger.log(`Resultado ${m.messageId} (chave ${m.chaveAcesso}): ${desfecho}`);
    return desfecho;
  }
}
