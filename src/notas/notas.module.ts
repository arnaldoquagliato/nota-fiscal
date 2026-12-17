import { Module } from '@nestjs/common';
import { NotasController } from './notas.controller';
import { NotasService } from './notas.service';
import { ResultadoEnriquecimentoConsumer } from './resultado-enriquecimento.consumer';

@Module({
  controllers: [NotasController],
  providers: [NotasService, ResultadoEnriquecimentoConsumer],
})
export class NotasModule {}
