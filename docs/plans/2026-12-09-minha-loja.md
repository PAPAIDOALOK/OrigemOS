# Minha loja — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Minha loja igual aos prints do 360giro (Balcão, Loja online, Categorias, Galeria, Taxa e área), com o QR do balcão e o QR de cada mesa funcionando pelo Wi-Fi da loja: o cliente pede pelo celular num app novo (`apps/cardapio`) e o pedido entra no caixa pelo mesmo `executarComando`.

**Architecture:**
- **core:**
  - `Origem` ganha `'cliente'`, com permissões restritas no `decidir`;
  - novo `minhaLoja/` com funções puras: configuração (eventos, vale a última), horário do balcão, visibilidade no cardápio, categorias organizadas, cardápio público e desempenho.
- **db:**
  - `minhaLoja.ts` com os comandos idempotentes dos eventos novos e as leituras;
  - `pedidoCliente.ts` monta abrir + lançar com o autor "Cliente (QR)".
- **caixa main:**
  - rotas `/api/cliente/*` no servidor da loja;
  - `/cardapio/` estático;
  - fotos em `userData/fotos`;
  - IPC das telas.
- **caixa renderer:** `telas/minhaLoja/`.
- **Sem migração** (SQLite v9).

**Tech Stack:** TypeScript, pnpm, Vitest, node:sqlite, Electron, React 19, Vite, `qrcode` (já no caixa), Leaflet (novo, só na tela Taxa e área).

**Spec:** `docs/specs/2026-12-09-minha-loja-design.md`. Ler a spec inteira, inclusive "Decisões de quem escreveu".

## Global Constraints
- **Repositório:** branch `feat/painel-dono`, LF e nunca push.
- **Valores:** centavos inteiros; eventos nunca editados.
- **Visual:** cores só por variáveis do tema (paleta Origem) e textos literais dos prints e da spec.
- **Reuso:** reusar e não copiar. A sequência de escolhas é o `LancarItem` de `@origem/ui`, o período é o `SeletorPeriodo` dos Relatórios, e o CSV é o `telas/csv.ts`.
- **Comandos:** todo comando novo é idempotente pelo id (padrão `definirTaxasMaquininha` em `packages/db/src/relatorios.ts`).
- **O cliente é anônimo:**
  - as respostas de `/api/cliente/*` nunca trazem custo, saldo em número, pessoas, outras comandas, configuração nem token de outra mesa;
  - o servidor nunca loga corpo nem cabeçalhos.
- **Pessoa "Cliente (QR)":** é a constante `CLIENTE_QR` (id `cliente-qr`, nome `Cliente (QR)`, gerente false). Nunca é gravada em pessoas e é recusada no login.
- **Limites:**
  - 5 pedidos por minuto por IP e 120 pedidos por minuto no total;
  - 60 consultas por minuto por IP;
  - 30 unidades e 40 linhas por pedido;
  - corpo até 32 KB;
  - observação até 140 letras e nome de 1 a 40;
  - foto JPG, PNG ou WEBP até 5 MB, reduzida para no máximo 800 px.

## Review Focus
1. **Preço do celular nunca vale:**
   - o corpo do pedido traz só `produtoId`, `quantidade`, `escolhas` e `observacao`;
   - o caixa compara o total recalculado com o `totalVistoCentavos` enviado;
   - se diferir, o pedido é recusado com `O preço de X mudou: confira a sacola` e nada é gravado. Teste na Task 1.
2. **Esgotou entre ver e enviar:** o pedido inteiro é recusado com `X acabou: tire da sacola` e nada é gravado. Produto por peso, inativo ou fora do cardápio do balcão é recusado como "não está no cardápio". Teste na Task 1.
3. **Origem `cliente`:**
   - pode `abrir` (balcão com nome, ou mesa) e `lancar`;
   - `pagar`, `fechar`, `cancelar_item`, `aplicar_desconto`, `mudar_status_pedido` e os outros recusam com `Só o caixa pode fazer isso`.
   - Repetir o mesmo `comandoId` não duplica.
   - Teste na Task 1.
