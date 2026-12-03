# Pedidos & Delivery + Modo leitor status — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Quadro de pedidos da cozinha (Lista e Colunas) com status por tipo de venda, código de barras no papel da cozinha, e o Modo leitor status (leitor USB neste computador e leitor pela câmera do celular).

**Architecture:**
- **core:** `numeroPedido` no `itens_lancados`, evento `pedido_status`, `pedidosDoDia(eventos, …)` (deriva pedidos, status, cancelado, tipo), `proximoStatus(fluxo, tipo, atual)`, validação no `decidir`.
- **db/sync:** numerar pedidos no `executarComando`; `config_loja.fluxo_pedidos` (SQLite **v9**, Supabase **0008**); consulta dos pedidos.
- **impressão:** CODE128 (`GS k`) + `Pedido N` no papel da cozinha.
- **caixa:** módulo Pedidos & Delivery, Configurar, modal Modo leitor status, faixa do leitor, escuta HID; botão Pedidos do PDV abre o quadro.
- **servidor:** rota HTTPS do leitor no celular (certificado autoassinado gerado uma vez), token rotativo, página com câmera.

**Spec:** `docs/specs/2026-12-03-pedidos-leitor-design.md`.

## Global Constraints
- Branch `feat/painel-dono`. Eventos nunca editados. LF. Cores só por variáveis do tema. Textos literais dos prints.
- Migração só aditiva (v9, 0008). Eventos antigos sem `numeroPedido` não entram no quadro e nada mais muda.
- Nunca push. Nenhuma senha digitada pelo agente.

## Review Focus
1. **Pedido e status:** lançar 2 itens (1 da cozinha, 1 do bar) cria o pedido N só com o da cozinha; lançar só bebida não cria pedido nem número. Status sem evento = Novo; `avançar` segue o caminho do tipo (Balcão pula Em entrega); no último, `Este pedido já está finalizado`. Cancelar todos os itens da cozinha → Cancelado. Teste na Task 1.
2. **Numeração:** sequencial por loja, sem buraco por lançamento sem cozinha, idempotente (repetir o comando não gasta número). Teste na Task 1.
3. **Papel da cozinha:** bytes ESC/POS com `GS k` CODE128 de `000123` e o texto `Pedido 123`; reimpressão igual. Teste na Task 1.
4. **Migração:** v8→v9 mantém dados; sync leva e traz `fluxo_pedidos`. Teste na Task 1.
5. **Leitor Kanban:** leitura rápida + Enter fora de campo avança; digitação manual pausa; faixa reativa. Teste na Task 3.
6. **Leitor no celular:** token inválido → 401; QR novo invalida o anterior; leitura avança o pedido. Teste na Task 4.

---

### Task 1: core + db + sync + impressão
**Files:** core `comanda/tipos.ts`, `comanda/comandos.ts` (comando `avancar_pedido` / `mudar_status_pedido`), novo `pedidos.ts`, `index.ts`; db `schema.ts` (v9), `comandas.ts` (numerar, consultar pedidos), `pessoas.ts` (config `fluxoPedidos`); sync `supabase.ts`; `supabase/migrations/0008_fluxo_pedidos.sql`; impressão `escpos.ts`/`layouts.ts`/`fila.ts`.
- [ ] Testes: Review Focus 1–4.
- [ ] FAIL → implementar → PASS; `pnpm vitest run`, `pnpm -r typecheck`.
- [ ] Commit `feat: pedidos da cozinha com número, status e código de barras (v9, 0008)`.

### Task 2: quadro Pedidos & Delivery + Configurar
**Files:** Create `apps/caixa/src/renderer/src/telas/pedidos/` (Pedidos.tsx, Lista, Colunas, Detalhe, Configurar); Modify `casca/modulos.ts` (o módulo deixa de estar em construção), `pdv/Pdv.tsx` (botão Pedidos abre o quadro), IPC (`pedidos`, `mudarStatusPedido`, `salvarFluxoPedidos` com gerente).
- [ ] Testes: textos literais dos dois prints; filtros com contagem; abas da Lista; detalhe; Colunas com arrastar (avança/volta); Avançar respeita o caminho; Finalizados só do dia; Configurar salva com PIN; ao vivo atualiza.
- [ ] FAIL → implementar olhando os prints → PASS.
- [ ] Commit `feat(caixa): quadro de pedidos e delivery`.

### Task 3: Modo leitor status — Leitor Kanban
**Files:** Create `telas/pedidos/ModoLeitor.tsx`, `useLeitorKanban.ts`, faixa do leitor no topo (casca).
- [ ] Testes: Review Focus 5; textos literais do print; selo INATIVO/ATIVO; ativação por computador (localStorage); aviso `Pedido 123 → Em preparo`; `Pedido 123 não encontrado`.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat(caixa): leitor kanban de pedidos`.

### Task 4: Leitor no celular
**Files:** `apps/caixa/src/main/servidor.ts` (ou um servidor HTTPS irmão), geração do certificado autoassinado (uma vez, guardado no userData), rota `/leitor` + API de avançar com token; aba LEITOR NO CELULAR (QR, recarregar, aviso); página do leitor (câmera com `BarcodeDetector`, campo manual quando não houver).
- [ ] Testes: Review Focus 6; QR contém endereço + token; recarregar troca o token; página sem BarcodeDetector mostra o campo.
- [ ] FAIL → implementar → PASS.
- [ ] Commit `feat: leitor de pedidos pelo celular`.

### Task 5: prévia, DECISOES, prints
- [ ] Prévia (git-ignorada) com pedidos em cada status.
- [ ] Seção "Pedidos & Delivery" no DECISOES.
- [ ] `pnpm vitest run` e `pnpm -r typecheck`.
- [ ] Commit. O controller tira os prints.
