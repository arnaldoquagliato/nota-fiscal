import { MigrationInterface, QueryRunner } from 'typeorm';

export class Inicial1765890000000 implements MigrationInterface {
  name = 'Inicial1765890000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE notas (
        id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        chave_acesso     char(44) NOT NULL UNIQUE CHECK (chave_acesso ~ '^[0-9]{44}$'),
        status           text NOT NULL DEFAULT 'ANALISE' CHECK (status IN ('ANALISE', 'APROVADA', 'REJEITADA')),
        cnpj             text,
        valor            numeric(15, 2),
        data_emissao     timestamptz,
        cancelada        boolean,
        motivo_rejeicao  text,
        aprovada_em      timestamptz,
        criada_em        timestamptz NOT NULL DEFAULT now(),
        atualizada_em    timestamptz NOT NULL DEFAULT now(),
        CHECK ((status = 'APROVADA') = (aprovada_em IS NOT NULL)),
        CHECK ((status = 'REJEITADA') = (motivo_rejeicao IS NOT NULL))
      )`);
    await q.query(`
      CREATE TABLE outbox_mensagens (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        topico        text NOT NULL,
        payload       jsonb NOT NULL,
        status        text NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'PUBLICADA')),
        tentativas    int NOT NULL DEFAULT 0,
        ultimo_erro   text,
        criada_em     timestamptz NOT NULL DEFAULT now(),
        publicada_em  timestamptz
      )`);
    await q.query(
      `CREATE INDEX outbox_pendentes_idx ON outbox_mensagens (criada_em) WHERE status = 'PENDENTE'`,
    );
    await q.query(`
      CREATE TABLE mensagens_processadas (
        message_id     text PRIMARY KEY,
        chave_acesso   char(44) NOT NULL,
        processada_em  timestamptz NOT NULL DEFAULT now()
      )`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE mensagens_processadas');
    await q.query('DROP TABLE outbox_mensagens');
    await q.query('DROP TABLE notas');
  }
}
