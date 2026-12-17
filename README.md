# Pipeline de entrada e enriquecimento de notas fiscais

Serviço NestJS + PostgreSQL que recebe a chave de acesso de uma nota fiscal (44 dígitos), grava a nota em `ANALISE`, pede o enriquecimento a um provedor externo por mensagem e, quando o resultado volta, aprova ou rejeita a nota.

## Como subir

Requisitos: Docker com Compose.

```bash
docker compose up --build
```

Isso sobe o PostgreSQL 17 e a API em `http://localhost:3000`. As migrations rodam no boot.

O compose liga um **provedor simulado** (`PROVEDOR_SIMULADO=true`) para o fluxo completo poder ser visto sem integração real. Ele responde pelo último dígito da chave:

| Último dígito | Resultado do provedor | Estado final |
|---|---|---|
| `1` | nota cancelada | `REJEITADA` (`NOTA_CANCELADA`) |
| `2` | sem CNPJ | `REJEITADA` (`DADOS_INCOMPLETOS: cnpj`) |
| outro | completo | `APROVADA` |

Ele publica cada resultado **duas vezes**, para mostrar a idempotência nos logs (`PROCESSADA` e depois `DUPLICADA`).

```bash
curl -s -X POST localhost:3000/notas -H 'content-type: application/json' \
  -d '{"chaveAcesso":"35261212345678000195550010000000110000000000"}'
# 201 {"id":"…","status":"ANALISE","aprovadaEm":null,…}

curl -s localhost:3000/notas/<id>
# depois de ~1s: {"status":"APROVADA","aprovadaEm":"…",…}
```

Para desligar o simulador: `PROVEDOR_SIMULADO=false docker compose up`.

### API

| Método | Rota | Resposta |
|---|---|---|
| `POST` | `/notas` `{"chaveAcesso": "<44 dígitos>"}` | `201` nota criada; `200` nota já existente com essa chave; `400` chave inválida |
| `GET` | `/notas/:id` | `200` nota; `404` inexistente; `400` id que não é UUID |

## Como rodar os testes

```bash
npm ci
npm test            # unitários + integração
npm run test:unit   # só a regra de decisão
npm run test:e2e    # HTTP + Postgres + mensageria
```

Os testes de integração precisam de um PostgreSQL real:

