# Caixa + Comandas + Garçom no celular — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parte 2 do sistema da Origem: comandas de mesa e cartão, garçom lançando pelo celular no Wi-Fi da loja, pedido impresso na cozinha, fechamento com as 4 formas de divisão, sessão de caixa e preço de atacado. Cada item lançado baixa o estoque da parte 1.

**Architecture:** Comandas e caixa são um **livro de eventos** que só cresce (como os movimentos da parte 1): cada ação gera eventos com UUID, e o estado de uma comanda ou sessão é calculado a partir deles por funções puras no `core`. O serviço `executarComando` no `db` valida, grava os eventos, baixa ou devolve o estoque e enfileira a impressão numa transação só. O processo principal do Electron sobe um servidor HTTP + WebSocket na rede local que serve o app do garçom (`apps/garcom`) e a mesma API; toda mudança é avisada a todas as telas.

**Tech Stack:** o da parte 1 (TypeScript strict, pnpm, Vitest, `node:sqlite`, Electron + electron-vite, React, Supabase) + `ws` (WebSocket), `qrcode` (QR do endereço), Vite para `apps/garcom`. Impressão ESC/POS gerada à mão (sem biblioteca); transporte de rede por `node:net`, USB pelo spooler do Windows via PowerShell.

**Spec:** `docs/specs/2026-11-28-caixa-comandas-design.md` (e as regras da parte 1 em `docs/specs/2026-11-27-estoque-ficha-tecnica-design.md`).

## Global Constraints

- Branch `feat/caixa-comandas`, criado a partir de `feat/estoque-ficha-tecnica` (a parte 1 ainda não está no `main`).
- Todas as constraints da parte 1 continuam: centavos inteiros, `lojaId` em todo registro, **nunca bloquear venda por estoque**, UUID gerado no aparelho, reenviar não duplica, textos em pt-BR.
- **Nada é apagado nem editado** em comandas, itens, pagamentos e sessões: toda correção é um evento novo.
- Formas de pagamento: `dinheiro` | `pix` | `debito` | `credito` | `fiado`. `fiado` existe no tipo, mas nenhuma tela oferece (parte 3).
- Sem taxa de serviço.
- Só o caixa (PC) recebe, estorna, reabre e fecha. O celular nunca recebe pagamento.
- Cancelar item impresso, reabrir comanda e cancelar comanda inteira exigem PIN de gerente.
- PIN guardado só como hash `scrypt` com sal (`node:crypto`). Nunca em texto nem em log.
- O servidor da loja só aceita aparelho aprovado no caixa + pessoa logada com PIN.
- A loja funciona sem impressora cadastrada e sem Supabase configurado.

## Review Focus

1. **Mesmo lançamento enviado duas vezes** (toque duplo, reenvio após cair o Wi-Fi): um só item e uma só baixa. Teste na Task 5.
2. **Cancelamento ou transferência que deixa o pago maior que o total** (pagamento genérico de R$ 50 e depois cancelam itens): a conta mostra "crédito do cliente R$ X" e não fecha até estornar a diferença. Teste na Task 2.
3. **Dois aparelhos mexendo na mesma comanda ao mesmo tempo** (garçom lança enquanto o caixa transfere): os dois comandos passam em ordem e o segundo é validado contra o estado novo. Teste na Task 5.
4. **Impressora desligada ou sem papel no meio do movimento**: o lançamento grava, o pedido fica na fila com erro visível e sai uma vez só quando volta. Teste na Task 7.
5. **Cartão com número já aberto, ou mesa inexistente**: erro claro, nenhuma comanda criada. Teste na Task 3.

---

### Task 1: Tipos e estado da comanda (core)

**Files:**
- Create: `packages/core/src/comanda/tipos.ts`, `packages/core/src/comanda/estado.ts`, `packages/core/src/comanda/index.ts`
- Modify: `packages/core/src/index.ts` (exportar `./comanda`)
- Test: `packages/core/test/comanda-estado.test.ts`

**Interfaces:**
- Produces (em `tipos.ts`):
  ```ts
  type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado';
  interface Pessoa { id: string; lojaId: string; nome: string; gerente: boolean; ativo: boolean; atualizadoEm: string } // PIN fica só no db
  interface Mesa { id: string; lojaId: string; numero: number; nome: string | null; ativo: boolean; atualizadoEm: string }
  interface ItemLancado { id: string; produtoId: string; quantidade: number; escolhas: Record<string, string[]>; observacao: string }
  type Evento = { id: string; lojaId: string; comandaId: string | null; sessaoId: string | null; pessoaId: string; aparelho: string; criadoEm: string } & (
    | { tipo: 'comanda_aberta'; mesaId: string | null; cartao: number | null }
    | { tipo: 'itens_lancados'; loteId: string; itens: ItemLancado[] }
    | { tipo: 'item_cancelado'; itemId: string; motivo: string; gerenteId: string | null }
    | { tipo: 'itens_transferidos'; itens: { itemId: string; quantidade: number; novoItemId: string }[]; paraComandaId: string }
    | { tipo: 'mesa_trocada'; mesaId: string | null }
    | { tipo: 'pagamento'; pagamentoId: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null;
        itens: { itemId: string; quantidade: number; precoUnitarioCentavos: number }[] }
    | { tipo: 'pagamento_estornado'; pagamentoId: string; motivo: string }
    | { tipo: 'comanda_fechada' }
    | { tipo: 'comanda_reaberta'; motivo: string; gerenteId: string }
    | { tipo: 'comanda_cancelada'; motivo: string; gerenteId: string }
    | { tipo: 'caixa_aberto'; trocoCentavos: number }
    | { tipo: 'sangria' | 'suprimento'; valorCentavos: number; motivo: string }
    | { tipo: 'caixa_fechado'; contadoDinheiroCentavos: number }
  );
  ```
