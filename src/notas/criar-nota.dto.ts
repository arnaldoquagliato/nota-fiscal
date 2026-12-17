import { IsString, Matches } from 'class-validator';

export class CriarNotaDto {
  @IsString()
  @Matches(/^\d{44}$/, { message: 'chaveAcesso deve ter exatamente 44 dígitos, sem formatação' })
  chaveAcesso!: string;
}