- **Sem `DATABASE_URL`** (padrão): o setup do Jest sobe um PostgreSQL 17 temporário com [`embedded-postgres`](https://github.com/leinelissen/embedded-postgres). Não precisa de Docker.
- **Com o Postgres do compose**: `docker compose up -d postgres` e depois
  `DATABASE_URL=postgres://notas:notas@localhost:5432/notas_test npm test`.
  Use o banco `notas_test`, criado pelo `docker/postgres-init.sql`: os testes fazem `TRUNCATE`.

## O fluxo da nota

```
Cliente            API (request)                  Outbox relay           Broker            Provedor
   │ POST /notas       │                               │                    │                  │
   │──────────────────>│ BEGIN                         │                    │                  │
   │                   │  INSERT notas (ANALISE)       │                    │                  │
   │                   │   ON CONFLICT DO NOTHING      │                    │                  │
   │                   │  INSERT outbox_mensagens      │                    │                  │
   │                   │ COMMIT                        │                    │                  │
   │<── 201 ANALISE ───│                               │                    │                  │
   │                   │                 a cada 1s: SELECT PENDENTE         │                  │
   │                   │                   FOR UPDATE SKIP LOCKED           │                  │
   │                   │                               │── solicitado ─────>│─────────────────>│
   │                   │                               │ PUBLICADA (ou      │                  │
   │                   │                               │ tentativas+1/erro) │                  │
   │                   │                               │                    │<── resultado ────│
   │                   │   Consumer: BEGIN             │                    │  (1 ou mais vezes)
   │                   │    SELECT nota FOR UPDATE ────┼────────────────────┘                  │
   │                   │    INSERT mensagens_processadas ON CONFLICT DO NOTHING                │
   │                   │    decide → APROVADA | REJEITADA(motivo)                              │
   │                   │   COMMIT                                                              │
```

1. **Entrada.** `POST /notas` valida a chave (exatamente 44 dígitos) e, numa única transação, grava a nota em `ANALISE` (sem `aprovada_em`) e a mensagem de ida na tabela `outbox_mensagens`. O request **não fala com o broker nem com o provedor**.
2. **Mesma chave.** `chave_acesso` é `UNIQUE`. O `INSERT … ON CONFLICT DO NOTHING` faz requisições simultâneas convergirem para uma nota só; quem perde a corrida recebe `200` com a nota existente, e só a primeira gera mensagem de ida.
3. **Publicação (outbox).** O `OutboxRelay` publica as mensagens `PENDENTE`. Se o broker falha, a mensagem continua `PENDENTE` com `tentativas` e `ultimo_erro` atualizados e volta na rodada seguinte. A nota continua salva em `ANALISE`: **falha ao publicar não perde a nota nem a aprova**.
4. **Resultado.** O consumidor recebe a mensagem de volta e, numa transação:
   - busca a nota pela chave com `FOR UPDATE`; **se não existe, encerra sem gravar nada** (a mensagem de volta não cria nota);
   - registra o `messageId` em `mensagens_processadas`; **se já estava lá, é reentrega e a nota não muda**;
   - se a nota não está mais em `ANALISE`, não muda (uma nota decidida não volta atrás);
   - senão aplica a regra: **`APROVADA` só com CNPJ, valor, data e `cancelada: false`**; cancelada → `REJEITADA` com `NOTA_CANCELADA`; faltando dados → `REJEITADA` com `DADOS_INCOMPLETOS: <campos>`.
   - O `CHECK` do banco garante que `aprovada_em` só existe em nota `APROVADA` e `motivo_rejeicao` só em nota `REJEITADA`.

A regra de decisão é uma função pura ([`decidir-resultado.ts`](src/notas/dominio/decidir-resultado.ts)), testada sem banco.

## Contrato das mensagens

### Ida — `nota.enriquecimento.solicitado`

Publicada pelo serviço; consumida pelo provedor.

```json
{
  "messageId": "6f1c2a0e-…",
  "notaId": "b7e9d1c4-…",
  "chaveAcesso": "35261212345678000195550010000000110000000000"
}
```

| Campo | Tipo | Observação |
|---|---|---|
| `messageId` | UUID | id da linha na outbox; o mesmo em toda reentrega |
| `notaId` | UUID | id da nota |
| `chaveAcesso` | string, 44 dígitos | |

Entrega **pelo menos uma vez**: se o broker aceitar e a marcação como `PUBLICADA` falhar, a mesma mensagem sai de novo, com o mesmo `messageId`.

### Volta — `nota.enriquecimento.resultado`

Publicada pelo provedor; consumida pelo serviço.

```json
{
  "messageId": "0d2e…",
  "chaveAcesso": "35261212345678000195550010000000110000000000",
  "cnpj": "12345678000195",
  "valor": "1500.75",
  "dataEmissao": "2026-12-01T10:30:00-03:00",
  "cancelada": false
}
```

| Campo | Tipo | Obrigatório para aprovar | Observação |
|---|---|---|---|
| `messageId` | string | sim, para ser consumida | chave de idempotência; sem ele a mensagem é descartada |
| `chaveAcesso` | string | sim, para ser consumida | liga o resultado à nota |
| `cnpj` | string \| null | sim | |
| `valor` | string decimal \| null | sim | texto (`"1500.75"`) para não perder precisão; até 2 casas |
| `dataEmissao` | ISO 8601 \| null | sim | |
| `cancelada` | boolean | sim, e `false` | ausente conta como dado incompleto: sem saber se está cancelada, não aprova |

Valor fora do formato decimal ou data ilegível contam como ausentes.

## Estrutura

```
src/
  mensageria/        contratos, porta MessageBroker, broker em processo, outbox e relay
  notas/             controller, service (entrada), consumer (resultado), entidades
    dominio/         regra de decisão (pura)
  provedor-simulado/ só para demonstração local
  migrations/        schema inicial
test/
  notas.e2e-spec.ts  testes de integração (HTTP + Postgres + mensageria)
  support/           app de teste e provedor simulado dos testes
```

## O que os testes mostram

| Exigência | Teste |
|---|---|
| Criação em `ANALISE` e mensagem de ida | `criação da nota e mensagem de ida` |
| Aprovação só depois de resultado completo | `aprovação` |
| Rejeição: cancelada ou incompleta | `rejeição` + testes unitários de `decidirResultado` |
| Duas requisições com a mesma chave | `mesma chave em duas requisições` (sequencial e 5 simultâneas) |
| Mesma mensagem de volta entregue duas vezes | `mensagem de volta` (sequencial e simultânea) |
| Falha ao publicar e reentrega | `falha ao publicar` |
| Chave inexistente não cria nota | `mensagem de volta › não cria nota quando a chave não existe` |

No teste, o provedor ([`test/support/provedor-simulado.ts`](test/support/provedor-simulado.ts)) só fala com o serviço pelo broker: assina a mensagem de ida e publica a de volta. A falha de publicação é simulada fazendo `broker.publish` rejeitar.

## O que ficou de fora, e por quê

- **Broker real (SQS, RabbitMQ, Kafka).** Fora do escopo pedido. `MessageBroker` é uma porta; a implementação em processo pode ser trocada por um adaptador sem mudar o resto.
- **Reentrega da mensagem de volta quando o consumidor falha.** No broker em processo, um erro no consumidor só volta como rejeição do `publish`. Num broker real a mensagem não seria confirmada e voltaria; o consumidor já é idempotente para isso. Também falta uma dead-letter queue.
- **Limite de tentativas e backoff no relay.** Hoje uma mensagem com falha é tentada a cada rodada, sem fim. O próximo passo seria backoff exponencial e um estado `FALHA` depois de N tentativas.
- **Timeout de enriquecimento.** Uma nota cujo resultado nunca chega fica em `ANALISE` para sempre. Faltam um job que reenvie ou expire, e uma métrica de idade das notas em análise.
- **Resultado novo depois da decisão.** Nota decidida não muda, nem com um cancelamento posterior. É a leitura literal das regras; em produção um cancelamento depois da aprovação precisaria de um fluxo próprio.
- **Dígito verificador da chave.** A chave é validada só no formato (44 dígitos). O DV (módulo 11) seria uma melhoria barata, mas exigiria fixtures com chaves válidas.
- **Limpeza** de `outbox_mensagens` publicadas e de `mensagens_processadas` antigas (retenção).
- **Observabilidade, autenticação e paginação/listagem.** Fora do escopo pedido.

## Uso de IA

Usei o Claude Code (Anthropic) do começo ao fim, primeiro nos testes e depois na implementação.

**O que a ferramenta gerou:** a estrutura do projeto, os testes (escritos antes do código e rodados vermelhos), a implementação, as migrations, o Dockerfile, o compose e este README.

**O que foi corrigido durante o desenvolvimento:**
- As versões mais recentes instaladas por padrão não funcionavam juntas: o TypeScript 7 não é suportado pelo `ts-jest`, e o NestJS 12 só funciona como ES Module, o que quebra o Jest em CommonJS. Fixei TypeScript 5, NestJS 11 e TypeORM 0.3.
- O `embedded-postgres` publica todas as versões com tag `beta`, e o `latest` apontava para o PostgreSQL 19 beta. Fixei a 17, a mesma versão do compose.
- O gerador de chaves dos testes produzia 45 caracteres e depois cortava o último, que era justamente a parte que deixava cada chave única. Corrigi para 24 + 20 dígitos.

<!-- TODO antes de entregar: acrescentar aqui o que você revisou e mudou por conta própria. -->
