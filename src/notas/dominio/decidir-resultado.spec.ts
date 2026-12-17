import { decidirResultado, DadosEnriquecimento } from './decidir-resultado';

const completo: DadosEnriquecimento = {
  cnpj: '12345678000195',
  valor: '1500.75',
  dataEmissao: '2026-12-01T10:30:00-03:00',
  cancelada: false,
};

describe('decidirResultado', () => {
  it('aprova quando traz CNPJ, valor e data e a nota não está cancelada', () => {
    expect(decidirResultado(completo)).toEqual({ status: 'APROVADA' });
  });

  it('rejeita nota cancelada mesmo com os dados completos', () => {
    expect(decidirResultado({ ...completo, cancelada: true })).toEqual({
      status: 'REJEITADA',
      motivo: 'NOTA_CANCELADA',
    });
  });

  it.each([
    ['cnpj', null],
    ['cnpj', undefined],
    ['cnpj', ''],
    ['cnpj', '   '],
    ['valor', null],
    ['valor', undefined],
    ['valor', ''],
    ['dataEmissao', null],
    ['dataEmissao', undefined],
    ['dataEmissao', ''],
  ])('rejeita como incompleta quando %s = %p', (campo, valor) => {
    expect(decidirResultado({ ...completo, [campo]: valor })).toEqual({
      status: 'REJEITADA',
      motivo: `DADOS_INCOMPLETOS: ${campo}`,
    });
  });

  it('lista todos os campos ausentes no motivo', () => {
    expect(
      decidirResultado({ cnpj: null, valor: null, dataEmissao: null, cancelada: false }),
    ).toEqual({ status: 'REJEITADA', motivo: 'DADOS_INCOMPLETOS: cnpj, valor, dataEmissao' });
  });

  it('não aprova quando o provedor não informa se a nota está cancelada', () => {
    expect(decidirResultado({ ...completo, cancelada: undefined })).toEqual({
      status: 'REJEITADA',
      motivo: 'DADOS_INCOMPLETOS: cancelada',
    });
  });

  it('cancelamento tem precedência sobre dados incompletos', () => {
    expect(decidirResultado({ cnpj: null, valor: null, dataEmissao: null, cancelada: true })).toEqual({
      status: 'REJEITADA',
      motivo: 'NOTA_CANCELADA',
    });
  });
});
