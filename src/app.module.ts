import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MensageriaModule } from './mensageria/mensageria.module';
import { OutboxMensagem } from './mensageria/outbox-mensagem.entity';
import { Inicial1765890000000 } from './migrations/1765890000000-inicial';
import { MensagemProcessada } from './notas/mensagem-processada.entity';
import { Nota } from './notas/nota.entity';
import { NotasModule } from './notas/notas.module';
import { ProvedorSimuladoModule } from './provedor-simulado/provedor-simulado.module';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        type: 'postgres',
        url: process.env.DATABASE_URL,
        entities: [Nota, OutboxMensagem, MensagemProcessada],
        migrations: [Inicial1765890000000],
        migrationsRun: true,
        synchronize: false,
      }),
    }),
    MensageriaModule,
    NotasModule,
    ProvedorSimuladoModule.seHabilitado(),
  ],
})
export class AppModule {}
