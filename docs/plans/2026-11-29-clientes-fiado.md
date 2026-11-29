# Clientes e fiado — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Módulo Clientes quase idêntico ao 360giro (lista, novo/editar, perfil com números, fiado, histórico, atacado por cliente, LGPD) e fiado no caixa ("Para quem fica a conta?": cliente, equipe ou consumo da loja), com recebimento de fiado no caixa.

**Architecture:** Regras puras no `packages/core` (`cliente.ts` para cadastro/busca/estatísticas, fiado como eventos da comanda e do caixa); o `packages/db` guarda o cadastro `clientes` (sincroniza como cadastro) e lê o fiado dos eventos (livro, nunca editado); o caixa (Electron) ganha o módulo **Clientes** no menu lateral e a janela de fiado no fechamento da conta.

**Tech Stack:** TypeScript strict, pnpm, Vitest, `node:sqlite`, Electron + React, Supabase.

**Spec:** `docs/specs/2026-11-29-clientes-fiado-design.md` (prints em `Desktop/programa origem cardapio/clientes.PNG` e `loja.360giro.com.br_clientes_novo*.png`).

## Global Constraints

- Branch `feat/painel-dono`. Tudo das partes anteriores: centavos inteiros, `lojaId` em todo registro, nunca bloquear venda por estoque, UUID no aparelho, reenviar não duplica, **nada é apagado nem editado nos livros**, textos em pt-BR, LF.
- Migrações só no fim: SQLite **v5** e Supabase **`0004_clientes.sql`**; nunca editar v1–v4 nem 0001–0003. O banco real do dono está na v3/v4: migração aditiva.
- Telas **quase idênticas aos prints**: mesmos títulos, subtítulos, rótulos, placeholders, textos de ajuda e botões citados na spec (copiar literal). Visual pelas variáveis do tema (`--cor`, `--tinta`, `--vermelho`, `--superficie`…), nunca cor fixa.
- Arquivar em vez de apagar; não arquiva nem anonimiza quem deve (`Este cliente ainda deve R$ X. Receba antes de arquivar.`).
- Fiado **sem limite**; só o caixa lança fiado (celular → `Só o caixa pode fazer isso`); consumo da loja exige PIN de gerente.
- CEP: ViaCEP (`https://viacep.com.br/ws/<8 dígitos>/json/`) com tempo limite de 5 s; sem internet → `Sem internet: preencha o endereço à mão`; CEP inexistente → `CEP não encontrado`. Nenhum dado do cliente vai na consulta além do CEP.
- WhatsApp: só abre `https://wa.me/55<ddd+numero>?text=<mensagem>` no navegador padrão (`shell.openExternal`); nada é enviado sozinho.

## Review Focus

1. **Telefone digitado de jeitos diferentes** ("(11) 98888-1111", "11988881111", "+55 11 98888-1111") é o mesmo cliente: normaliza para dígitos sem 55 e acusa `Já existe um cliente com esse telefone`. Teste na Task 1 e na Task 3.
2. **Fiado pago em partes e estornado**: saldo = lançado − recebido + estornado, nunca negativo por arredondamento; recebimento maior que o saldo → `Valor maior que o devido`. Teste na Task 2.
3. **Estorno do pagamento a prazo da comanda** (o próprio pagamento `fiado`, não o recebimento) tira a dívida do cliente. Teste na Task 3.
4. **Busca com acento e maiúscula** ("joao" acha "João", "SILVA" acha "da Silva"; CPF com ou sem pontos). Teste na Task 1.
5. **Recebimento de fiado em dinheiro entra na gaveta** do fechamento (esperado em dinheiro sobe) e aparece separado das vendas no resumo da sessão. Teste na Task 2.

---

### Task 1: Cadastro de cliente, busca e números do perfil (core)