- Produces (em `estado.ts`):
  ```ts
  interface ItemComanda extends ItemLancado { pessoaId: string; lancadoEm: string; cancelado: boolean; pagas: { quantidade: number; precoUnitarioCentavos: number; pagamentoId: string }[] }
  interface PagamentoComanda { id: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null; estornado: boolean; sessaoId: string }
  interface EstadoComanda { id: string; mesaId: string | null; cartao: number | null; situacao: 'aberta' | 'fechada' | 'cancelada';
    abertaEm: string; abertaPor: string; fechadaNaSessao: string | null; itens: ItemComanda[]; pagamentos: PagamentoComanda[] }
  function estadoComanda(eventos: Evento[]): EstadoComanda   // eventos de UMA comanda, em ordem de gravação
  ```

- [ ] **Step 1:** Escrever testes de `estadoComanda`: `abre por cartão`, `lança dois itens e cancela um (cancelado=true, continua na lista)`, `transferir 2 de 5 sai como novo item com novoItemId na comanda destino e deixa 3 na origem` (o estado da **origem** reduz a quantidade; a comanda destino recebe o item pelo evento gravado com `comandaId` do destino — o mesmo evento é gravado nas duas, ver Task 5), `pagamento por itens marca pagas com o preço congelado`, `estorno marca estornado=true e libera as pagas daquele pagamento`, `fechada → reaberta → aberta`, `cancelada`.
- [ ] **Step 2:** Rodar `pnpm vitest run packages/core/test/comanda-estado.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar os tipos e `estadoComanda` como redução pura dos eventos. Evento `itens_transferidos` visto pela comanda de origem tira a quantidade; visto pela de destino (`paraComandaId === id`) cria itens com `novoItemId`, mesmo produto/escolhas/observação/pessoa.
- [ ] **Step 4:** Rodar o mesmo comando. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): eventos e estado da comanda`.

### Task 2: Preço de atacado e contas (core)

**Files:**
- Create: `packages/core/src/comanda/conta.ts`
- Test: `packages/core/test/comanda-conta.test.ts`

**Interfaces:**
- Consumes: `EstadoComanda`, `Produto.faixasPreco`, `Produto.ficha.grupos[].opcoes[].acrescimoCentavos` (parte 1).
- Produces:
  ```ts
  function precoFaixa(produto: Produto, quantidadeTotal: number): number  // centavos por unidade
  interface LinhaConta { itemId: string; quantidadeAberta: number; precoUnitarioCentavos: number; totalAbertoCentavos: number; totalPagoPorItemCentavos: number }
  interface Conta { linhas: LinhaConta[]; totalCentavos: number; pagoCentavos: number; restanteCentavos: number; creditoCentavos: number }
  function calcularConta(c: EstadoComanda, produtos: Map<string, Produto>): Conta
  function dividirIgual(valorCentavos: number, pessoas: number): number[]
  function aplicarPagamento(restanteCentavos: number, forma: FormaPagamento, valorCentavos: number, recebidoCentavos: number | null): { valorCentavos: number; trocoCentavos: number }
  ```

- [ ] **Step 1:** Testes:
  - `precoFaixa`: lata R$ 5,00 com faixa `{aPartirDe: 6, precoUnitarioCentavos: 450}` → 5 un = 500, 6 un = 450, 12 un = 450; sem faixas = preço base.
  - `calcularConta`: 2 + 4 latas em lançamentos diferentes → total 2700; cancelar 1 → 5 a 500 = 2500.
  - acréscimo: copão R$ 20,00 com opção "Lata" +R$ 3,00 → 2300 por unidade, por cima da faixa.
  - congelamento: paga 2 latas por item a 500, depois lança 4 → as 4 a 450, total 1000 + 1800 = 2800, restante 1800.
  - Review Focus 2: pagamento genérico de 5000, depois cancela itens até total 4000 → `restanteCentavos = 0`, `creditoCentavos = 1000`.
  - pagamento estornado não conta em `pagoCentavos`.
  - `dividirIgual(10000, 3)` → `[3333, 3333, 3334]`; `dividirIgual(5, 0)` lança erro.
  - `aplicarPagamento(4500, 'dinheiro', 5000, 5000)` → `{valorCentavos: 4500, trocoCentavos: 500}`; `pix` acima do restante lança erro "Valor maior que o restante"; valor ≤ 0 lança erro.
