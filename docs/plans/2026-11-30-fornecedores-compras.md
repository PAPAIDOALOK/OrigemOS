# Fornecedores e compras — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Módulo Fornecedores quase idêntico ao 360giro (lista, novo/editar, perfil com contas a pagar) e a aba Estoque › Compras (compra sem nota e lançar nota pelo XML da NF-e), com parcelas a pagar, pagamento com "Dinheiro do caixa" virando sangria, e ligação aprendida item da nota → insumo.

**Architecture:** Regras puras no `packages/core` (`fornecedor.ts` cadastro/busca, `nfe.ts` leitura do XML com rateio até o vNF, `compra.ts` livro de compras e contas a pagar como **eventos** da tabela `eventos`, que já sobe para a nuvem sem mudar o Supabase). O `packages/db` guarda os cadastros `fornecedores` e `codigos_insumo` (v6; sincronizam "última edição vence", Supabase `0005`) e grava compras/pagamentos como eventos + movimentos `entrada` com `referencia = compra:<id>`. O caixa (Electron) ganha o módulo **Fornecedores** e a aba **Compras** no lugar de Entrada.

**Tech Stack:** TypeScript strict, pnpm, Vitest, `node:sqlite`, Electron + React, Supabase, `fast-xml-parser` (nova dependência do `packages/core`).

**Spec:** `docs/specs/2026-11-30-fornecedores-compras-design.md` (prints em `Desktop/programa origem cardapio/loja.360giro.com.br_suppliers*.png`, `..._inventory_compras-sem-nota_nova.png`, `..._inventory_notas.png`).

## Global Constraints

- Branch `feat/painel-dono`. Centavos inteiros, `lojaId` em todo registro, UUID no aparelho, reenviar não duplica (`comandos_executados`), **livros nunca editados nem apagados** (estorno = evento novo + movimentos negativos), textos pt-BR, LF.
- Migrações só no fim: SQLite **v6** e Supabase **`0005_fornecedores.sql`**; nunca editar v1–v5 nem 0001–0004. Aditivo (o banco real do dono está em v5).
- Telas **quase idênticas aos prints**: títulos, rótulos, placeholders, textos e botões citados na spec copiados literalmente. Cores só pelas variáveis do tema (`--cor`, `--tinta`, `--vermelho`, `--superficie`…).
- Só o caixa (não celular nem painel) lança compra e paga fornecedor; tudo exige operador logado (`exigirOperador`); estornos exigem PIN de gerente + motivo.
- Leitura do XML 100% local; nada de foto/PDF agora (botão desligado com `Foto e PDF: em breve. Por enquanto, envie o XML.`).
- Movimento de estoque usa o momento do lançamento (`ctx.agora`); a compra guarda `dataEntrada` (AAAA-MM-DD) e a emissão da nota.
- Preço de venda nunca muda por compra.

## Review Focus

1. **Nota com frete/desconto/IPI só no total** (ou na linha): a soma dos custos das linhas tem que dar exatamente o `vNF`, e as parcelas são conferidas contra ele. Teste na Task 2.
2. **Mesma nota enviada duas vezes** (ou o mesmo clique "Lançar" repetido): a segunda é recusada com `Esta nota já foi lançada em dd/mm/aa.`; o mesmo `compraId` repetido não duplica estoque nem contas; nota de compra **estornada** pode ser lançada de novo. Teste na Task 5.
3. **Estorno de compra devolve o custo médio exatamente ao de antes** (entrada negativa com custo negativo) e é aceito mesmo deixando estoque negativo. Teste na Task 5.
4. **"Dinheiro do caixa" sem caixa aberto** é recusado (`Abra o caixa para pagar com dinheiro do caixa`); com caixa aberto, o esperado na gaveta cai; o estorno desse pagamento devolve com suprimento. Teste na Task 5.
5. **CNPJ digitado com ou sem pontuação** e fornecedor criado pela nota: o mesmo CNPJ não gera dois fornecedores (`Já existe um fornecedor com esse CNPJ: <nome>`; a nota reaproveita o existente, mesmo arquivado). Teste na Task 4 e na Task 5.

---

### Task 1: Cadastro de fornecedor e busca (core)

