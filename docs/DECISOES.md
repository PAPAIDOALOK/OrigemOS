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

# Parte 2 (caixa + comandas, 28/11/2026)

Mesmo formato da parte 1: decisões do assistente durante a execução do plano, cada uma com o custo se estiver errada.

- Ruling 1: `balcao?: boolean` no comando `abrir` e no evento `comanda_aberta`; balcão pode abrir sem mesa nem cartão, só pela origem `caixa` — a spec diz que balcão abre e fecha na mesma tela — cost: um campo opcional.
- Ruling 2: até a Task 7, `itensImpressos` vinha só de linhas 'impresso' ou vistas (nenhuma ainda); os testes de cancelar-depois-de-imprimir da Task 3 usam `Situacao` direto e os da Task 5 semeiam a fila à mão — cost: nenhum.
- Ruling 3: o passo "celular de verdade" da Task 13 não cabe a um subagente; no lugar, teste ponta a ponta com servidor real em porta 0 e uma fumaça sem janela (caixa + garçom buildados, `GET /` e `/manifest.webmanifest`); o celular real fica para o dono — cost: checagem manual pendente.
- Ruling 4: `itens_transferidos.itens[]` leva o instantâneo do item (`ItemLancado & {pessoaId, lancadoEm}`); cada comanda é reduzida só pelos próprios eventos e a Task 5 grava uma cópia por comanda — o plano dizia "mesmo conteúdo, comandaId diferente", mas o evento não tinha os dados do produto — cost: mudança de tipo na Task 1.
- Ruling 5–8: `decidir` devolve a transferência duas vezes (cópia da origem e do destino); `pagar` por itens exige valor igual à soma (`Valor diferente dos itens escolhidos`, `Quantidade maior que a aberta`) e valor aplicado ≤ 0 vira `Nada a pagar`; o gerente do PIN precisa ser ativo e gerente; dinheiro formatado por `dinheiro.ts` — cost: pequeno retrabalho.
- Ruling 9: arquivos de comanda foram commitados com CRLF; normalizados para LF num commit separado (`chore`) e toda dispatch seguinte diz "mantenha LF" — a parte 1 teve o mesmo ruído — cost: um commit barulhento.
- Ruling 10–13: `comandoId` opcional como chave de idempotência (tabela `comandos_executados`); cancelar item transferido devolve o estoque do item original na proporção; a fila de impressão tem uma linha por lote (`id = loteId`); `itensImpressos` vem da fila (impresso ou visto) — cost: nenhum.
- Ruling 14: a devolução de estoque ao cancelar ignora `abertura_garrafa` (a garrafa continua aberta, só o consumo da dose volta) — realidade física — cost: nenhum.
- Ruling 15: o conteúdo da fila fica em JSON no banco e o `processarFila` monta o ESC/POS na hora de imprimir, para o db não depender do pacote de impressão — cost: nenhum.
- Ruling 16: editar a migração v3 no lugar é seguro: o banco real do dono (`%APPDATA%\caixa\origem.db`) está na v2 e a parte 2 nunca rodou nele; a v3 congela no merge — cost: nenhum.
- Ruling 17–19: PIN errado 5 vezes em 5 minutos bloqueia (429 `Muitas tentativas. Aguarde 5 minutos.`); o operador do caixa (IPC) vive só na memória do main (`Entre com seu PIN`); sem o build do garçom o servidor mostra uma página avisando — cost: nenhum.
- Ruling 20: cadastros pelo IPC (pessoas/PIN, aparelhos, impressoras, mesas, categorias, produtos) exigem operador gerente, exceto quando a loja ainda não tem gerente ativo (para criar o primeiro); `rejeitarAparelho` incluído — cost: o caixa precisa de PIN de gerente para configurar.
- Ruling 21: a tela de login do operador (PIN, "trocar operador") fica na Task 10, porque todo comando do IPC precisa de operador; a Task 11 reaproveita — cost: nenhum.
- Ruling 22–23: o último gerente ativo não pode ser rebaixado nem desativado (no db); a página de teste da impressora vai pela fila (`imprimirTeste`) e usa a impressora escolhida — cost: nenhum.

## Pendências menores registradas nas revisões (parte 2)

