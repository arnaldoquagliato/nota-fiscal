import { CreateDateColumn, Column, Entity, PrimaryColumn } from 'typeorm';

/** Registro de idempotência do consumidor: uma linha por messageId já aplicado. */
@Entity('mensagens_processadas')
export class MensagemProcessada {
  @PrimaryColumn({ name: 'message_id', type: 'text' })
  messageId!: string;

  @Column({ name: 'chave_acesso', type: 'char', length: 44 })
  chaveAcesso!: string;

  @CreateDateColumn({ name: 'processada_em', type: 'timestamptz' })
  processadaEm!: Date;
}