4. **Mesa e balcão:**
   - mesa com duas comandas abertas → o pedido cai na aberta primeiro;
   - mesa sem comanda → abre uma com `qr: 'mesa'`;
   - caixa fechado → `O caixa está fechado agora`;
   - balcão fora do horário → `Balcão fechado agora`;
   - horário que vira a noite (22:00–02:00) aberto à 01:00 de sábado, contando como sexta, no fuso da loja.
   - Teste nas Tasks 1 e 2.
5. **Rotas do cliente:**
   - token de mesa errado → 403 `Este QR não vale mais. Chame o garçom`;
   - `GET /api/cliente/pedido/:id` de um id que não é de pedido do QR → 404;
   - `/api/comandas` sem login do garçom continua 401;
   - o 6º pedido no minuto do mesmo IP → 429.
   - Teste na Task 3.

---

### Task 1: core + db — origem cliente e o pedido do cliente
**Files:**
- core `comanda/comandos.ts` (`Origem`, permissões), `comanda/tipos.ts` (`comanda_aberta.qr?: 'balcao' | 'mesa'`, `telefone?: string`), `comanda/estado.ts` (guardar `qr` e `telefone`), novo `comanda/cliente.ts` (`CLIENTE_QR`);
- db novo `pedidoCliente.ts`, `index.ts`;
- testes `packages/core/test/cliente.test.ts` e `packages/db/test/pedidoCliente.test.ts`.

**Interfaces:**
- Produces:
  - `export const CLIENTE_QR: Pessoa`.
  - `type PedidoCliente = { pedidoId: string; itens: { produtoId: string; quantidade: number; escolhas?: ItemLancadoEntrada['escolhas']; observacao?: string }[]; totalVistoCentavos: number; nome?: string; telefone?: string }`.
  - `receberPedidoCliente(db, alvo: { tipo: 'balcao' } | { tipo: 'mesa'; mesaId: string }, p: PedidoCliente, aparelho: string, ctx: Contexto): { comandaId: string; loteId: string; numeroCozinha: number | null; jaExecutado: boolean }`. Usa `executarComando` com `comandoId` `cliente:<pedidoId>`; o `loteId` é o `pedidoId`.
  - `statusPedidoCliente(db, lojaId, pedidoId): { numero: number | null; status: 'recebido' | 'em_preparo' | 'pronto' | 'retirado' | 'cancelado'; itens: { nome: string; quantidade: number }[] } | null` (null se o lote não veio do QR).
  - `MSG_CAIXA_FECHADO = 'O caixa está fechado agora'`.
- [ ] Testes: Review Focus 1, 2, 3 e 4 (menos o horário). Também:
  - no balcão, o nome repetido abre `C: N <nome>` sem recusar;
  - o `telefone` fica na comanda;
  - o status: novo → `recebido`, em_preparo → `em_preparo`, o status depois do preparo → `pronto`, comanda fechada → `retirado` e todos os itens cancelados → `cancelado`.
- [ ] FAIL → implementar → PASS; `pnpm vitest run` e `pnpm -r typecheck`.
- [ ] Commit `feat: pedido do cliente pelo QR (origem cliente)`.

### Task 2: core + db — configuração da Minha loja, categorias, visibilidade, fotos, desempenho
**Files:**
- core `comanda/tipos.ts` (eventos `minha_loja_configurada`, `tokens_mesas_definidos`, `cardapio_visibilidade`, `categorias_organizadas` e `foto_produto_trocada`, com os campos da spec "Onde guarda");
- core novos `minhaLoja/config.ts`, `minhaLoja/horario.ts`, `minhaLoja/cardapio.ts`, `minhaLoja/categorias.ts`, `minhaLoja/desempenho.ts`;
- db novo `minhaLoja.ts`;
- testes.