**Files:**
- Create: `packages/core/src/fornecedor.ts`
- Modify: `packages/core/src/index.ts` (exportar)
- Test: `packages/core/test/fornecedor.test.ts`

**Interfaces:**
- Consumes: `Endereco`, `normalizarTelefone`, `cnpjValido` de `cliente.ts`; `normalize` de `busca.ts`.
- Produces:
  ```ts
  interface Fornecedor {
    id: string; lojaId: string; nome: string; cnpj: string | null /* 14 dígitos */; telefone: string /* '' ou dígitos sem 55 */;
    celular: string; email: string | null; endereco: Endereco | null /* referencia sempre '' */; observacoes: string;
    arquivado: boolean; atualizadoEm: string }
  function validarFornecedor(f: Fornecedor): void
  function buscarFornecedores(lista: Fornecedor[], texto: string): Fornecedor[] // nome sem acento por pedaço, CNPJ por dígitos, e-mail; ignora arquivados; ordem pt-BR
  function formatarCnpj(d: string): string // '11222333000181' → '11.222.333/0001-81'; outro tamanho volta igual
  ```
- Erros de `validarFornecedor`: `Nome é obrigatório`, `CNPJ inválido` (preenchido e ≠ 14 dígitos ou dígito errado), `Telefone inválido` / `Celular inválido` (preenchido e ≠ 10–11 dígitos), `E-mail inválido`.

- [ ] **Step 1:** Testes: CNPJ `11.222.333/0001-81` válido, `11.222.333/0001-82` → `CNPJ inválido`; só nome passa; busca "ambev" acha "AMBEV S.A.", "11222333" acha o CNPJ pontuado, "contato@" acha pelo e-mail, arquivado não aparece; `formatarCnpj`.
- [ ] **Step 2:** `pnpm vitest run packages/core/test/fornecedor.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/core` → PASS.
- [ ] **Step 5:** Commit `feat(core): cadastro e busca de fornecedor`.

### Task 2: Leitura do XML da NF-e (core)

**Files:**
- Create: `packages/core/src/nfe.ts`, `packages/core/test/fixtures/nfe-exemplo.xml`, `packages/core/test/fixtures/nfe-sem-proc.xml`
- Modify: `packages/core/package.json` (dependência `fast-xml-parser`), `packages/core/src/index.ts`
- Test: `packages/core/test/nfe.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface ItemNota { numero: number /* nItem */; codigo: string /* cProd */; ean: string | null /* cEAN com dígito válido (8/12/13/14); 'SEM GTIN' ou inválido → null */;
    descricao: string; unidade: string /* uCom */; quantidade: number /* qCom */; custoCentavos: number }
  interface EmitenteNota { cnpj: string; nome: string /* xNome */; fantasia: string | null; telefone: string; endereco: Endereco | null }
  interface NotaLida { chave: string /* 44 dígitos */; numero: string; serie: string; emitidaEm: string /* dhEmi como veio */;
    emitente: EmitenteNota; destinatarioCnpj: string | null; itens: ItemNota[]; totalCentavos: number /* vNF */;
    duplicatas: { numero: string; vencimento: string /* AAAA-MM-DD */; valorCentavos: number }[] }
  function lerNfe(xml: string): NotaLida   // aceita <nfeProc> e <NFe> sozinha; senão erro 'Este arquivo não é uma NF-e'
  function eanValido(codigo: string): boolean
  ```
- Chave: `protNFe/infProt/chNFe`, senão o atributo `Id` de `infNFe` sem o prefixo `NFe`. Um item só (objeto, não lista) e uma duplicata só têm que funcionar.
- **Custo da linha** (algoritmo que o teste não determina sozinho):
  ```
  base_i = vProd − vDesc + vFrete + vSeg + vOutro + vIPI + vICMSST   (tags da própria linha; ausente = 0; em centavos)
  resto  = vNF − Σ base_i
  linhas 1..n−1: + round(resto × vProd_i / Σ vProd); última linha: + o que sobra → Σ custo = vNF exato
  ```
