# Decisões tomadas na construção (estoque + ficha técnica, 27/11/2026)

Decisões que o assistente tomou durante a execução do plano, na ordem, cada uma com o custo se estiver errada. Pendências conhecidas estão marcadas como (parked).

- Ruling: Task 1 "vitest.workspace.ts" — use the mechanism the installed Vitest supports (root vitest.config.ts with test.projects in Vitest ≥3) — spec silent, plan names a deprecated file — cost: config rename.
- Ruling: parseReais("1.234") (dot + 3 digits, no comma) = 123400 (thousands) — BRL convention — cost: one edge case.
- Ruling: commit trailer stays "Co-Authored-By: Claude Opus 5.5" — session attribution rule — cost: cosmetic.
- Ruling: parseReais accepts negatives ("-5,5" → -550) — perdas/ajustes may need negatives; callers validate sign — cost: one validation at UI.
- Ruling: Task 3 clarifications sent (movement fields, missing saldo = 0, one aviso per insumo, ErroEscolha also for unknown opção/grupo with message `Escolha ${min} em ${grupo.nome}`, deterministic order, garrafa without volume → insumo_inexistente, quantidade must be positive integer) — spec silent, needed for later tasks' tests (Task 12 expects "Escolha 1 em Álcool") — cost: small rework.
- Ruling: Task 4 — custoMedio rounded to integer centavos per unidade principal; custoPorUnidadeBase unrounded; custoTeorico rounds once at end; acréscimos ignored in cost — spec says centavos inteiros — cost: ≤0.5 centavo per unit drift.
- Ruling: Task 5 — omitted aberta on garrafa = unchanged; simples ignores aberta; valor = round(qBase × custoBase); negative counts throw — spec silent — cost: UI must send aberta explicitly to zero it.
- Ruling: Task 6 — first occurrence wins on duplicate key ('Duplicada na planilha'); empty categoria → 'Sem categoria'; negative preço ignored; codigo optional — spec silent — cost: user re-imports.
- Ruling: Task 7 — schema as TS string (schema.ts) instead of schema.sql — Electron bundling — cost: file rename. Upserts by id; pendentes in rowid order; cadastrosAlteradosDesde strict >.
- Ruling: Task 7 Important #1 (SELECT before INSERT OR IGNORE) — SqlDriver.run may return the changes count (number); inserirMovimentos uses it — driver-internal, plan interface widened compatibly — cost: none.
- Ruling: Task 7 Important #2/#3 (pendentesSync/marcarSincronizados/cadastrosAlteradosDesde without lojaId) — plan-mandated signatures; sync is per device and pushes everything pending on that device regardless of loja; rows carry loja_id so the server scopes them — code stands — cost: none for single-loja devices; revisit for multi-loja devices.
- Ruling: transaction() becomes re-entrant (inner calls run inside the outer tx) — Task 8 services need it — cost: none.
- Ruling: Task 8 — perda stores motivo in referencia as `perda:<motivo>`; contagem uses one referencia (novoId) for the whole count in one transaction; entrada embalagem null → fator 1; produto not found → Error — Movimento has no motivo field — cost: motivo parsing in Task 13 history.
- Ruling: Task 8 simularVenda custoTeoricoCentavos = per-unit × quantidade (total of the simulated sale) — matches what a sale costs — cost: Task 12 UI must label it total.
- Ruling: Task 9 — movimentos upsert uses ignoreDuplicates (ON CONFLICT DO NOTHING) so RLS needs no UPDATE on movimentos; ids/loja_id as text in Postgres; sync marks in sync_estado keys 'ultimo_envio_cadastros' and 'ultimo_recebimento_cadastros'; applying remote cadastros uses salvarInsumo/salvarProduto keeping remote atualizadoEm — cost: echo re-send of received cadastros (harmless under LWW).
- Ruling: Task 9 — my order ruling broke LWW (older unsent local overwrote newer remote). Fix before review: receive-then-send for cadastros, plus Postgres BEFORE UPDATE trigger on insumos/produtos keeping OLD row when NEW.atualizado_em < OLD.atualizado_em — spec 'última edição vence' — cost: one migration trigger.
- Ruling: remotoSupabase takes an authenticated SupabaseClient; Task 10 must create it and sign in (device account from .env) — RLS depends on auth.uid() — cost: Task 10 scope +1 step.
- Ruling: Task 9 — trigger uses clock_timestamp() and fetch uses a 5-minute safety margin under the server cursor (idempotent re-apply); local SQLite PK stays id (device UUIDs) — closes long-transaction gap — cost: small re-fetch.
- Ruling: Task 10 — lojaId constant 'origem' (config file); seed dados/cardapio-origem.json into an empty produtos table on first run; Supabase creds from apps/caixa/.env (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_EMAIL, SUPABASE_SENHA) with .env.example committed; missing creds → sync off, app works offline; pnpm onlyBuiltDependencies must allow electron/esbuild.
- Ruling: criarApi methods return plain JSON only; saldos → Saldo[] — contextBridge serialization — cost: screens build maps locally.
- Ruling: Task 12 — add api `custosBase(): Record<insumoId, number>` (custoPorUnidadeBase∘custoMedio per insumo) so the ficha editor computes custo teórico locally with core custoTeorico using the first opção of each grupo; simular venda shows total custo labeled "Custo da venda" — API had no cost source — cost: one API method.
- Ruling: Task 13 step 5 (ask owner for Saipos export) already satisfied — real file imported in Task 6b, MAPA_SAIPOS updated. Importar screen: detect Saipos export by headers "Tipo" + "Código Saipos" → importarExportSaipos, else importarCardapio.
- Ruling: supersede Task 4 rounding ruling — entradas store custo_total_centavos (integer) and custo médio = Σtotal/Σqty unrounded (REAL); round only in display/custoTeorico — spec "centavos inteiros" applies to money amounts, not per-gram rates — cost: schema migration v1→v2 (no real data yet).
- Ruling: fresh-install restore = on first run with empty movimentos and sync configured, pull the loja's movimentos (paginated) before enabling Contagem/Entrada/Perda/Venda writes; screens show "Restaurando dados da nuvem…" until done — spec "sem perder nem duplicar" — cost: one extra Remoto method.
- Ruling: test sales use referencia prefix `teste:<uuid>` and are excluded from future reports; UI says stock is corrected by contagem — cost: reports must filter prefix.
- Ruling (parked): restore without loja_id filter — today one loja, one membro per device; local queries all filter by loja_id so balances are unaffected — real but deferred; must be fixed before a user is member of 2+ lojas — cost: other lojas' data downloaded locally.
- Ruling (parked): restore offset paging can skip rows if another device syncs late mid-restore — keyset paging later — cost: rare permanent drift on a fresh install, fixable by a contagem.

