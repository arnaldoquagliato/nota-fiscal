import { INestApplication, ValidationPipe } from '@nestjs/common';

/** Configuração comum a main.ts e aos testes. */
export function configurarApp(app: INestApplication) {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  app.enableShutdownHooks();
}