**Interfaces:**
- Produces:
  - **Tipos e funções puras:**
    - `type HorarioBalcao = Record<0|1|2|3|4|5|6, { modo: 'fechado' | 'dia_todo' | 'horario'; inicio: string; fim: string }>` (0 = domingo); padrão: todos `dia_todo`.
    - `balcaoAberto(h: HorarioBalcao, agora: string, fuso: string): { aberto: boolean; texto: string }`, com o texto `Balcão aberto · hoje 24 horas`, `Balcão aberto · hoje 18h às 02h` ou `Balcão fechado agora`.
    - `type ConfigMinhaLoja` (a spec, com os padrões) e `configMinhaLoja(eventos): ConfigMinhaLoja`, que junta as definições parciais em ordem.
  - **db, comandos:**
    - `configurarMinhaLoja(db, { configId, parcial }, autor, ctx)`: o Wi-Fi, o horário, o `aceitarPedidos` e o `online.entrega` exigem gerente; o resto, operador.
    - `trocarTokensMesas(db, { trocaId }, autor, ctx)`: gerente, 16 bytes base64url por mesa ativa; mesa nova sem token ganha uma na leitura.
    - `tokensDasMesas(db, lojaId): Map<mesaId, token>`.
    - `mesaDoToken(db, lojaId, token): string | null` (com `timingSafeEqual`).
    - `definirVisibilidade(db, { visId, produtoId, balcao?, online? }, autor, ctx)`.
    - `organizarCategorias(db, { orgId, departamentos, vazias }, autor, ctx)`.
    - `renomearCategoria(db, { de, para, comandoId }, autor, ctx)`, pelo mesmo caminho de salvar produto.
    - `apagarCategoria`: gerente e só vazia.
    - `registrarFotoTrocada(db, { fotoId, produtoId, removida }, autor, ctx)`.
  - **db, leituras:**
    - `categoriasDaLoja(db, lojaId): { departamentos: { nome: string; categorias: { nome: string; produtos: number }[] }[]; vazias: number }`. As categorias dos produtos entram sozinhas em "Outros departamentos".
    - `cardapioPublico(db, lojaId, canal: 'balcao', agora): { departamentos: { nome; categorias: { nome; produtos: ProdutoCardapio[] }[] }[] }`.
      - `ProdutoCardapio = { id, nome, precoCentavos, promocao: { precoCentavos } | null, leveN: string | null, esgotado: boolean, temFoto: boolean, escolhas: ... }`;
      - sem custo e sem saldo;
      - por peso nunca entra;
      - `esgotado` pela mesma regra do PDV;
      - com "Mostrar esgotados" desligado, o esgotado sai.
    - `desempenhoBalcao(db, lojaId, de, ate): { pedidos; retirados; faturamentoCentavos; ticketCentavos | null; porDia: { dia, pedidos, centavos }[]; mesas: { pedidos; centavos } }`. Usa as vendas dos Relatórios (`partilharVenda`), filtrando `qr`.
    - `pedidosBalcaoAbertos(db, lojaId): number`.