- Fixture `nfe-exemplo.xml` (escreva à mão, NF-e 4.00 dentro de `nfeProc`, emitente fictício "DISTRIBUIDORA EXEMPLO LTDA", CNPJ `11222333000181`, fantasia "DIST EXEMPLO", fone `1133334444`, endereço completo; destinatário CNPJ `11444777000161`):
  - item 1: cProd `1001`, cEAN `7894900011517`, `REFRIG COCA COLA LATA 350ML CX12`, uCom `CX`, qCom `10.0000`, vProd `450.00`, vDesc `10.00`
  - item 2: cProd `2002`, cEAN `SEM GTIN`, `GELO EM CUBOS 5KG`, uCom `PCT`, qCom `20.0000`, vProd `200.00`
  - item 3: cProd `3003`, cEAN `7891149103102`, `CERVEJA BRAHMA 600ML CX24`, uCom `CX`, qCom `5.0000`, vProd `600.00`, vIPI `30.00`
  - ICMSTot: vProd `1250.00`, vDesc `10.00`, vFrete `50.00` (só no total), vIPI `30.00`, vNF `1320.00`
  - cobr/dup: `001` `2026-12-30` `660.00`; `002` `2027-01-29` `660.00`; nNF `1234`, serie `1`, dhEmi `2026-11-28T10:15:00-03:00`.
- `nfe-sem-proc.xml`: `<NFe>` sozinha, um item, sem `cobr`.

- [ ] **Step 1:** Testes: exemplo → chave 44 dígitos, `numero '1234'`, emitente, `destinatarioCnpj '11444777000161'`, eans `['7894900011517', null, '7891149103102']`, custos `[45800, 20800, 65400]` e soma `132000 === totalCentavos` (Review Focus 1), duplicatas; sem-proc → um item, `duplicatas []`; `lerNfe('<html/>')` e `lerNfe('lixo')` → `Este arquivo não é uma NF-e`; `eanValido('7894900011517')` true, `'7894900011518'` false.
- [ ] **Step 2:** `pnpm vitest run packages/core/test/nfe.test.ts` → FAIL.
- [ ] **Step 3:** `pnpm --filter @origem/core add fast-xml-parser`; implementar (`parseTagValue: false`, para códigos não perderem zeros).
- [ ] **Step 4:** `pnpm vitest run packages/core` → PASS; `pnpm -r typecheck` limpo.
- [ ] **Step 5:** Commit `feat(core): leitura do XML da NF-e com rateio até o total da nota`.

### Task 3: Livro de compras e contas a pagar (core)

**Files:**
- Create: `packages/core/src/compra.ts`
- Modify: `packages/core/src/comanda/tipos.ts` (novos tipos no `Evento`), `packages/core/src/index.ts`
- Test: `packages/core/test/compra.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type FormaPagamentoCompra = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'boleto' | 'cheque' | 'transferencia' | 'dinheiro_caixa';
  interface ItemCompra { insumoId: string | null /* null = Não entra no estoque */; embalagem: string | null; quantidade: number;
    custoTotalCentavos: number; descricao: string; codigoNota: string | null; ean: string | null }
  interface Parcela { numero: number; vencimento: string /* AAAA-MM-DD */; valorCentavos: number }
  interface NotaDaCompra { chave: string; numero: string; serie: string; emitidaEm: string }
  interface NovaCompra { compraId: string; fornecedorId: string | null; numeroPedido: string | null; nota: NotaDaCompra | null;
    dataEntrada: string; itens: ItemCompra[];
    pagamento: { tipo: 'pago'; forma: FormaPagamentoCompra; pagoEm: string } | { tipo: 'a_prazo'; parcelas: Parcela[] } }
  // novos membros da união Evento (comandaId e sessaoId null):
  | { tipo: 'compra_lancada'; compraId; fornecedorId; numeroPedido; nota; dataEntrada; itens: ItemCompra[]; totalCentavos: number; parcelas: Parcela[] }
  | { tipo: 'compra_estornada'; compraId: string; motivo: string; gerenteId: string }
  | { tipo: 'conta_paga'; pagamentoId: string; compraId: string; parcela: number; valorCentavos: number; forma: FormaPagamentoCompra; pagoEm: string }
  | { tipo: 'conta_pagamento_estornado'; pagamentoId: string; motivo: string; gerenteId: string }
  function totalDaCompra(itens: ItemCompra[]): number
  function parcelasDe(c: NovaCompra): Parcela[]          // pago → [{ numero: 1, vencimento: pagoEm, valorCentavos: total }]
  function validarCompra(c: NovaCompra): void
  interface PagamentoConta { pagamentoId: string; valorCentavos: number; forma: FormaPagamentoCompra; pagoEm: string; estornado: boolean; criadoEm: string }
  interface ContaAPagar { compraId: string; fornecedorId: string | null; parcela: number; vencimento: string; valorCentavos: number;
    pagoCentavos: number; saldoCentavos: number; pagamentos: PagamentoConta[] }
  function contasAPagar(eventos: Evento[]): ContaAPagar[]  // de compras não estornadas, por vencimento
  function contaVencida(c: ContaAPagar, hoje: string): boolean   // saldo > 0 e vencimento < hoje
  interface CompraResumo { compraId: string; fornecedorId: string | null; numeroPedido: string | null; nota: NotaDaCompra | null;
    dataEntrada: string; criadoEm: string; itens: ItemCompra[]; totalCentavos: number; situacao: 'paga' | 'a_prazo' | 'estornada' }
  function comprasDoLivro(eventos: Evento[]): CompraResumo[] // mais nova primeiro; 'paga' = todas as parcelas com saldo 0
  ```
