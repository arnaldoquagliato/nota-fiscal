import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { MensagemEnriquecimentoSolicitado, TOPICO_ENRIQUECIMENTO_SOLICITADO } from '../mensageria/contratos';
import { OutboxMensagem } from '../mensageria/outbox-mensagem.entity';
import { Nota } from './nota.entity';

@Injectable()
export class NotasService {
  constructor(private readonly db: DataSource) {}

  /**
   * Grava a nota e a mensagem de ida na mesma transação (outbox).
   * O request não fala com o broker: se ele estiver fora, a nota fica salva
   * em ANALISE e o relay publica depois.
   * A chave é única no banco; com ON CONFLICT DO NOTHING, requisições
   * simultâneas com a mesma chave caem na nota que ganhou a corrida.
   */
  async criar(chaveAcesso: string): Promise<{ nota: Nota; criada: boolean }> {
    return this.db.transaction(async (em) => {
      const inseridas: { id: string }[] = await em.query(
        `INSERT INTO notas (chave_acesso) VALUES ($1)
         ON CONFLICT (chave_acesso) DO NOTHING
         RETURNING id`,
        [chaveAcesso],
      );

      if (inseridas.length === 0) {
        const existente = await em.findOneByOrFail(Nota, { chaveAcesso });
        return { nota: existente, criada: false };
      }

      const notaId = inseridas[0].id;
      const messageId = randomUUID();
      const payload: MensagemEnriquecimentoSolicitado = { messageId, notaId, chaveAcesso };
      await em.insert(OutboxMensagem, { id: messageId, topico: TOPICO_ENRIQUECIMENTO_SOLICITADO, payload: { ...payload } });

      return { nota: await em.findOneByOrFail(Nota, { id: notaId }), criada: true };
    });
  }

  async buscar(id: string): Promise<Nota> {
    const nota = await this.db.getRepository(Nota).findOneBy({ id });
    if (!nota) throw new NotFoundException('Nota não encontrada');
    return nota;
  }
}
