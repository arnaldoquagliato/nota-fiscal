import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurarApp } from '../../src/app.setup';
import { MessageBroker } from '../../src/mensageria/message-broker';
import { OutboxRelay } from '../../src/mensageria/outbox-relay.service';
import { ProvedorSimulado } from './provedor-simulado';

export interface TestContext {
  app: INestApplication;
  http: () => ReturnType<typeof request>;
  db: DataSource;
  broker: MessageBroker;
  relay: OutboxRelay;
  provedor: ProvedorSimulado;
  limpar: () => Promise<void>;
  fechar: () => Promise<void>;
}

export async function criarTestContext(): Promise<TestContext> {
  // Relay automático desligado: o teste decide quando a outbox é publicada.
  process.env.OUTBOX_RELAY_INTERVAL_MS = '0';

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configurarApp(app);
  await app.init();

  const db = app.get(DataSource);
  const broker = app.get(MessageBroker);
  const relay = app.get(OutboxRelay);
  const provedor = new ProvedorSimulado(broker);

  return {
    app,
    http: () => request(app.getHttpServer()),
    db,
    broker,
    relay,
    provedor,
    limpar: async () => {
      await db.query('TRUNCATE notas, outbox_mensagens, mensagens_processadas');
      provedor.reset();
    },
    fechar: () => app.close(),
  };
}

let sequencia = 0;
/** Chave de acesso de 44 dígitos, única por chamada. */
export function novaChave(): string {
  sequencia += 1;
  const sufixo = `${Date.now()}${sequencia}`.padStart(20, '0').slice(-20);
  return `352612123456780001955500${sufixo}`; // 24 + 20 = 44 dígitos
}

export async function contar(db: DataSource, tabela: string): Promise<number> {
  const [{ total }] = await db.query(`SELECT count(*)::int AS total FROM ${tabela}`);
  return total;
}