## Pendências menores registradas nas revisões

- Task 1: minor (deferred): busca.ts:97 eslint-disable comment with no ESLint + Obj=Record<string,any> loose typing
- Task 1: minor (deferred): busca.test.ts ids helper uses any; debounce untested (as original)
- Task 2: minor (deferred): parseReais edge inputs untested ('', 'R$', NaN, multiple dots, '12,', ',5'); '1.2345' → 12345 inconsistent with 3-digit thousands rule; Math.round float edges / -0
- Task 3: minor (deferred): ErroEscolha message for max exceeded reuses "Escolha min em X"; duplicate opção ids double-count; volume cast; tests missing fixo+opção same-insumo sum, Red Bull 2L dose path, excess message/grupoId
- Task 4: minor (deferred): custoMedio with negative/zero entrada qty skews avg; test helper name `entrada` misleading; rounding test needs comment
- Task 5: minor (deferred): movement builder duplicated in baixa.ts/contagem.ts (extract if a 3rd appears); `+0` needs comment; custoBase NaN unchecked; fractional garrafa principal accepted
- Task 6: minor (deferred): updated produto shares ficha/faixasPreco refs; numeric price test only checks length; no test for dup of existing row
- Task 7: minor (deferred): marcarSincronizados not atomic across 500-id chunks; CRLF churn in fix commits (asked to restore LF)
- Task 6b: minor (deferred): complementos of produtos in `existentes` reported as "sem produto"; porChaveExistente loop duplicated with importarCardapio; complemento grupo named "Tamanho" would merge with size grupo; CLI pesáveis untested
- Task 8: minor (deferred): empty-ficha venda writes nothing so no idempotency marker
- Task 8: minor (deferred): IN(...) list could hit SQLite variable limit for huge contagens
- Task 9: minor (deferred): echo re-send of received cadastros; unchecked row casts
- Task 9: minor (deferred): offset pagination can skip boundary rows under concurrent writes (margin recovers); local SQLite PK is id only (one loja per device)
- Task 10: minor (deferred): IPC sender origin not checked; .env path inside asar when packaged; no main-side arg validation
- Task 11: minor (deferred): Insumos list shows inactive insumos while Entrada hides them; setState after unmount
- Task 11: minor (deferred): telas.css still has partially unscoped selectors (.tabela td, .form select, .entrada input); Entrada key={e.nome} with legacy duplicate names
- Task 12: minor (deferred): 804 buttons + nested scrollers in BuscaProdutos; custosBase not refreshed; checkbox silently ignores past max; editor may overwrite a sync update made while open; custosBase test not seen RED
- Task 12: minor (deferred): pendente guard via state (ref sturdier); errosGrupo stale until next save; option literally named "Nenhum" ambiguous
- Task 13: minor (deferred): histórico effect has no cancellation for out-of-order responses; Importar ctx hardcodes lojaId (overridden by API)
- Task 13: minor (deferred): import preview lost on partial save failure; FS detection naive with quoted commas; histórico unbounded and no out-of-order guard; setErro(null) wipes initial load error
