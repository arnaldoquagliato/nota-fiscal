// Se DATABASE_URL estiver definido (ex.: Postgres do docker compose), usa ele.
// Caso contrário sobe um PostgreSQL real e descartável via embedded-postgres,
// para que `npm test` funcione sem Docker.
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default async function globalSetup() {
  if (process.env.DATABASE_URL) return;

  const port = 54329;
  const pg = new EmbeddedPostgres({
    databaseDir: mkdtempSync(join(tmpdir(), 'notas-pg-')),
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('notas_test');

  process.env.DATABASE_URL = `postgres://postgres:postgres@localhost:${port}/notas_test`;
  globalThis.__EMBEDDED_PG__ = pg;
}