- Erros de `validarCompra`: `Bipe ou pesquise os produtos da compra.` (sem itens), `Quantidade inválida`, `Custo inválido` (não inteiro ou < 0), `Data inválida`, `Vencimento inválido`, `As parcelas somam R$ X; a compra é R$ Y.` (R$ como `formatarReais`, espaço comum).

- [ ] **Step 1:** Testes: compra paga de 3 itens → uma parcela com o total; a prazo com parcelas que não batem → mensagem exata; `contasAPagar` com pagamento parcial (saldo), pagamento estornado (volta o saldo), compra estornada (some); `contaVencida` em `2026-12-31` para vencimento `2026-12-30` com saldo; `comprasDoLivro` situações.
- [ ] **Step 2:** `pnpm vitest run packages/core/test/compra.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/core` e `pnpm -r typecheck` → PASS (o `switch` exaustivo de eventos em `estado.ts`/`caixa.ts`, se houver, ignora os tipos novos).
- [ ] **Step 5:** Commit `feat(core): livro de compras e contas a pagar`.

### Task 4: Banco v6: fornecedores e códigos aprendidos (db)

**Files:**
- Create: `packages/db/src/fornecedores.ts`, `packages/db/src/codigos.ts`
- Modify: `packages/db/src/schema.ts` (v6 no fim), `packages/db/src/index.ts`
- Test: `packages/db/test/fornecedores.test.ts`, `packages/db/test/migracoes.test.ts` (v5 → v6 mantém dados)

**Interfaces:**
- Produces:
  ```ts
  // v6: CREATE TABLE fornecedores (id PK, loja_id, nome, cnpj, telefone, celular, email, endereco TEXT/JSON, observacoes, arquivado, atualizado_em, sincronizado)
  //     CREATE TABLE codigos_insumo (id PK, loja_id, tipo, codigo, insumo_id, embalagem, atualizado_em, sincronizado, UNIQUE(loja_id, tipo, codigo))
  function salvarFornecedor(db, f: Fornecedor): void        // valida; CNPJ só dígitos; mantém arquivado gravado
  function listarFornecedores(db, lojaId, opcoes?: { arquivados?: boolean }): Fornecedor[]  // Intl.Collator('pt-BR')
  function buscarFornecedorPorId(db, lojaId, id): Fornecedor | undefined
  function fornecedorPorCnpj(db, lojaId, cnpj): Fornecedor | undefined  // inclui arquivados, prefere o ativo
  function arquivarFornecedor(db, lojaId, id, agora): void  // saldo > 0 → erro
  function reativarFornecedor(db, lojaId, id, agora): void  // confere CNPJ livre
  function receberFornecedor(db, f): boolean; function fornecedorAtualizadoEm(db, lojaId, id): string | undefined
  function fornecedoresAlteradosDesde(db, desde): Fornecedor[]; function marcarFornecedoresSincronizados(db, lista): void
  interface CodigoInsumo { id: string; lojaId: string; tipo: 'ean' | 'fornecedor'; codigo: string /* EAN ou 'cnpj:cProd' */;
    insumoId: string | null; embalagem: string | null; atualizadoEm: string }
  function salvarCodigo(db, c: CodigoInsumo): void          // upsert por (loja, tipo, codigo), mantém o id existente
  function acharCodigo(db, lojaId, tipo, codigo): CodigoInsumo | undefined
  function receberCodigo, codigoAtualizadoEm, codigosAlteradosDesde, marcarCodigosSincronizados  // mesmo padrão dos clientes
  ```