- Task 1: minor (deferred): `estado.ts:75` cópia rasa de `escolhas`; faltam testes de quantidade→0, `balcao: true` e `sessaoId` nulo; `ev()` usa cast `as`; o reducer aceita transferir unidade paga ou cancelada (a validação da Task 3 bloqueia).
- Task 2: minor (deferred): `aplicarPagamento` em dinheiro com restante 0 devolve valor 0 (a Task 3 rejeita); `dividirIgual` não valida o valor; teste RF2 estranho; sem guarda para `quantidadeAberta < 0`.
- Task 3: minor (deferred): dinheiro por itens pode aplicar menos que a soma dos itens; ramo morto em `comandos.ts:213`; sem checagem de faixa do cartão; mesa/produto inativo aceito; erro enganoso em `juntar` sem `novosIds`; helper `erro` só olha `instanceof Error`; faltam testes (trocar_mesa null, juntar sem novosIds, recebido < valor, "Comanda não encontrada", cancelar em comanda fechada, `structuredClone` do juntar); RED do TDD não registrado.
- Task 4: minor (deferred): teste "fecha sem exigir comandas fechadas" não prova nada; `resumoSessao` ignora eventos depois de `caixa_fechado`; motivo guardado sem `trim`; `exigirCaixa`/`montarEvento`/`Corpo` viraram API pública; `abertura.sessaoId ?? ''` esconde nulo.
- Task 5: minor (deferred): `comandasAbertas` repete em SQL a regra de aberta/fechada; `quantidadeLancada` varre todos os `itens_lancados` com `json_each`; `ultimaSessao(...)!` no ramo de repetição; reativar pessoa sempre limpa o PIN (intencional).
- Task 6: minor (deferred): nenhum teste fixa a ordem `seq` contra `id` (pagamento + estorno empatados com ids invertidos); `seq` é por aparelho (empate entre aparelhos cai no rowid); teste de `seq` quase tautológico; mapeamento de `enviar/baixarEventos` sem teste; jsonb normaliza o texto de `dados`; a guarda do restore só olha `movimentos`; `restaurarMovimentos` ganhou o parâmetro `lojaId`.
- Task 7: minor (deferred): `colunaDupla` estoura RangeError com texto longo à direita; cancelamento imprime só `itens[0]`; teste de timeout usa 10.255.255.1 e esperas de 50 ms; sem teste de cancelamento em 58 colunas; transporte Windows sem teste em impressora real (here-string por stdin, nomes com acento); sem coluna "ativa" em impressoras; fila sequencial entre impressoras (uma travada atrasa as outras em até 10 s); linhas com erro tentam de novo a cada ciclo, sem recuo.
- Task 8: minor (deferred): 422 vs 403 para a mesma mensagem de gerente; `ConteudoFila` duplica o tipo do payload do pacote de impressão; job novo pode esperar até 3 s; sem checagem de Host/Origin (DNS rebinding); sem fallback de SPA; corpo em chunks acima do limite e WS mudo por 5 s sem teste; mapas dos limitadores nunca limpam chaves antigas; `salvarInsumo` sem exigir gerente; `ficha.test.tsx` com timeout subido para 15 s.
- Task 9: minor (deferred): os minutos do `MapaMesas` ficam velhos sem re-render (quem chama deve dar o tique); o pacote não traz CSS (os estilos da busca ficam em `telas.css` do caixa).
- Task 10: minor (deferred): falha em `comandasFechadasDaSessao` deixa o mapa em branco; `recebidoTxt` compartilhado entre modos; corrida ao retomar comanda de balcão.
- Task 11: minor (deferred): `pinDeGerente` conta PIN que não é de gerente como falha e `entrarOperador{exigirGerente}` não (inconsistente, seguro); preset de impressora sem transporte fica pendente (sem plano B); build do caixa não rodado de novo na rodada 2; `imprimirTeste` sem exigir gerente.
- Task 12: minor (deferred): `esquecerFalha` antes de `assinar` deixa a barra velha até o próximo evento da fila; `descartando` não limpa na falha; a guarda de confirmação só olha `comandoId`; reset pós-login sem teste no nível do app; WS `pronto` dispara recarga extra; WS 4401 tenta para sempre; `verificar` roda duas vezes com sessão expirada; `out/garcom` some um instante ao rebuildar; o garçom é buildado duas vezes em `pnpm -r build`.
- Geral (parte 2): o `electron-builder` não está configurado, então a cópia de `out/garcom` para um app empacotado não foi verificada; o teste com celular de verdade, Firewall do Windows e impressora real está pendente com o dono.
