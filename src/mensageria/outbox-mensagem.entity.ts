import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type StatusOutbox = 'PENDENTE' | 'PUBLICADA';

@Entity('outbox_mensagens')
export class OutboxMensagem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text' })
  topico!: string;

  @Column({ type: 'jsonb' })
  payload!: Record<string, unknown>;

  @Column({ type: 'text', default: 'PENDENTE' })
  status!: StatusOutbox;

  @Column({ type: 'int', default: 0 })
  tentativas!: number;

  @Column({ name: 'ultimo_erro', type: 'text', nullable: true })
  ultimoErro!: string | null;

  @CreateDateColumn({ name: 'criada_em', type: 'timestamptz' })
  criadaEm!: Date;

  @Column({ name: 'publicada_em', type: 'timestamptz', nullable: true })
  publicadaEm!: Date | null;
}