- Erros: `Já existe um fornecedor com esse CNPJ: <nome>`, `Fornecedor não encontrado`, `Este fornecedor tem R$ X a pagar. Pague antes de arquivar.` (saldo por `contasAPagar` dos eventos da loja).

- [ ] **Step 1:** Testes: salvar com `11.222.333/0001-81` e depois outro com `11222333000181` → erro com o nome (Review Focus 5); arquivado libera o CNPJ; arquivar com conta aberta (evento `compra_lancada` a prazo gravado direto) → erro com valor; `salvarCodigo` duas vezes no mesmo código mantém o id e troca o insumo; migração v5 → v6 mantém clientes.
- [ ] **Step 2:** `pnpm vitest run packages/db` → FAIL.
- [ ] **Step 3:** Implementar (padrão de `clientes.ts`).
- [ ] **Step 4:** `pnpm vitest run packages/db` → PASS.
- [ ] **Step 5:** Commit `feat(db): v6 com fornecedores e códigos aprendidos`.

### Task 5: Lançar, pagar e estornar compras (db)

**Files:**
- Create: `packages/db/src/compras.ts`
- Modify: `packages/db/src/index.ts`, `packages/db/src/comandas.ts` (exportar `gravarEventos` se preciso)
- Test: `packages/db/test/compras.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4; `executarComandoCaixa`, `sessaoAberta` de `comandas.ts`; `repo.inserirMovimentos`; `Autor`, `Contexto`.
- Produces:
  ```ts
  interface LancamentoCompra extends NovaCompra {
    emitente: EmitenteNota | null;                 // da nota: acha por CNPJ ou cria o fornecedor (quando fornecedorId é null)
    aprender: { tipo: 'ean' | 'fornecedor'; codigo: string; insumoId: string | null; embalagem: string | null }[] }
  function lancarCompra(db, l: LancamentoCompra, autor: Autor, ctx: Contexto): { compra: CompraResumo; jaExecutado: boolean; avisos: Aviso[] }
  function estornarCompra(db, compraId: string, motivo: string, autor: Autor /* com gerente */, ctx): void
  function pagarConta(db, p: { pagamentoId: string; compraId: string; parcela: number; valorCentavos: number; forma: FormaPagamentoCompra; pagoEm: string }, autor, ctx): void
  function estornarPagamentoConta(db, pagamentoId: string, motivo: string, autor /* com gerente */, ctx): void
  function eventosCompras(db, lojaId): Evento[]   // os 4 tipos novos, em ordem de seq
  function listarCompras(db, lojaId): CompraResumo[]
  function aPagarPorFornecedor(db, lojaId, hoje: string): { fornecedorId: string; saldoCentavos: number; vencida: boolean }[]
  interface PerfilFornecedor { fornecedor: Fornecedor; numeros: { totalCompradoCentavos: number; compras: number; ultimaCompra: string | null };
    contas: ContaAPagar[]; compras: CompraResumo[]; produtos: { insumoId: string; nome: string; custoUnitarioCentavos: number; em: string }[] }
  function perfilFornecedor(db, lojaId, id, hoje: string): PerfilFornecedor   // números sem as estornadas
  ```
- Regras:
  - `lancarCompra` numa transação: idempotência `compra:<compraId>`; `validarCompra`; nota com chave já em `compra_lancada` não estornada → `Esta nota já foi lançada em dd/mm/aa.` (data do `criadoEm` da anterior); `insumoId`/`embalagem` inexistentes → `Insumo não encontrado` / `Embalagem não encontrada`; para cada item com insumo um movimento `entrada` (quantidade × fator, `custoTotalCentavos` da linha, `referencia: 'compra:<id>'`); grava `aprender` com `salvarCodigo`; pago → também `conta_paga` da parcela 1 com `pagamentoId = '<compraId>:1'`.
  - Forma `dinheiro_caixa` (no lançamento pago ou em `pagarConta`): sem caixa aberto → `Abra o caixa para pagar com dinheiro do caixa`; com caixa → `executarComandoCaixa({ tipo: 'sangria', valorCentavos, motivo: 'Compra – <fornecedor ou Sem fornecedor>' }, autor, ctx, 'sangria-conta:<pagamentoId>')` na mesma transação.
  - `pagarConta`: idempotência `conta:<pagamentoId>`; `Valor inválido`; `Valor maior que o saldo da parcela`; compra estornada → `Compra estornada`.
  - `estornarCompra`: sem gerente → `Precisa do PIN de um gerente`; motivo vazio → `Informe o motivo`; `Compra não encontrada`; `Compra já estornada`; pagamentos feitos **depois** do lançamento ainda não estornados → `Estorne os pagamentos antes.`; o pagamento do próprio lançamento (pago no ato) é estornado junto (com suprimento se foi `dinheiro_caixa`; sem caixa aberto → `Abra o caixa para devolver o dinheiro`); movimentos `entrada` **negativos** (quantidade e custo negativos, mesma referência); estoque negativo vira aviso, não erro.
  - `estornarPagamentoConta`: gerente e motivo como acima; `Pagamento não encontrado`; `Pagamento já estornado`; se foi `dinheiro_caixa` → `suprimento` com motivo `Estorno – Compra – <fornecedor>`.

- [ ] **Step 1:** Testes:
  - lançar a nota do fixture (insumos de exemplo com embalagem `CX12` fator 12) → saldo +120 latas, custo médio, 2 contas a pagar, `aprender` gravado;
  - mesmo `compraId` de novo → `jaExecutado`, nada duplicado; mesma chave com outro id → `Esta nota já foi lançada em 28/11/26.`; depois de estornar, a nota pode ser lançada de novo (Review Focus 2);
  - custo médio antes = depois de lançar e estornar; estorno com o estoque já vendido → aceito, com aviso (Review Focus 3);
  - pago com `dinheiro_caixa` sem caixa → erro; com caixa → `esperadoDinheiroCentavos` cai o valor; estorno do pagamento → volta (Review Focus 4);
  - pagar parcial e depois mais que o saldo → erro; estornar compra com pagamento posterior → `Estorne os pagamentos antes.`;
  - emitente com CNPJ de fornecedor arquivado → reaproveita, não cria outro (Review Focus 5);
  - `perfilFornecedor` e `aPagarPorFornecedor` com vencida.
- [ ] **Step 2:** `pnpm vitest run packages/db/test/compras.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages/db` → PASS.
- [ ] **Step 5:** Commit `feat(db): lançar, pagar e estornar compras de fornecedor`.

### Task 6: Sincronização (sync + Supabase 0005)

**Files:**
- Create: `supabase/migrations/0005_fornecedores.sql`
- Modify: `packages/sync/src/remoto.ts` (`Cadastros` ganha `fornecedores: Fornecedor[]; codigosInsumo: CodigoInsumo[]`), `packages/sync/src/supabase.ts`, `packages/sync/src/sincronizar.ts`, `apps/caixa/README.md` (0005 antes de sincronizar)
- Test: `packages/sync/test/*` (o arquivo que hoje cobre clientes)

**Interfaces:**
- 0005: tabelas `fornecedores` (endereco `jsonb`, `arquivado boolean`) e `codigos_insumo` com `recebido_em timestamptz default now()`, PK `(loja_id, id)`, `unique (loja_id, tipo, codigo)` em codigos, trigger `manter_edicao_mais_nova()`, índice em `recebido_em`, RLS por `membros` igual a `0004_clientes.sql`. Eventos novos não precisam de mudança (tabela `eventos` aceita qualquer `tipo`).

- [ ] **Step 1:** Testes: fornecedor e código alterados localmente sobem; os da nuvem mais novos descem; o mais velho não sobrescreve; eventos `compra_lancada` sobem com os outros eventos.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar seguindo exatamente o caminho de `clientes`.
- [ ] **Step 4:** `pnpm vitest run packages/sync` → PASS.
- [ ] **Step 5:** Commit `feat(sync): fornecedores e códigos aprendidos na nuvem (0005)`.

### Task 7: API do caixa: fornecedores, nota e compras (caixa main)

**Files:**
- Modify: `apps/caixa/src/shared/api.ts` (interface + `NOMES_API`), `apps/caixa/src/main/api.ts`
- Test: `apps/caixa/test/fornecedores-api.test.ts`

**Interfaces:**
- Produces (todos com `exigirOperador()`; loja e data vêm do caixa; `hoje` = data local AAAA-MM-DD):
  ```ts
  listarFornecedores(opcoes?: { arquivados?: boolean }): Promise<Fornecedor[]>
  salvarFornecedor(f: Fornecedor): Promise<void>
  arquivarFornecedor(id: string): Promise<void>; reativarFornecedor(id: string): Promise<void>
  perfilFornecedor(id: string): Promise<PerfilFornecedor>
  aPagarPorFornecedor(): Promise<{ fornecedorId: string; saldoCentavos: number; vencida: boolean }[]>
  abrirWhatsAppFornecedor(id: string): Promise<void>   // celular, senão telefone; sem número → 'Fornecedor sem telefone'; link sem texto
  /** lê o XML (texto) e junta o que o caixa já sabe */
  conferirNota(xml: string): Promise<{ nota: NotaLida; fornecedor: Fornecedor | null; ligacoes: (CodigoInsumo | null)[] /* por item: ean, senão 'cnpj:cProd' */; jaLancadaEm: string | null }>
  acharCodigoBarras(codigo: string): Promise<CodigoInsumo | null>
  lancarCompra(l: LancamentoCompra): Promise<{ compra: CompraResumo; avisos: Aviso[] }>
  listarCompras(): Promise<CompraResumo[]>
  pagarConta(p: Parameters<typeof pagarConta>[1]): Promise<void>
  estornarCompra(compraId: string, motivo: string, gerentePin: string): Promise<void>
  estornarPagamentoConta(pagamentoId: string, motivo: string, gerentePin: string): Promise<void>
  ```
- O gerente dos estornos é conferido como em `executarComandoCaixa` (`pinDeGerente`, mesmo limitador).

- [ ] **Step 1:** Testes: sem operador → `Entre com seu PIN`; `conferirNota` do fixture devolve ligações nulas na 1ª vez e preenchidas depois de um `lancarCompra` com `aprender`; `jaLancadaEm` preenchido depois de lançar; estorno com PIN de garçom → `Precisa do PIN de um gerente`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` e `pnpm -r typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): API de fornecedores, nota e compras`.