**Files:**
- Create: `packages/core/src/cliente.ts`
- Modify: `packages/core/src/index.ts` (exportar)
- Test: `packages/core/test/cliente.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface Endereco { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; referencia: string }
  interface Cliente {
    id: string; lojaId: string; nome: string; telefone: string /* só dígitos, sem 55 */; email: string | null;
    aniversarioDia: number | null; aniversarioMes: number | null;
    tipoDocumento: 'cpf' | 'cnpj' | null; documento: string | null; razaoSocial: string | null; inscricaoEstadual: string | null;
    endereco: Endereco | null; observacoes: string; atacadoLiberado: boolean; arquivado: boolean; anonimizado: boolean; atualizadoEm: string }
  function normalizarTelefone(t: string): string            // dígitos; tira 55 inicial quando sobra 10–11
  function validarCliente(c: Cliente): void                   // erros abaixo
  function cpfValido(d: string): boolean; function cnpjValido(d: string): boolean
  function buscarClientes(lista: Cliente[], texto: string): Cliente[]   // sem acento/maiúscula; nome por pedaço, telefone/documento por dígitos, e-mail; ignora arquivados
  function aniversariantes(lista: Cliente[], mes: number): Cliente[]    // ordenado por dia
  interface CompraCliente { comandaId: string; em: string; totalCentavos: number; aPrazo: boolean; itens: { produtoId: string; nome: string; quantidade: number }[] }
  interface NumerosCliente { totalGastoCentavos: number; ticketMedioCentavos: number; ultimaCompra: string | null; frequenciaDias: number | null;
    topProdutos: { produtoId: string; nome: string; quantidade: number }[] /* 5 */; itemFavorito: string | null }
  function numerosDoCliente(compras: CompraCliente[]): NumerosCliente   // frequência = média dos intervalos em dias inteiros; null com < 2 compras
  function mensagemCobranca(c: Cliente, devidoCentavos: number, loja: string): string
  function linkWhatsApp(telefone: string, mensagem: string): string    // https://wa.me/55<tel>?text=<encodeURIComponent>
  function anonimizar(c: Cliente, em: string): Cliente               // nome 'Cliente anonimizado', telefone/email/documento/endereco/observacoes limpos, anonimizado true
  ```
- Erros de `validarCliente`: `Nome é obrigatório`, `Telefone é obrigatório`, `Telefone inválido` (≠ 10–11 dígitos), `CPF inválido`, `CNPJ inválido`, `E-mail inválido`, `Aniversário inválido` (dia sem mês ou dia > dias do mês).
- Mensagem de cobrança (literal): `Olá, <primeiro nome>! Aqui é da <loja>. Consta em aberto na sua ficha R$ <valor>. Quando puder, passe aqui ou me chame para combinarmos. Obrigado!`

- [ ] **Step 1:** Testes: `normalizarTelefone('(11) 98888-1111') === normalizarTelefone('+55 11 98888-1111') === '11988881111'` (Review Focus 1); CPF `529.982.247-25` válido e `111.111.111-11` inválido; CNPJ `11.222.333/0001-81` válido; busca "joao" acha "João Silva", "SILVA" acha "Ana da Silva", "52998224725" acha o CPF com pontos, arquivado não aparece (Review Focus 4); aniversariantes de novembro ordenados por dia; `numerosDoCliente` com compras de 3000, 5000, 1000 em 01/11, 11/11, 21/11 → total 9000, ticket 3000, frequência 10, top produtos somados; link `https://wa.me/5511988881111?text=Ol%C3%A1…`; anonimizar mantém id e valores; os erros de validação.
- [ ] **Step 2:** `pnpm vitest run packages/core/test/cliente.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/core` → PASS.
- [ ] **Step 5:** Commit `feat(core): cadastro, busca e números do cliente`.

### Task 2: Fiado, vincular cliente e recebimento no caixa (core)

**Files:**
- Modify: `packages/core/src/comanda/tipos.ts`, `comanda/comandos.ts`, `comanda/estado.ts`, `comanda/caixa.ts`, `comanda/preco.ts`
- Create: `packages/core/src/fiado.ts`
- Test: `packages/core/test/fiado.test.ts`, ampliar `comanda-comandos.test.ts`, `comanda-caixa.test.ts` (ou o arquivo de testes do caixa existente)