- [ ] **Step 2:** Rodar `pnpm vitest run packages/core/test/comanda-conta.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. A faixa usa a soma de todas as unidades **não canceladas** do produto na comanda (pagas ou não); só as abertas recebem o preço recalculado; `totalCentavos` = pagas congeladas + abertas × (faixa + acréscimos). `creditoCentavos = max(0, pago − total)`.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): conta da comanda com atacado, divisão e troco`.

### Task 3: Comandos e regras (core)

**Files:**
- Create: `packages/core/src/comanda/comandos.ts`
- Test: `packages/core/test/comanda-comandos.test.ts`

**Interfaces:**
- Consumes: Tasks 1 e 2.
- Produces:
  ```ts
  type Origem = 'caixa' | 'celular';
  type Comando =
    | { tipo: 'abrir'; comandaId: string; mesaId: string | null; cartao: number | null }
    | { tipo: 'lancar'; comandaId: string; loteId: string; itens: ItemLancado[] }
    | { tipo: 'cancelar_item'; comandaId: string; itemId: string; motivo: string }
    | { tipo: 'transferir'; comandaId: string; paraComandaId: string; itens: { itemId: string; quantidade: number; novoItemId: string }[] }
    | { tipo: 'juntar'; comandaId: string; paraComandaId: string; novosIds: Record<string, string> }
    | { tipo: 'trocar_mesa'; comandaId: string; mesaId: string | null }
    | { tipo: 'pagar'; comandaId: string; pagamentoId: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null; itens: { itemId: string; quantidade: number }[] }
    | { tipo: 'estornar'; comandaId: string; pagamentoId: string; motivo: string }
    | { tipo: 'fechar'; comandaId: string }
    | { tipo: 'reabrir'; comandaId: string; motivo: string }
    | { tipo: 'cancelar_comanda'; comandaId: string; motivo: string };
  interface Situacao {
    comandas: Map<string, EstadoComanda>;          // as comandas envolvidas no comando
    abertasPorCartao: Map<number, string>; mesas: Map<string, Mesa>; produtos: Map<string, Produto>;
    sessaoAberta: string | null; itensImpressos: Set<string>;
  }
  interface Autor { pessoa: Pessoa; gerente: Pessoa | null; origem: Origem; aparelho: string }
  class ErroComando extends Error {}
  function decidir(cmd: Comando, s: Situacao, autor: Autor, ctx: Contexto): Evento[]
  ```
  `decidir` não faz I/O: valida e devolve os eventos a gravar (com `id: ctx.novoId()`, `sessaoId: s.sessaoAberta`). `juntar` devolve `itens_transferidos` de todos os itens não pagos e não cancelados + `comanda_fechada` da origem.

- [ ] **Step 1:** Testes, um por regra do spec, cada erro com a mensagem exata:
  - `abrir`: cartão já aberto → `Cartão 57 já está aberto`; mesa inexistente → `Mesa não encontrada`; sem mesa e sem cartão → `Informe a mesa ou o cartão`.
  - `lancar` em comanda fechada → `Comanda não está aberta`; grupo obrigatório sem escolha → `Escolha 1 em Álcool` (reusa `ErroEscolha` da parte 1); quantidade não inteira ou ≤ 0 → `Quantidade inválida`.
  - `cancelar_item` sem motivo → `Informe o motivo`; item impresso sem gerente → `Precisa do PIN de um gerente`; item com unidades pagas → `Estorne o pagamento antes de cancelar`.
  - `transferir` unidades pagas → `Itens pagos não podem ser transferidos`; destino não aberto → `Comanda de destino não está aberta`; `juntar` com pagamentos válidos na origem → `Estorne os pagamentos antes de juntar`.
  - origem `celular` com `pagar`, `estornar`, `fechar`, `reabrir` → `Só o caixa pode fazer isso`.
  - `pagar` sem sessão → `Abra o caixa antes de receber`; usa `aplicarPagamento` e grava `precoUnitarioCentavos` de cada item pela conta atual.
  - `fechar` com restante > 0 → `Ainda falta R$ 12,00`; com crédito > 0 → `Há crédito de R$ 10,00: estorne a diferença`.
  - `reabrir` sem gerente → `Precisa do PIN de um gerente`; comanda fechada noutra sessão → `O caixa em que ela fechou já foi fechado`.
  - `cancelar_comanda` com pagamento válido → `Estorne os pagamentos antes de cancelar`; gera `comanda_cancelada` (os itens viram cancelados pelo estado).
- [ ] **Step 2:** Rodar `pnpm vitest run packages/core/test/comanda-comandos.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `decidir`.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): comandos da comanda com regras e permissões`.

### Task 4: Sessão de caixa (core)

