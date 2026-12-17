import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { CriarNotaDto } from './criar-nota.dto';
import { paraResposta } from './nota.resposta';
import { NotasService } from './notas.service';

@Controller('notas')
export class NotasController {
  constructor(private readonly notas: NotasService) {}

  /** 201 quando cria; 200 com a nota existente quando a chave já foi recebida. */
  @Post()
  async criar(@Body() dto: CriarNotaDto, @Res({ passthrough: true }) res: { status(code: number): unknown }) {
    const { nota, criada } = await this.notas.criar(dto.chaveAcesso);
    res.status(criada ? 201 : 200);
    return paraResposta(nota);
  }

  @Get(':id')
  async buscar(@Param('id', ParseUUIDPipe) id: string) {
    return paraResposta(await this.notas.buscar(id));
  }
}