**Interfaces:**
- Consumes: Task 1 (`Cliente`).
- Produces:
  ```ts
  type Devedor = { tipo: 'cliente' | 'equipe'; id: string } | { tipo: 'loja'; id: null }
  // comando pagar ganha devedor?: Devedor — obrigatório quando forma === 'fiado'; evento 'pagamento' guarda devedor
  // FORMAS_ACEITAS passa a incluir 'fiado' (só origem 'caixa'; devedor 'loja' exige autor.gerente)
  // comando novo { tipo: 'vincular_cliente'; comandaId; clienteId: string | null } → evento 'cliente_vinculado' { clienteId }; EstadoComanda.clienteId: string | null
  // ComandoCaixa novos: { tipo: 'receber_fiado'; recebimentoId: string; devedor: Devedor; valorCentavos: number; forma: Exclude<FormaPagamento,'fiado'>; observacao: string }
  //                     { tipo: 'estornar_recebimento_fiado'; recebimentoId: string; motivo: string }  (exige gerente)
  // eventos 'fiado_recebido' e 'fiado_recebimento_estornado' com sessaoId
  // ResumoSessao ganha recebimentosFiadoPorForma: Record<'dinheiro'|'pix'|'debito'|'credito', number>; esperadoDinheiro soma o recebido em dinheiro
  function saldoFiado(eventos: Evento[], devedor: Devedor): { lancadoCentavos: number; recebidoCentavos: number; devidoCentavos: number }
  function comprasAPrazo(eventos: Evento[], devedor: Devedor): { comandaId: string; em: string; valorCentavos: number; quitadoCentavos: number }[] // recebimentos abatem as mais antigas
  // calcularConta opcoes ganha atacadoPermitido?: boolean (padrão true); faixas de atacado só valem quando true
  ```
- Erros: `Escolha para quem fica a conta`, `Só o caixa pode fazer isso`, `Precisa do PIN de um gerente` (loja), `Valor maior que o devido`, `Abra o caixa primeiro`, `Recebimento não encontrado`, `Informe o motivo`.
- Consumo da loja (`devedor.tipo === 'loja'`) não gera dívida (`saldoFiado` ignora) mas aparece em `porForma.fiado` da sessão.

- [ ] **Step 1:** Testes: pagar R$ 50 em fiado para cliente → saldo 5000; receber 2000 em dinheiro → saldo 3000 e `esperadoDinheiro` sobe 2000 (Review Focus 5); receber 4000 → `Valor maior que o devido`; estornar o recebimento com gerente → saldo 5000 (Review Focus 2); estornar o pagamento a prazo da comanda → saldo 0 (Review Focus 3); fiado sem devedor → `Escolha para quem fica a conta`; fiado pelo celular → `Só o caixa pode fazer isso`; loja sem gerente → `Precisa do PIN de um gerente`; `comprasAPrazo` abate a mais antiga primeiro; `vincular_cliente` grava e troca o cliente; `atacadoPermitido: false` ignora faixa alcançada.
- [ ] **Step 2:** RED. **Step 3:** Implementar. **Step 4:** `pnpm vitest run packages/core` PASS e `pnpm -r typecheck`.
- [ ] **Step 5:** Commit `feat(core): fiado por cliente, equipe e loja, vincular cliente e receber fiado`.

### Task 3: Banco: v5, repo de clientes, fiado e histórico (db)

**Files:**
- Modify: `packages/db/src/schema.ts` (v5 no fim), `repo.ts` ou novo `packages/db/src/clientes.ts`, `comandas.ts`, `pessoas.ts` (config `atacadoParaTodos`), `index.ts`
- Test: `packages/db/test/clientes.test.ts`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces: tabela `clientes` (colunas da spec, `endereco` JSON, `atualizado_em`, `sincronizado`), índice de telefone por loja; `config_loja.atacado_para_todos INTEGER NOT NULL DEFAULT 1`. Repo: `salvarCliente(db, c)` (valida; telefone único entre não arquivados → `Já existe um cliente com esse telefone: <nome>`), `listarClientes(db, lojaId, { arquivados?: boolean })`, `buscarClientePorId`, `arquivarCliente(db, lojaId, id, em)` (bloqueia devedor), `reativarCliente`, `anonimizarCliente(db, lojaId, id, em)` (bloqueia devedor), `exportarCliente(db, lojaId, id): { cliente, compras, fiado }`, `saldoFiadoDe(db, lojaId, devedor)`, `devedores(db, lojaId): { clienteId, devidoCentavos }[]`, `comprasDoCliente(db, lojaId, clienteId): CompraCliente[]` (comandas fechadas com `clienteId` ou com pagamento a prazo dele, itens pelos `linhasFinais`/retrato), `clientesAlteradosDesde` / `receberCliente` (para o sync). `montarSituacao` passa `atacadoPermitido = config.atacadoParaTodos || cliente vinculado liberado`.
- [ ] **Step 1:** Testes: v4→v5 preserva dados; Review Focus 1 no banco (dois formatos de telefone → erro com o nome); arquivar devedor → `Este cliente ainda deve R$ 30,00. Receba antes de arquivar.`; arquivado some de `listarClientes` padrão; fluxo comanda com cliente vinculado + pagamento a prazo → `comprasDoCliente` e `saldoFiadoDe` corretos; receber fiado via `executarComandoCaixa` com `comandoId` repetido não duplica; exportar traz cadastro, compras e fiado; atacado: config "para todos" desligada + cliente não liberado → sem faixa; liberado → faixa.
- [ ] **Step 2–4:** RED → implementar → `pnpm vitest run packages/db` e `pnpm test` PASS.
- [ ] **Step 5:** Commit `feat(db): clientes, fiado e histórico de compras`.

