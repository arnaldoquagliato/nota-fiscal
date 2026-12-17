import { TOPICO_ENRIQUECIMENTO_SOLICITADO } from '../src/mensageria/contratos';
import { contar, criarTestContext, novaChave, TestContext } from './support/test-app';

describe('Pipeline de entrada e enriquecimento de notas', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await criarTestContext();
  });
  afterAll(() => ctx.fechar());
  beforeEach(() => ctx.limpar());

  const criarNota = (chaveAcesso: unknown) => ctx.http().post('/notas').send({ chaveAcesso });
  const buscarNota = async (id: string) => (await ctx.http().get(`/notas/${id}`).expect(200)).body;
  const outbox = () =>
    ctx.db.query('SELECT topico, payload, status, tentativas, ultimo_erro FROM outbox_mensagens');

  /** Cria a nota e entrega a mensagem de ida ao provedor. */
  async function criarNotaEnviada(chave = novaChave()) {
    const { body } = await criarNota(chave).expect(201);
    await ctx.relay.publicarPendentes();
    return body as { id: string; chaveAcesso: string };
  }

  describe('criação da nota e mensagem de ida', () => {
    it('cria a nota em ANALISE, sem data de aprovação, e grava a mensagem de ida na outbox', async () => {
      const chave = novaChave();

      const res = await criarNota(chave).expect(201);

      expect(res.body).toMatchObject({
        id: expect.any(String),
        chaveAcesso: chave,
        status: 'ANALISE',
        aprovadaEm: null,
        motivoRejeicao: null,
      });
      expect(await outbox()).toEqual([
        {
          topico: TOPICO_ENRIQUECIMENTO_SOLICITADO,
          payload: { messageId: expect.any(String), notaId: res.body.id, chaveAcesso: chave },
          status: 'PENDENTE',
          tentativas: 0,
          ultimo_erro: null,
        },
      ]);
      // O request não chama o provedor.
      expect(ctx.provedor.solicitacoesRecebidas).toHaveLength(0);
    });

    it('publica a mensagem de ida com o id da nota e a chave de acesso', async () => {
      const chave = novaChave();
      const { body } = await criarNota(chave).expect(201);

      await ctx.relay.publicarPendentes();

      expect(ctx.provedor.solicitacoesRecebidas).toEqual([
        { messageId: expect.any(String), notaId: body.id, chaveAcesso: chave },
      ]);
      expect((await outbox())[0].status).toBe('PUBLICADA');
      expect((await buscarNota(body.id)).status).toBe('ANALISE');
    });

    it('não republica mensagens já publicadas', async () => {
      await criarNotaEnviada();
      await ctx.relay.publicarPendentes();

      expect(ctx.provedor.solicitacoesRecebidas).toHaveLength(1);
    });

    it.each([
      ['com 43 dígitos', '1'.repeat(43)],
      ['com 45 dígitos', '1'.repeat(45)],
      ['com letras', `${'1'.repeat(43)}A`],
      ['formatada', '3526 1212 3456 7800 0195 5500 1000 0000 0110 0000 0010'],
      ['vazia', ''],
      ['ausente', undefined],
      ['numérica', 12345],
    ])('recusa chave %s com 400 e não grava nada', async (_caso, chave) => {
      await criarNota(chave).expect(400);

      expect(await contar(ctx.db, 'notas')).toBe(0);
      expect(await contar(ctx.db, 'outbox_mensagens')).toBe(0);
    });
  });

  describe('falha ao publicar', () => {
    it('não perde a nota nem a aprova quando o broker está fora', async () => {
      const publish = jest.spyOn(ctx.broker, 'publish').mockRejectedValueOnce(new Error('broker indisponível'));
      const chave = novaChave();

      const res = await criarNota(chave).expect(201);
      const resumo = await ctx.relay.publicarPendentes();

      expect(resumo).toEqual({ publicadas: 0, falhas: 1 });
      expect(await buscarNota(res.body.id)).toMatchObject({ status: 'ANALISE', aprovadaEm: null });
      expect(await outbox()).toEqual([
        expect.objectContaining({ status: 'PENDENTE', tentativas: 1, ultimo_erro: 'broker indisponível' }),
      ]);
      expect(ctx.provedor.solicitacoesRecebidas).toHaveLength(0);
      publish.mockRestore();
    });

    it('reentrega a mensagem de ida na próxima rodada do relay', async () => {
      const publish = jest.spyOn(ctx.broker, 'publish').mockRejectedValueOnce(new Error('broker indisponível'));
      const chave = novaChave();
      const { body } = await criarNota(chave).expect(201);
      await ctx.relay.publicarPendentes();
      publish.mockRestore();

      const resumo = await ctx.relay.publicarPendentes();

      expect(resumo).toEqual({ publicadas: 1, falhas: 0 });
      expect(ctx.provedor.solicitacoesRecebidas).toEqual([
        { messageId: expect.any(String), notaId: body.id, chaveAcesso: chave },
      ]);
      expect(await outbox()).toEqual([expect.objectContaining({ status: 'PUBLICADA', tentativas: 2 })]);
    });

    it('uma mensagem com falha não impede a publicação das demais', async () => {
      const publish = jest.spyOn(ctx.broker, 'publish').mockRejectedValueOnce(new Error('broker indisponível'));
      await criarNota(novaChave()).expect(201);
      await criarNota(novaChave()).expect(201);

      const resumo = await ctx.relay.publicarPendentes();

      expect(resumo).toEqual({ publicadas: 1, falhas: 1 });
      publish.mockRestore();
    });
  });

  describe('aprovação', () => {
    it('continua em ANALISE enquanto o resultado não chega', async () => {
      const nota = await criarNotaEnviada();

      expect(await buscarNota(nota.id)).toMatchObject({ status: 'ANALISE', aprovadaEm: null });
    });

    it('aprova só depois de um resultado completo e não cancelado', async () => {
      const nota = await criarNotaEnviada();

      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso));

      expect(await buscarNota(nota.id)).toMatchObject({
        status: 'APROVADA',
        cnpj: '12345678000195',
        valor: '1500.75',
        dataEmissao: '2026-12-01T13:30:00.000Z',
        cancelada: false,
        motivoRejeicao: null,
        aprovadaEm: expect.any(String),
      });
    });
  });

  describe('rejeição', () => {
    it('rejeita e grava o motivo quando o resultado vem cancelado', async () => {
      const nota = await criarNotaEnviada();

      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso, { cancelada: true }));

      expect(await buscarNota(nota.id)).toMatchObject({
        status: 'REJEITADA',
        motivoRejeicao: 'NOTA_CANCELADA',
        cancelada: true,
        aprovadaEm: null,
      });
    });

    it.each([
      ['cnpj', { cnpj: null }],
      ['valor', { valor: null }],
      ['dataEmissao', { dataEmissao: null }],
    ])('rejeita e grava o motivo quando o resultado vem sem %s', async (campo, faltando) => {
      const nota = await criarNotaEnviada();

      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso, faltando));

      expect(await buscarNota(nota.id)).toMatchObject({
        status: 'REJEITADA',
        motivoRejeicao: `DADOS_INCOMPLETOS: ${campo}`,
        aprovadaEm: null,
      });
    });

    it('rejeita quando o campo vem ausente da mensagem (não só nulo)', async () => {
      const nota = await criarNotaEnviada();
      const { cnpj: _omitido, ...semCnpj } = ctx.provedor.resultado(nota.chaveAcesso);

      await ctx.provedor.publicar(semCnpj);

      expect(await buscarNota(nota.id)).toMatchObject({
        status: 'REJEITADA',
        motivoRejeicao: 'DADOS_INCOMPLETOS: cnpj',
      });
    });
  });

  describe('mesma chave em duas requisições', () => {
    it('a segunda requisição devolve a nota existente sem criar outra', async () => {
      const chave = novaChave();

      const primeira = await criarNota(chave).expect(201);
      const segunda = await criarNota(chave).expect(200);

      expect(segunda.body.id).toBe(primeira.body.id);
      expect(await contar(ctx.db, 'notas')).toBe(1);
      expect(await contar(ctx.db, 'outbox_mensagens')).toBe(1);
    });

    it('requisições simultâneas com a mesma chave geram uma única nota e uma única mensagem de ida', async () => {
      const chave = novaChave();

      const respostas = await Promise.all(Array.from({ length: 5 }, () => criarNota(chave)));

      expect(respostas.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
      expect(new Set(respostas.map((r) => r.body.id)).size).toBe(1);
      expect(await contar(ctx.db, 'notas')).toBe(1);
      expect(await contar(ctx.db, 'outbox_mensagens')).toBe(1);
    });

    it('repetir a chave de uma nota já decidida não a reabre', async () => {
      const nota = await criarNotaEnviada();
      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso));

      const res = await criarNota(nota.chaveAcesso).expect(200);

      expect(res.body).toMatchObject({ id: nota.id, status: 'APROVADA' });
      expect(await contar(ctx.db, 'outbox_mensagens')).toBe(1);
    });
  });

  describe('mensagem de volta', () => {
    it('a mesma mensagem entregue duas vezes não muda a nota outra vez', async () => {
      const nota = await criarNotaEnviada();
      const mensagem = ctx.provedor.resultado(nota.chaveAcesso);

      await ctx.provedor.publicar(mensagem);
      const depoisDaPrimeira = await buscarNota(nota.id);
      await ctx.provedor.publicar(mensagem);
      const depoisDaSegunda = await buscarNota(nota.id);

      expect(depoisDaPrimeira.status).toBe('APROVADA');
      expect(depoisDaSegunda).toEqual(depoisDaPrimeira);
      expect(await contar(ctx.db, 'mensagens_processadas')).toBe(1);
    });

    it('a mesma mensagem entregue duas vezes ao mesmo tempo é processada uma vez só', async () => {
      const nota = await criarNotaEnviada();
      const mensagem = ctx.provedor.resultado(nota.chaveAcesso);

      await Promise.all([ctx.provedor.publicar(mensagem), ctx.provedor.publicar(mensagem)]);

      expect(await buscarNota(nota.id)).toMatchObject({ status: 'APROVADA' });
      expect(await contar(ctx.db, 'mensagens_processadas')).toBe(1);
    });

    it('outro resultado para uma nota já decidida não altera a decisão', async () => {
      const nota = await criarNotaEnviada();
      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso));
      const aprovada = await buscarNota(nota.id);

      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso, { cancelada: true }));

      expect(await buscarNota(nota.id)).toEqual(aprovada);
    });

    it('não cria nota quando a chave não existe e encerra sem gravar', async () => {
      await ctx.provedor.publicar(ctx.provedor.resultado(novaChave()));

      expect(await contar(ctx.db, 'notas')).toBe(0);
      expect(await contar(ctx.db, 'mensagens_processadas')).toBe(0);
    });

    it.each([
      ['sem messageId', { messageId: undefined }],
      ['sem chave de acesso', { chaveAcesso: undefined }],
    ])('descarta mensagem %s sem gravar', async (_caso, overrides) => {
      const nota = await criarNotaEnviada();

      await ctx.provedor.publicar(ctx.provedor.resultado(nota.chaveAcesso, overrides));

      expect(await buscarNota(nota.id)).toMatchObject({ status: 'ANALISE' });
      expect(await contar(ctx.db, 'mensagens_processadas')).toBe(0);
    });
  });

  it('GET /notas/:id devolve 404 para nota inexistente', async () => {
    await ctx.http().get('/notas/00000000-0000-0000-0000-000000000000').expect(404);
  });
});
