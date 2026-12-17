import { Nota } from './nota.entity';

export function paraResposta(n: Nota) {
  return {
    id: n.id,
    chaveAcesso: n.chaveAcesso,
    status: n.status,
    cnpj: n.cnpj,
    valor: n.valor,
    dataEmissao: n.dataEmissao?.toISOString() ?? null,
    cancelada: n.cancelada,
    motivoRejeicao: n.motivoRejeicao,
    aprovadaEm: n.aprovadaEm?.toISOString() ?? null,
    criadaEm: n.criadaEm.toISOString(),
    atualizadaEm: n.atualizadaEm.toISOString(),
  };
}