### Task 4: Sincronização de clientes (sync)

**Files:**
- Create: `supabase/migrations/0004_clientes.sql`
- Modify: `packages/sync/src/remoto.ts`, `supabase.ts`, `sincronizar.ts`
- Test: `packages/sync/test/clientes.test.ts`

**Interfaces:**
- Consumes: Task 3 (`clientesAlteradosDesde`, `receberCliente` — este nunca lança: dado inválido da nuvem é gravado como veio).
- Produces: `clientes` na nuvem com RLS por membros e o trigger `manter_edicao_mais_nova()`; `config_loja.atacado_para_todos`; sincroniza e restaura como os cadastros da parte 1 (recebe antes de enviar).
- [ ] **Step 1:** Testes com o Remoto falso: cliente criado vai; edição mais nova vence; cliente anonimizado chega anonimizado no outro aparelho; restaurar traz clientes.
- [ ] **Step 2–4:** RED → implementar → `pnpm vitest run packages/sync` PASS.
- [ ] **Step 5:** Commit `feat(sync): clientes na nuvem`.

### Task 5: API do caixa: clientes, CEP, WhatsApp e comprovante (caixa main)

**Files:**
- Modify: `apps/caixa/src/main/api.ts`, `apps/caixa/src/shared/api.ts`, `apps/caixa/src/main/index.ts`
- Create: `apps/caixa/src/main/cep.ts`
- Test: `apps/caixa/test/clientes-api.test.ts`, `apps/caixa/test/cep.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces IPC (entram em `NOMES_API`): `listarClientes(opcoes?)`, `salvarCliente(c)`, `arquivarCliente(id)`, `reativarCliente(id)`, `anonimizarCliente(id)` (gerente), `exportarCliente(id)` (devolve o JSON como texto), `perfilCliente(id): { cliente; numeros: NumerosCliente; compras: CompraCliente[]; fiado: { devidoCentavos; recebidoCentavos; comprasAPrazo } }`, `devedores()`, `buscarCep(cep): Endereco` (usa `cep.ts`), `abrirWhatsApp(clienteId)` (monta `linkWhatsApp(mensagemCobranca(...))` e chama `shell.openExternal` — injetável para teste), `imprimirComprovanteFiado(clienteId)` (põe na fila do papel `caixa` um conteúdo `{ tipo: 'comprovante_fiado', cliente, compras, recebimentos, devidoCentavos }`; impressão ESC/POS no `@origem/impressao` com o mesmo estilo da conferência).
- `cep.ts`: `buscarCep(cep: string, fetch = globalThis.fetch, tempoMs = 5000): Promise<Endereco>` → erros literais da Global Constraints; `CEP inválido` quando ≠ 8 dígitos.
- [ ] **Step 1:** Testes: `buscarCep` com fetch falso (ok, `{erro:true}` → `CEP não encontrado`, rejeição → `Sem internet: preencha o endereço à mão`, demora > tempo → mesmo erro); IPC com banco em memória: salvar/listar/arquivar, `perfilCliente` com números e fiado, `abrirWhatsApp` chama o abridor com a URL exata, comprovante entra na fila.
- [ ] **Step 2–4:** RED → implementar → `pnpm vitest run apps/caixa` PASS, `pnpm --filter caixa typecheck`.
- [ ] **Step 5:** Commit `feat(caixa): api de clientes, cep, whatsapp e comprovante de fiado`.

### Task 6: Telas de Clientes (lista, novo/editar, perfil)

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/clientes/ListaClientes.tsx`, `FormCliente.tsx`, `PerfilCliente.tsx`, `ReceberFiado.tsx`, `clientes.css`
- Modify: `apps/caixa/src/renderer/src/App.tsx` (módulo **Clientes** sai de "Em breve"; situação no cartão: `N devendo` em vermelho ou `em dia`)
- Test: `apps/caixa/test/clientes-telas.test.tsx`