**Files:**
- Create: `packages/core/src/comanda/caixa.ts`
- Test: `packages/core/test/caixa-sessao.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type ComandoCaixa = { tipo: 'abrir_caixa'; sessaoId: string; trocoCentavos: number }
    | { tipo: 'sangria' | 'suprimento'; valorCentavos: number; motivo: string }
    | { tipo: 'fechar_caixa'; contadoDinheiroCentavos: number };
  interface ResumoSessao { sessaoId: string; abertaEm: string; operadorId: string; trocoCentavos: number;
    porForma: Record<FormaPagamento, number>; sangriasCentavos: number; suprimentosCentavos: number;
    esperadoDinheiroCentavos: number; contadoDinheiroCentavos: number | null; diferencaCentavos: number | null; fechada: boolean }
  function resumoSessao(eventos: Evento[]): ResumoSessao       // todos os eventos com aquele sessaoId
  function decidirCaixa(cmd: ComandoCaixa, sessaoAberta: ResumoSessao | null, autor: Autor, ctx: Contexto): Evento[]
  ```
- [ ] **Step 1:** Testes: troco 10000 + dinheiro 4500 + sangria 2000 + suprimento 500 → esperado 13000; pagamento estornado sai de `porForma`; contado 12900 → diferença −100; abrir com caixa já aberto → `Já existe um caixa aberto`; sangria sem caixa → `Abra o caixa antes`; qualquer comando de caixa vindo do `celular` → `Só o caixa pode fazer isso`; fechar não exige que as comandas estejam fechadas.
- [ ] **Step 2:** Rodar `pnpm vitest run packages/core/test/caixa-sessao.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(core): sessão de caixa com sangria, suprimento e conferência`.

### Task 5: Banco: eventos, cadastros e `executarComando` (db)

**Files:**
- Modify: `packages/db/src/schema.ts` (nova migração no fim de `MIGRACOES`)
- Create: `packages/db/src/comandas.ts`, `packages/db/src/pessoas.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/comandas.test.ts`, `packages/db/test/pessoas.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4; `registrarVenda` (parte 1) e `repo.listarMovimentos`/`inserirMovimentos`.
- Tabelas novas: `eventos` (id PK, loja_id, comanda_id, sessao_id, tipo, dados JSON, pessoa_id, aparelho, criado_em, sincronizado; índices em comanda_id e sessao_id); `pessoas` (+ `pin_hash`, `pin_sal`); `mesas`; `aparelhos` (id, nome, token_hash, aprovado, criado_em); `impressoras` (id, nome, tipo `rede`|`windows`, endereco, largura 58|80, papel `cozinha`|`caixa`, gaveta); `categorias_cozinha` (categoria PK); `fila_impressao` (id PK, impressora_id nullable, papel, conteudo BLOB, estado `pendente`|`impresso`|`erro`, tentativas, erro, criado_em). Só `eventos` vai para a nuvem.
- Produces (`comandas.ts`):
  ```ts
  function executarComando(db: SqlDriver, cmd: Comando, autor: Autor, ctx: Contexto): { eventos: Evento[]; avisos: Aviso[]; jaExecutado: boolean; comandasAlteradas: string[] }
  function executarComandoCaixa(db: SqlDriver, cmd: ComandoCaixa, autor: Autor, ctx: Contexto): { eventos: Evento[]; resumo: ResumoSessao }
  function lerComanda(db: SqlDriver, lojaId: string, comandaId: string): EstadoComanda | undefined
  function comandasAbertas(db: SqlDriver, lojaId: string): EstadoComanda[]
  function sessaoAberta(db: SqlDriver, lojaId: string): ResumoSessao | null
  ```
- Produces (`pessoas.ts`):
  ```ts
  function salvarPessoa(db: SqlDriver, p: Pessoa, pin: string | null): void   // pin: 4 a 6 dígitos; null mantém o atual
  function conferirPin(db: SqlDriver, lojaId: string, pin: string): Pessoa | null  // scrypt + timingSafeEqual
  function salvarMesa / listarMesas / listarPessoas / salvarImpressora / listarImpressoras / definirCategoriasCozinha / categoriasCozinha
  ```

- [ ] **Step 1:** Testes em `comandas.test.ts` (banco `:memory:` com o cardápio de teste da parte 1):
  - **Review Focus 1:** `lancar` com o mesmo `loteId` duas vezes → segundo retorna `jaExecutado: true`, um item, uma baixa (`listarMovimentos` por referência do item = 1 conjunto).
  - cada item lançado baixa o estoque com `referencia = itemId` (reusa `registrarVenda` com `id = itemId`); estoque zerado não bloqueia e devolve aviso `estoque_negativo`.
  - `cancelar_item` grava movimentos com quantidades opostas aos da baixa, `referencia = cancelamento:<itemId>`; o saldo volta ao de antes.
  - transferir/juntar/trocar de mesa não cria movimentos.
  - `itens_transferidos` é gravado uma vez por comanda envolvida (mesmo conteúdo, `comandaId` diferente, ids diferentes); `lerComanda` das duas reflete a mudança.
  - **Review Focus 3:** comando A transfere um item e comando B (montado antes, com o estado velho) cancela o mesmo item → B é validado contra o estado novo e falha com `Item não está nesta comanda`.
  - lançar com itens de categoria em `categorias_cozinha` cria 1 linha em `fila_impressao` (id = `loteId`, papel `cozinha`); sem item de cozinha, nenhuma; cancelar item impresso cria linha de cancelamento.
  - Idempotência dos demais comandos pelo id que o cliente manda (`comandaId` em `abrir`, `pagamentoId` em `pagar`): repetir → `jaExecutado: true`.
- [ ] **Step 2:** Testes em `pessoas.test.ts`: PIN certo devolve a pessoa; errado → null; PIN com 3 ou 7 dígitos ou letras → erro `PIN deve ter de 4 a 6 números`; dois ativos com o mesmo PIN → erro `PIN já usado por outra pessoa`; o banco não contém o PIN em texto.
- [ ] **Step 3:** Rodar `pnpm vitest run packages/db`. Esperado: os novos FAIL, os antigos PASS.
- [ ] **Step 4:** Implementar a migração e os serviços. `executarComando` roda tudo em `db.transaction`: lê o estado das comandas envolvidas, chama `decidir`, grava eventos, aplica estoque e enfileira impressão. O conteúdo da impressão vem da Task 7 (`montarPedidoCozinha`); até lá, a fila grava o JSON do pedido e a Task 7 troca para bytes ESC/POS.
- [ ] **Step 5:** Rodar `pnpm vitest run packages/db`. Esperado: tudo PASS.
- [ ] **Step 6:** Commit `feat(db): livro de eventos das comandas, cadastros e PIN`.

### Task 6: Sincronizar eventos com o Supabase (sync)

**Files:**
- Create: `supabase/migrations/0002_comandas.sql`
- Modify: `packages/sync/src/remoto.ts`, `packages/sync/src/supabase.ts`, `packages/sync/src/sincronizar.ts`
- Test: `packages/sync/test/eventos.test.ts`

**Interfaces:**
- Consumes: tabela `eventos` (Task 5).
- Produces: `Remoto.enviarEventos(linhas): Promise<void>` e `Remoto.baixarEventos(lojaId, pagina, tamanho): Promise<LinhaEvento[]>`; `sincronizar` passa a enviar eventos pendentes depois dos movimentos; `restaurarMovimentos` também restaura eventos (mesmas regras da parte 1, inclusive bloqueio enquanto restaura).
- [ ] **Step 1:** Testes com o `Remoto` falso da parte 1: pendentes enviados e marcados; reenvio não duplica; reinstalação restaura os eventos e `comandasAbertas` volta igual.
- [ ] **Step 2:** Rodar `pnpm vitest run packages/sync`. Esperado: FAIL nos novos.
- [ ] **Step 3:** Implementar. Migração: tabela `eventos` com `primary key (loja_id, id)`, RLS por `membros` igual a `movimentos`, upsert `ignoreDuplicates`, **sem** política de UPDATE e DELETE.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(sync): eventos das comandas vão para a nuvem`.