- [ ] Testes:
  - Review Focus 4 (horário que vira a noite, fuso);
  - a configuração parcial juntando duas definições;
  - o Wi-Fi sem gerente → recusa;
  - o token trocado não vale mais;
  - a visibilidade tira o produto do cardápio;
  - por peso nunca aparece;
  - o cardápio sem `custo` nem `saldo` (teste nas chaves do JSON);
  - a categoria renomeada muda os produtos;
  - apagar categoria com produto → recusa;
  - o desempenho com um pedido QR do balcão fechado, um aberto e um da mesa.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat: minha loja — configuração, categorias, cardápio e desempenho`.

### Task 3: servidor da loja — rotas do cliente, fotos e `/cardapio/`
**Files:**
- `apps/caixa/src/main/servidor.ts`: as rotas e a pasta `pastaCardapio` servida em `/cardapio/`, com CSP `default-src 'self'; img-src 'self' data:`;
- novo `apps/caixa/src/main/fotos.ts`;
- novo `apps/caixa/src/main/cliente.ts` (rotas e limitadores);
- `main/index.ts` (`pastaCardapio`);
- `apps/caixa/package.json` (build do `cardapio`);
- teste `apps/caixa/test/cliente-servidor.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 e 2.
- Produces:
  - **Rotas:**
    - `GET /api/cliente/cardapio?m=<token>` → `{ loja: { nome }, alvo: { tipo: 'balcao' } | { tipo: 'mesa'; numero: number }, aberto: boolean, textoStatus: string, aceitaPedidos: boolean, cardapio }`;
    - `POST /api/cliente/pedido?m=<token>` com o corpo `PedidoCliente` → `{ pedidoId, numero }`;
    - `GET /api/cliente/pedido/:id` → `statusPedidoCliente`;
    - `GET /cardapio/fotos/<produtoId>.jpg`.
  - **Fotos** (`fotos.ts`):
    - `salvarFoto(pasta, produtoId, bytes: Buffer): void`, que recebe o JPG já reduzido no renderer e checa o tamanho e a assinatura JPG;
    - `removerFoto(pasta, produtoId)`;
    - `temFoto`.
  - **Aviso:** ao receber pedido de mesa, `avisar({ tipo: 'pedido_qr', mesa: numero })` pelo WebSocket que já existe.
  - **Recusas:**
    - `aceitarPedidos` desligado → 403 `Pedidos pelo QR estão desligados`;
    - token inválido → 403 (texto da spec).
- [ ] Testes: Review Focus 5. Também:
  - o corpo acima de 32 KB → 413;
  - as 31 unidades → 422;
  - o id de produto com `../` na rota da foto → 404;
  - nenhuma rota do cliente devolve `custo` (busca no JSON).
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): rotas do cliente no servidor da loja`.

### Task 4: app `apps/cardapio` (o cardápio no celular)
**Files:**
- novo `apps/cardapio/` copiando a estrutura de `apps/painel` (package.json, vite com `base: '/cardapio/'`, tsconfig, estilo com a paleta Origem);
- `src/App.tsx`, `src/api.ts`, `src/Sacola.tsx`, `src/Acompanhar.tsx`;
- testes em `apps/cardapio/test/`.

**Interfaces:**
- Consumes: as rotas da Task 3, mais `LancarItem`, `temEscolhas` e `textoPreco` de `@origem/ui`.
- [ ] Testes:
  - os departamentos e as categorias em pílulas, a busca, o preço riscado na promoção e o rótulo Leve N;
  - o `Esgotado` não deixa pôr na sacola;
  - um produto com escolhas abre o `LancarItem`;
  - no balcão, o envio exige o nome (1 a 40) e o telefone é opcional;
  - na mesa, não pede nome;
  - o `totalVistoCentavos` é enviado;
  - o erro 422 mostra a mensagem e mantém a sacola;
  - depois de enviar, no balcão, mostra `Pedido N recebido` e consulta o status a cada 5 s (fake timers) até `Retirado`;
  - o pedido em andamento é lembrado no localStorage por 12 h;
  - fechado → `Balcão fechado agora`, sem o botão de enviar;
  - o 403 do token mostra o texto da spec.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(cardapio): cardápio no celular`.

### Task 5: tela Minha loja — casca e aba Balcão
**Files:**
- `apps/caixa/src/renderer/src/telas/minhaLoja/`:
  - `MinhaLoja.tsx` (pílulas e interruptor `Ativar loja online` com o aviso);
  - `AbaBalcao.tsx`, `Cartaz.tsx` (A4 e PNG), `Personalizar.tsx`, `HorarioBalcao.tsx`, `QrMesas.tsx`;
  - `DesempenhoBalcao.tsx` (cards e barras por dia);
  - `CatalogoBalcao.tsx`.