**Interfaces:**
- Consumes: Task 5 (IPC).
- Produces: telas literais da spec, seções 1–3 e 5: busca `Nome, telefone ou e-mail`, abas `Todos · N`/`Resultado · N`/`Aniversariantes`, cartões com `Deve R$ X`, botão **+** flutuante, menu `Editar`/`Arquivar` com confirmação; formulário com as quatro seções, títulos+subtítulos, placeholders e ajudas do print, PF/Empresa, CEP preenchendo os campos, dicas `Tab`/`Ctrl+Enter` e `Cancelar`/`Cadastrar`; perfil com os números, bloco de fiado (`Em aberto`/`Em dia`, `Já pago`, `Receber`, `Cobrar no WhatsApp`, `Comprovante da dívida`), `Histórico de compras` (tocar abre itens), `Top produtos`, `Item favorito`, chave de atacado, `Mais ações` (Arquivar, Exportar dados (LGPD), Anonimizar (LGPD) com PIN de gerente).
- [ ] **Step 1:** Testes com `window.api` falso: lista vazia mostra `Cadastre seu primeiro cliente no +.`; busca troca a aba para `Resultado · 1`; Ctrl+Enter salva com o payload exato; CEP preenche rua/bairro/cidade/UF; erro de telefone duplicado aparece; perfil mostra `Em aberto R$ 30,00` e `Receber` chama `executarComandoCaixa` com `receber_fiado`; `Cobrar no WhatsApp` chama `abrirWhatsApp`.
- [ ] **Step 2–4:** RED → implementar → testes PASS, typecheck.
- [ ] **Step 5:** Commit `feat(caixa): telas de clientes iguais ao 360giro`.

### Task 7: Fiado no caixa e cliente na comanda

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/clientes/ParaQuemFicaAConta.tsx`
- Modify: `telas/Fechamento.tsx` (forma Fiado abre a janela; botão `Cliente` para vincular), `telas/Balcao.tsx` (vincular cliente), `telas/Cadastros.tsx` (chave `Atacado para todos`), `apps/caixa/src/main/servidor.ts` (rejeita fiado do celular com a mensagem do core)
- Test: `apps/caixa/test/fiado-caixa.test.tsx`

**Interfaces:**
- Consumes: Tasks 2, 5, 6.
- Produces: janela `Vincular cliente à compra` / `Para quem fica a conta?` com abas **Cliente** (busca `Buscar por nome, telefone, CPF/CNPJ ou e-mail`, `Cadastrar novo cliente` → formulário curto e `Salvar e selecionar`), **Equipe** (`Buscar na equipe`; vazio `Nenhum funcionário ativo cadastrado em Equipe.`), **Consumo da loja** (texto do print + PIN de gerente); confirma o `pagar` com `forma: 'fiado'` e `devedor`. Cliente vinculado aparece no topo da comanda (nome + `Deve R$ X` se houver).
- [ ] **Step 1:** Testes: escolher Fiado → janela; escolher cliente → `pagar` com `devedor {tipo:'cliente', id}` e valor restante; consumo da loja pede PIN e manda `gerentePin`; equipe manda `{tipo:'equipe'}`; `Atacado para todos` salva a config.
- [ ] **Step 2–4:** RED → implementar → `pnpm vitest run apps/caixa` PASS.
- [ ] **Step 5:** Commit `feat(caixa): fiado no fechamento e cliente na comanda`.

### Task 8: Ponta a ponta, prints e documentação

**Files:**
- Create: `apps/caixa/test/clientes-ponta-a-ponta.test.ts`
- Modify: `apps/caixa/README.md`, `docs/DECISOES.md`, `docs/telas/` (prints)
- [ ] **Step 1:** Teste com banco em arquivo: cadastra cliente pelo IPC, garçom lança, caixa vincula o cliente, paga metade em pix e metade em fiado, fecha; recebe o fiado em dinheiro na sessão; confere saldo 0, histórico com a compra, números do perfil, esperado em dinheiro, e que o celular não consegue lançar fiado.
- [ ] **Step 2:** `pnpm test`, `pnpm -r typecheck`, builds.
- [ ] **Step 3:** Prints (prévia com API falsa, tema escuro): lista, novo cliente, perfil com fiado, janela "Para quem fica a conta?" — lado a lado com os prints do 360giro em `docs/telas/clientes-*.jpg`.
- [ ] **Step 4:** README e DECISOES ("Clientes e fiado").
- [ ] **Step 5:** Commits `test: clientes e fiado de ponta a ponta` e `docs: clientes e fiado`.