### Task 7: Impressão ESC/POS e fila (novo pacote)

**Files:**
- Create: `packages/impressao/package.json`, `tsconfig.json`, `src/escpos.ts`, `src/layouts.ts`, `src/transporte.ts`, `src/fila.ts`, `src/index.ts`
- Test: `packages/impressao/test/layouts.test.ts`, `packages/impressao/test/fila.test.ts`

**Interfaces:**
- Produces:
  ```ts
  function montarPedidoCozinha(p: { comanda: string; garcom: string; hora: string; itens: { quantidade: number; nome: string; escolhas: string[]; observacao: string }[] }, largura: 58 | 80): Uint8Array
  function montarCancelamento(p: { comanda: string; garcom: string; hora: string; item: string; motivo: string }, largura: 58 | 80): Uint8Array
  function montarConferencia(p: { comanda: string; linhas: { quantidade: number; nome: string; totalCentavos: number }[]; totalCentavos: number; pagoCentavos: number; restanteCentavos: number }, largura: 58 | 80): Uint8Array
  interface Transporte { enviar(bytes: Uint8Array): Promise<void> }   // rejeita com Error('Sem papel') | Error('Impressora desligada') | outro
  function transporteRede(host: string, porta?: number): Transporte   // node:net, porta 9100; antes de enviar consulta status (DLE EOT 4)
  function transporteWindows(nomeImpressora: string): Transporte      // PowerShell + winspool (OpenPrinter/WritePrinter, RAW) via Add-Type
  function processarFila(db: SqlDriver, transportes: (impressoraId: string) => Transporte | null): Promise<{ impressos: number; erros: number }>
  ```
  `layouts` trocam acentos por equivalentes ASCII (codepage segura), cortam linhas na largura (58 mm = 32 colunas, 80 mm = 48) e terminam com corte de papel. Comanda impressa como `MESA 4 / CARTÃO 57` em letra dupla.
