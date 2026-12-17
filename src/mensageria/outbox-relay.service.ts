import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MessageBroker } from './message-broker';
import { OutboxMensagem } from './outbox-mensagem.entity';

export interface ResumoPublicacao {
  publicadas: number;
  falhas: number;
}

const LOTE = 100;

/**
 * Lê a outbox e publica no broker o que está PENDENTE. Falha de publicação
 * não descarta a mensagem: ela continua PENDENTE e volta na próxima rodada.
 * A entrega é "pelo menos uma vez": se o broker aceitar e o UPDATE falhar,
 * a mesma mensagem (mesmo messageId) sai de novo.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private timer?: NodeJS.Timeout;
  private rodando = false;

  constructor(
    private readonly db: DataSource,
    private readonly broker: MessageBroker,
  ) {}

  onApplicationBootstrap() {
    const intervalo = Number(process.env.OUTBOX_RELAY_INTERVAL_MS ?? 1000);
    if (intervalo > 0) {
      this.timer = setInterval(() => void this.publicarPendentes(), intervalo);
    }
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async publicarPendentes(): Promise<ResumoPublicacao> {
    const resumo: ResumoPublicacao = { publicadas: 0, falhas: 0 };
    if (this.rodando) return resumo;
    this.rodando = true;
    try {
      // SKIP LOCKED permite várias instâncias do relay sem publicar a mesma linha em paralelo.
      await this.db.transaction(async (em) => {
        const pendentes = await em
          .getRepository(OutboxMensagem)
          .createQueryBuilder('o')
          .where("o.status = 'PENDENTE'")
          .orderBy('o.criada_em', 'ASC')
          .limit(LOTE)
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .getMany();

        for (const m of pendentes) {
          try {
            await this.broker.publish(m.topico, m.payload);
            await em.update(OutboxMensagem, m.id, {
              status: 'PUBLICADA',
              tentativas: m.tentativas + 1,
              publicadaEm: new Date(),
              ultimoErro: null,
            });
            resumo.publicadas += 1;
          } catch (erro) {
            const mensagem = erro instanceof Error ? erro.message : String(erro);
            await em.update(OutboxMensagem, m.id, { tentativas: m.tentativas + 1, ultimoErro: mensagem });
            resumo.falhas += 1;
            this.logger.warn(`Falha ao publicar ${m.id} (tentativa ${m.tentativas + 1}): ${mensagem}`);
          }
        }
      });
    } finally {
      this.rodando = false;
    }
    return resumo;
  }
}