- `casca/modulos.ts` e `App.tsx`: o subtítulo `N no balcão`.
- IPC em `shared/api.ts`, `preload`, `main/api.ts`: config, tokens, visibilidade, desempenho, endereço do servidor, imprimir (reusar `relatorioPdf.ts`/`printToPDF`) e salvar PNG.
- Testes.

**Interfaces:** consome as Tasks 2 e 3.
- [ ] Testes:
  - os textos literais do print;
  - `copiar`/`abrir`;
  - o aviso do endereço que mudou (`O endereço do caixa mudou. Imprima o cartaz e os QRs das mesas de novo.`);
  - o cartaz com dois QRs quando há Wi-Fi e um quando não há (o texto `WIFI:T:WPA;S:<rede>;P:<senha>;;`, com `;` `,` `:` `\` escapados);
  - o WhatsApp mostra o aviso da spec;
  - o horário e o Wi-Fi pedem PIN de gerente;
  - `Trocar os QRs` pede gerente;
  - o desempenho com `Últimos 7 dias` e `—` sem pedido;
  - o catálogo: o interruptor grava a visibilidade, e o produto por peso mostra `Vendido por peso: só no caixa`.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): minha loja — balcão e QR das mesas`.

### Task 6: abas Categorias e Galeria de imagens
**Files:** `telas/minhaLoja/AbaCategorias.tsx`, `AbaGaleria.tsx`, `reduzirFoto.ts` (canvas, máximo 800 px, JPG 0,85); IPC (salvar e remover foto, categorias); testes.
- [ ] Testes:
  - Categorias:
    - os textos do print;
    - a busca encontra pelo nome do produto;
    - `Apagar as vazias N`;
    - `+ Departamento` e `+ Categoria`;
    - renomear;
    - mover de departamento;
    - arrastar para ordenar grava `categorias_organizadas`.
  - Galeria:
    - o filtro `Sem foto`;
    - um arquivo acima de 5 MB ou num formato errado é recusado com aviso;
    - `Remover` pede confirmação.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): minha loja — categorias e galeria`.

### Task 7: aba Loja online e tela Taxa e área de entrega
**Files:** `telas/minhaLoja/AbaLojaOnline.tsx`, `PedidoMinimo.tsx`, `TaxaEArea.tsx` (Leaflet + tiles OSM, com o CSP do renderer liberando só `https://tile.openstreetmap.org` em img e `https://nominatim.openstreetmap.org` em connect); testes.
- [ ] Testes:
  - os textos e vazios literais do print;
  - o pedido mínimo grava;
  - o "no ar" grava `online` separado do balcão;
  - Taxa e área:
    - troca `Por faixa de km` / `Fixa + por km`;
    - raio;
    - `Tudo salvo` / `Alterações não salvas`;
    - Salvar pede o gerente;
    - aviso amarelo enquanto a taxa não foi definida;
    - sem internet → `O mapa precisa de internet` (Leaflet mockado nos testes).
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): minha loja — loja online e taxa e área`.

### Task 8: integrações, prévia e DECISOES
**Files:**
- Pedidos & Delivery: etiqueta `QR` e `Balcão · <nome>`;
- detalhe da comanda: telefone;
- Relatórios: "Cliente (QR)" em Garçons e no detalhe;
- app do garçom: aviso `Pedido do QR na Mesa N`;
- caixa: o mesmo aviso como toast;
- prévia `.previa` com dados de Minha loja;
- `docs/DECISOES.md`, seção "Minha loja", com a recomendação de fixar o IP no roteador.
- [ ] Testes:
  - a etiqueta QR no quadro;
  - o aviso no garçom ao receber `pedido_qr`;
  - "Cliente (QR)" nos Relatórios.
- [ ] `pnpm vitest run` e `pnpm -r typecheck`.
- [ ] Commit. O controller tira os prints (agent-browser).