### Task 8: Telas de Fornecedores (lista, novo/editar, perfil, pagar)

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/fornecedores/{ListaFornecedores,FormFornecedor,PerfilFornecedor,PagarConta}.tsx`, `fornecedores.css`
- Modify: `apps/caixa/src/renderer/src/App.tsx` (módulo `Fornecedores` com ícone `fornecedor`, sai de `EM_BREVE`); se o endereço com CEP de `FormCliente.tsx` for copiado, extraia-o para um componente comum e use nos dois
- Test: `apps/caixa/test/fornecedores-telas.test.tsx`

Textos literais da spec §Telas 1 (lista, janela `Novo fornecedor`/`Editar fornecedor`, perfil). `FormFornecedor` também é usado pela compra (Task 9) com `aoSalvar(f)`. `PagarConta`: valor (padrão = saldo da parcela), forma (botões `Dinheiro`, `Pix`, `Débito`, `Crédito`, `Boleto`, `Cheque`, `Transferência` e `Dinheiro do caixa` só com caixa aberto), `Pago em` (hoje), botão `Pagar`. Estornar pagamento pede motivo e PIN de gerente (mesmo componente do estorno de fiado).

- [ ] **Step 1:** Testes (com `window.api` falso): lista com selo `A pagar R$ 1.320,00` e `Vencida`; busca; `+` abre `Novo fornecedor`, salvar só com nome; `CNPJ inválido`; arquivar com conta aberta mostra o erro; perfil mostra contas e `Pagar` chama `pagarConta` com o saldo; `Dinheiro do caixa` some sem caixa aberto.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): telas de fornecedores e contas a pagar`.