- [ ] **Step 1:** Testes de layout (bytes decodificados como latin1): pedido com copão mostra as escolhas indentadas e a observação; 58 mm nunca passa de 32 colunas; termina com `GS V`.
- [ ] **Step 2:** **Review Focus 4** em `fila.test.ts` com transporte falso: 1ª tentativa rejeita `Sem papel` → linha fica `erro` com a mensagem e `tentativas = 1`; 2ª passa → `impresso`; 3ª chamada não reimprime; papel sem impressora cadastrada → fica `pendente` (aparece na lista da tela).
- [ ] **Step 3:** Rodar `pnpm vitest run packages/impressao`. Esperado: FAIL.
- [ ] **Step 4:** Implementar. Trocar na Task 5 o conteúdo da fila para os bytes de `montarPedidoCozinha`/`montarCancelamento`, e marcar o item como impresso (`itensImpressos`) quando a linha vira `impresso` **ou** quando não há impressora e o caixa marca "visto" na lista.
- [ ] **Step 5:** Rodar `pnpm vitest run`. Esperado: PASS.
- [ ] **Step 6:** Commit `feat(impressao): pedidos da cozinha e conferência em ESC/POS com fila`.

### Task 8: Servidor da loja no caixa (HTTP + WebSocket)

**Files:**
- Create: `apps/caixa/src/main/servidor.ts`, `apps/caixa/src/main/acesso.ts`
- Modify: `apps/caixa/src/main/index.ts`, `apps/caixa/src/main/api.ts`, `apps/caixa/src/shared/api.ts`, `apps/caixa/package.json` (`ws`, `qrcode`)
- Test: `apps/caixa/test/servidor.test.ts`, `apps/caixa/test/acesso.test.ts`

**Interfaces:**
- Consumes: Task 5 (`executarComando`, `comandasAbertas`, `lerComanda`, `conferirPin`), Task 7 (`processarFila`).
- Produces:
  ```ts
  function iniciarServidor(o: { db: SqlDriver; lojaId: string; porta: number; pastaGarcom: string; aoMudar: (comandaIds: string[]) => void }): Promise<{ endereco: string; parar(): Promise<void>; avisar(comandaIds: string[]): void }>
  ```
  Rotas (JSON): `POST /api/aparelho` (pede acesso; devolve `{aparelhoId, token}`; fica pendente até aprovar no caixa), `POST /api/entrar` (`{pin}` → `{sessaoToken, pessoa}`), `GET /api/dados` (mesas, produtos ativos, categorias), `GET /api/comandas`, `GET /api/comandas/:id` (estado + conta), `POST /api/comando` (`Comando`, com `gerentePin?`), `POST /api/conferencia/:id` (enfileira `montarConferencia` no papel `caixa`; sem impressora, aparece na fila da tela do caixa). Cabeçalhos `X-Aparelho` e `Authorization: Bearer <sessaoToken>`. WebSocket em `/ws` manda `{tipo:'mudou', comandaIds}`. Arquivos estáticos de `pastaGarcom` em `/`.
  Erros: `ErroComando` → 422 com `{erro}` em pt-BR; aparelho não aprovado → 403 `Aparelho aguardando aprovação no caixa`; sem sessão → 401 `Entre com seu PIN`.
  Na `ApiCaixa` (IPC): `executarComando(cmd, gerentePin?)`, `executarComandoCaixa(cmd)`, `entrarOperador(pin)`, `comandasAbertas()`, `lerComanda(id)`, `contaDe(id)`, `sessaoAberta()`, `aparelhosPendentes()`, `aprovarAparelho(id, nome)`, `enderecoServidor()` (com `qrDataUrl`), `filaImpressao()`, `reimprimir(id)`, `marcarVisto(id)`, e os cadastros da Task 5. O caixa usa `origem: 'caixa'`; o servidor sempre `origem: 'celular'` (nunca vem do cliente).
