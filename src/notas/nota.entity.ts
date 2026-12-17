import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type StatusNota = 'ANALISE' | 'APROVADA' | 'REJEITADA';

@Entity('notas')
export class Nota {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Única no banco: a mesma chave não gera duas notas. */
  @Column({ name: 'chave_acesso', type: 'char', length: 44, unique: true })
  chaveAcesso!: string;

  @Column({ type: 'text', default: 'ANALISE' })
  status!: StatusNota;

  @Column({ type: 'text', nullable: true })
  cnpj!: string | null;

  /** numeric volta do pg como string: sem erro de ponto flutuante. */
  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor!: string | null;

  @Column({ name: 'data_emissao', type: 'timestamptz', nullable: true })
  dataEmissao!: Date | null;

  @Column({ type: 'boolean', nullable: true })
  cancelada!: boolean | null;

  @Column({ name: 'motivo_rejeicao', type: 'text', nullable: true })
  motivoRejeicao!: string | null;

  @Column({ name: 'aprovada_em', type: 'timestamptz', nullable: true })
  aprovadaEm!: Date | null;

  @CreateDateColumn({ name: 'criada_em', type: 'timestamptz' })
  criadaEm!: Date;

  @UpdateDateColumn({ name: 'atualizada_em', type: 'timestamptz' })
  atualizadaEm!: Date;
}