### Task 9: Estoque › Compras (histórico, compra sem nota, lançar nota)

**Files:**
- Create: `apps/caixa/src/renderer/src/telas/compras/{Compras,NovaCompra,LancarNota,BlocoPagamento}.tsx`, `compras.css`
- Modify: `apps/caixa/src/renderer/src/App.tsx` (aba `Compras` no lugar de `Entrada` no módulo Estoque); remover `telas/Entrada.tsx` (a API `registrarEntrada` fica)
- Test: `apps/caixa/test/compras-telas.test.tsx`

Textos literais da spec §Telas 2. `NovaCompra` serve aos dois casos (prop `nota?: conferência`): linhas com insumo, embalagem, quantidade, custo total e unitário calculado (como a Entrada antiga); bipar (Enter na busca com só dígitos) chama `acharCodigoBarras`; desconhecido abre a escolha de insumo e guarda em `aprender`. `LancarNota`: cartão `Enviar a nota` + `<input type="file" accept=".xml">` lido como texto → `conferirNota` → `NovaCompra` preenchida (linha não ligada: `Escolha o insumo`; opções insumo existente / `Insumo novo` / `Não entra no estoque`); quantidade no estoque = qCom × fator mostrada na linha; `jaLancadaEm` mostra o erro e não deixa lançar. `BlocoPagamento`: `Pago`/`A prazo`, formas, `Pago em`, parcelas (uma de 30 dias por padrão, `+ Parcela`, nota → duplicatas), texto `A compra entra como paga no Financeiro, em Compras de estoque.` / `A compra entra como conta a pagar no Financeiro, em Compras de estoque.`. `Lançar a compra` / `Lançar a nota` desligados até estar tudo válido.