- [ ] **Step 1:** Testes com servidor real em porta 0 e `fetch`: aparelho novo → 403 até `aprovarAparelho`; PIN errado → 401; lançar pelo HTTP com o mesmo `loteId` duas vezes → um item; `pagar` pelo celular → 422 `Só o caixa pode fazer isso`; cliente WebSocket recebe `mudou` com o id da comanda depois de um comando vindo do IPC; corpo acima de 256 KB → 413.
- [ ] **Step 2:** Rodar `pnpm vitest run apps/caixa/test/servidor.test.ts apps/caixa/test/acesso.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar com `node:http` + `ws`. Tokens: 32 bytes aleatórios, guardados como hash; sessão do garçom expira em 12 h. Porta padrão 5000, configurável no `.env` (`PORTA_LOJA`). Endereço = primeiro IPv4 privado da máquina. No `index.ts`, iniciar o servidor depois de `migrar`, rodar `processarFila` a cada 3 s e após cada lançamento, e avisar a janela do caixa (evento IPC `comandas:mudou`).
- [ ] **Step 4:** Rodar. Esperado: PASS. Rodar `pnpm --filter caixa typecheck`. Esperado: sem erros.
- [ ] **Step 5:** Commit `feat(caixa): servidor da loja para o garçom no Wi-Fi`.

### Task 9: Componentes de lançamento compartilhados

**Files:**
- Create: `packages/ui/package.json`, `src/LancarItem.tsx`, `src/ComandaView.tsx`, `src/MapaMesas.tsx`, `src/formato.ts`, `src/index.ts`
- Modify: `apps/caixa/src/renderer/src/telas/BuscaProdutos.tsx` (mover para `packages/ui`, reexportar), `formato.ts` (idem)
- Test: `packages/ui/test/lancar.test.tsx`, `packages/ui/test/mapa.test.tsx`

**Interfaces:**
- Produces:
  ```tsx
  <LancarItem produtos={Produto[]} aoLancar={(itens: ItemLancado[]) => Promise<void>} />   // busca → escolhas → quantidade/obs → "Adicionar"; carrinho; "Enviar"
  <ComandaView estado={EstadoComanda} conta={Conta} produtos={Map<string, Produto>} pessoas={Map<string, Pessoa>} acoes={{ cancelar?, transferir?, trocarMesa?, conferencia? }} />
  <MapaMesas mesas={Mesa[]} abertas={EstadoComanda[]} contas={Map<string, Conta>} aoAbrirMesa={(mesaId) => void} aoAbrirCartao={(numero) => void} aoVerComanda={(id) => void} />
  ```
  Usados pelo caixa e pelo garçom. Sem `window.api` dentro: tudo por props.
- [ ] **Step 1:** Testes (testing-library): copão com grupo obrigatório não habilita "Adicionar" até escolher; copão em **no máximo 4 toques** a partir do resultado da busca (produto, opção do álcool, opção do energético, Adicionar); "Enviar" duas vezes rápido chama `aoLancar` uma vez; mapa mostra mesa ocupada com total e tempo, e cartões abertos numa lista à parte.
- [ ] **Step 2:** Rodar `pnpm vitest run packages/ui`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Botões grandes (mínimo 44 px de altura) porque serão usados no celular.
- [ ] **Step 4:** Rodar `pnpm vitest run`. Esperado: PASS (os testes antigos do caixa continuam passando com o `BuscaProdutos` movido).
- [ ] **Step 5:** Commit `feat(ui): lançar item, comanda e mapa de mesas compartilhados`.

### Task 10: Telas do caixa: mapa, comanda e fechamento

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/Comandas.tsx`, `Fechamento.tsx`, `Balcao.tsx`
- Modify: `apps/caixa/src/renderer/src/App.tsx` (telas `Comandas`, `Balcão`, `Caixa` primeiro; ouvir `comandas:mudou`)
- Test: `apps/caixa/test/comandas.test.tsx`, `apps/caixa/test/fechamento.test.tsx`

**Interfaces:**
- Consumes: Task 8 (`ApiCaixa`), Task 9 (componentes), Task 2 (`dividirIgual`, `calcularConta` já vem pronto em `contaDe`).
- [ ] **Step 1:** Testes com `window.api` falso:
  - fechamento: "Dividir igual" por 3 com restante R$ 100,00 mostra 33,33 / 33,33 / 33,34 e cada "Receber" manda um `pagar` com a parte;
  - "Pagar por itens": marcar 2 de 6 latas manda `pagar` com `itens: [{itemId, quantidade: 2}]`;
  - dinheiro com recebido R$ 50,00 e restante R$ 45,00 mostra "Troco R$ 5,00";
  - "Fechar" só habilita com restante 0 e sem crédito; com crédito mostra "Estorne R$ 10,00";
  - estornar pede motivo; reabrir e cancelar comanda pedem PIN de gerente;
  - transferir abre a lista de comandas abertas como destino; "Juntar" pede confirmação.
  - Balcão: lançar e receber na mesma tela; ao concluir, a comanda (`cartao: null`, `mesaId: null`) aparece fechada.
- [ ] **Step 2:** Rodar `pnpm vitest run apps/caixa/test/comandas.test.tsx apps/caixa/test/fechamento.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. "Imprimir conferência" usa `montarConferencia` na impressora `caixa`; o botão "Abrir gaveta" só aparece se a impressora do caixa tem gaveta.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(caixa): comandas, fechamento e venda de balcão`.

