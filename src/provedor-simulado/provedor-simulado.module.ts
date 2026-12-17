import { DynamicModule, Module } from '@nestjs/common';
import { ProvedorSimuladoService } from './provedor-simulado.service';

@Module({})
export class ProvedorSimuladoModule {
  static seHabilitado(): DynamicModule {
    const habilitado = process.env.PROVEDOR_SIMULADO === 'true';
    return { module: ProvedorSimuladoModule, providers: habilitado ? [ProvedorSimuladoService] : [] };
  }
}