- [ ] **Step 1:** Testes: compra sem nota com 2 linhas pagas em Pix chama `lancarCompra` com os valores; bipar código conhecido adiciona a linha com a embalagem; nota do fixture (lida via `conferirNota` falso) mostra 3 linhas, `Escolha o insumo`, parcelas 660,00 × 2, e só lança depois de ligar tudo; nota já lançada mostra `Esta nota já foi lançada em 28/11/26.`; parcelas que não batem mostram o erro; histórico abre detalhes e `Estornar compra` pede motivo + PIN.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): compras e lançamento de nota no estoque`.

### Task 10: Ponta a ponta, prévia, prints e documentação

**Files:**
- Create: `apps/caixa/test/compras-ponta-a-ponta.test.ts`
- Modify: `apps/caixa/.previa/previa.tsx` (git-ignorado: `window.api` falso com fornecedores e compras de exemplo), `docs/DECISOES.md` (seção "Fornecedores e compras"), `docs/telas/` (prints `fornecedores-*.jpg`, `compras-*.jpg`)

- [ ] **Step 1:** Ponta a ponta com banco em memória e a API real: cadastrar insumos → lançar a nota do fixture a prazo → pagar a 1ª parcela com dinheiro do caixa (caixa aberto, gaveta cai) → perfil do fornecedor com R$ 660,00 a pagar → estornar o pagamento → estornar a compra → estoque e custo como no início; sync com remoto falso sobe fornecedor, código e eventos.
- [ ] **Step 2:** `pnpm -r typecheck` e `pnpm vitest run` → tudo PASS (anotar o total de testes).
- [ ] **Step 3:** Prévia na porta 5181 e prints lado a lado com os do 360giro (lista, novo fornecedor, perfil, compra sem nota, lançar nota, conferência).
- [ ] **Step 4:** `docs/DECISOES.md` com as decisões tomadas na construção.
- [ ] **Step 5:** Commit `docs: prints e decisões de fornecedores e compras`.