### Task 11: Telas do caixa: sessão, cadastros e cozinha

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/Caixa.tsx`, `Cadastros.tsx`, `Cozinha.tsx`, `Atacado.tsx`
- Modify: `apps/caixa/src/renderer/src/App.tsx`, `telas/Produtos.tsx` (link para Atacado)
- Test: `apps/caixa/test/caixa-sessao.test.tsx`, `apps/caixa/test/cadastros.test.tsx`

**Interfaces:**
- Consumes: Task 8.
- [ ] **Step 1:** Testes:
  - Caixa: sem caixa aberto, pede PIN do operador e troco; aberto, mostra o esperado por forma; fechar pede o dinheiro contado e mostra a diferença (`−R$ 1,00` em vermelho).
  - Atacado: adicionar faixa "a partir de 6 → R$ 4,50" na lata salva `faixasPreco: [{aPartirDe: 6, precoUnitarioCentavos: 450}]`; faixa com preço maior que o base → `O preço da faixa deve ser menor que o normal`; duas faixas com o mesmo "a partir de" → erro.
  - Cadastros: garçom com PIN, marcar gerente; mesas 1 a 20 em lote ("Criar mesas de 1 até N"); aprovar aparelho pendente; impressora de rede com IP e botão "Imprimir teste"; categorias que vão para a cozinha (caixas de seleção com as categorias do cardápio; Porções e Lanche marcadas por padrão).
  - Tela inicial mostra o QR code e o endereço para o garçom.
  - Cozinha: lista a fila com estado e erro; "Reimprimir" e "Visto" chamam a API.
- [ ] **Step 2:** Rodar `pnpm vitest run apps/caixa/test/caixa-sessao.test.tsx apps/caixa/test/cadastros.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(caixa): sessão de caixa, cadastros, atacado e fila da cozinha`.

### Task 12: App do garçom (`apps/garcom`)

**Files:**
- Create: `apps/garcom/package.json`, `vite.config.ts`, `index.html`, `public/manifest.webmanifest`, `src/main.tsx`, `src/App.tsx`, `src/cliente.ts`, `src/fila.ts`
- Modify: `apps/caixa/electron.vite.config.ts` ou script de build para copiar `apps/garcom/dist` para `pastaGarcom`; `pnpm-workspace.yaml` (já cobre `apps/*`)
- Test: `apps/garcom/test/fila.test.ts`, `apps/garcom/test/app.test.tsx`

**Interfaces:**
- Consumes: rotas da Task 8, componentes da Task 9.
- Produces:
  ```ts
  function criarCliente(base: string, armazenamento: Storage): { pedirAcesso(nome: string): Promise<void>; entrar(pin: string): Promise<Pessoa>; dados(); comandas(); comanda(id); enviar(cmd: Comando, gerentePin?: string): Promise<void>; aoMudar(fn: (ids: string[]) => void): () => void }
  function criarFila(enviar: (cmd: Comando) => Promise<void>, armazenamento: Storage): { adicionar(cmd: Comando): void; pendentes(): Comando[]; estado(): 'ok' | 'enviando' | 'sem_conexao' }
  ```
  A fila guarda em `localStorage` e reenvia a cada 2 s até receber 2xx; 422 sai da fila e mostra o erro; falha de rede mantém.
- [ ] **Step 1:** Testes da fila: rede cai no 1º envio → `sem_conexao`, comando continua salvo; recarregar a página (novo `criarFila` com o mesmo `Storage`) e a rede volta → envia uma vez; 422 → sai da fila e devolve a mensagem.
- [ ] **Step 2:** Testes do app: sem acesso aprovado mostra `Peça para o caixa aprovar este celular`; PIN → mapa; abrir mesa 4 → lançar → comanda mostra o item; cancelar item impresso pede PIN de gerente; "Pedir conferência" chama `/api/conferencia/:id`; não existe botão de receber ou fechar.
- [ ] **Step 3:** Rodar `pnpm vitest run apps/garcom`. Esperado: FAIL.
- [ ] **Step 4:** Implementar. IDs (`comandaId`, `loteId`, `novoItemId`) gerados no celular com `crypto.randomUUID()` antes de entrar na fila. Barra fixa no topo com "enviando…" / "sem conexão — N pendentes".
- [ ] **Step 5:** Rodar `pnpm vitest run`. Esperado: tudo PASS. `pnpm -r typecheck` sem erros.
- [ ] **Step 6:** Commit `feat(garcom): app do garçom no celular com fila sem conexão`.

### Task 13: Ponta a ponta e documentação

**Files:**
- Create: `apps/caixa/test/ponta-a-ponta.test.ts`
- Modify: `apps/caixa/README.md`, `docs/DECISOES.md`, `apps/caixa/.env.example` (`PORTA_LOJA`)
- [ ] **Step 1:** Teste ponta a ponta (banco real em arquivo temporário, servidor em porta 0, cardápio real de `dados/cardapio-origem.json`): abrir caixa → garçom abre mesa 4 e lança 2 + 4 latas com faixa de 6 e um copão → cozinha recebe 1 pedido (só o copão, se Bebidas não imprime) → caixa transfere 1 lata para o cartão 57 → divide o restante da mesa 4 por 2 → recebe Pix e dinheiro com troco → fecha a mesa → fecha o caixa. Confere: total cobrado, saldos de estoque, eventos pendentes de sync e resumo da sessão.
- [ ] **Step 2:** Rodar `pnpm test`. Esperado: tudo PASS.
- [ ] **Step 3:** Abrir `pnpm --filter caixa dev`, abrir o endereço do QR num celular (ou no navegador do próprio PC), aprovar o aparelho e repetir o fluxo à mão. Anotar o que falhar.
- [ ] **Step 4:** README: como o garçom conecta, liberar a porta no Firewall do Windows (o Windows pergunta na 1ª vez: marcar "Redes privadas"), cadastrar impressora. DECISOES.md: decisões tomadas na construção, no formato da parte 1.
- [ ] **Step 5:** Commit `test: fluxo completo da mesa ao fechamento do caixa` e `docs: caixa e comandas`.
