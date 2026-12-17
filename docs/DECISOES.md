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

Revisão final da parte 2 (onda de correções):

- C-1: banco "vazio" para restaurar da nuvem = sem movimentos, sem eventos e sem `sync_estado.restaurado = 'sim'`; a marca é gravada ao restaurar e a cada evento ou movimento local (no `gravarEventos` e no `inserirMovimentos` não sincronizado) — se estiver errado: uma reinstalação que já gravou algo localmente antes da nuvem responder nunca restaura (precisa apagar o banco e abrir de novo).
- I-1: estorno feito numa sessão de pagamento recebido em outra sai da forma original na sessão que estornou (`resumoSessao` recebe os pagamentos originais); `porForma` pode ficar negativo — se estiver errado: só a tela de fechamento mostra um valor negativo na forma.
- I-2: cancelar item com pedido da cozinha pendente/erro desconta a quantidade do pedido (o JSON e `itens` andam na mesma ordem); pedido que esvazia fica `visto = 1` com `ja_impresso = 0`; a fila relê a linha antes de cada envio — se estiver errado: o item cancelado durante o envio (milissegundos) ainda sai impresso, sem aviso.
- I-3: o aviso no topo conta pedido da cozinha não visto com erro ou pendente há mais de 10 s (a fila roda a cada 3 s, então antes disso é a impressão a caminho) e mostra o erro mais recente da fila; lê `filaImpressao` a cada 5 s — se estiver errado: o aviso demora até 15 s para aparecer.
- I-4: revogar apaga a linha do aparelho (token some, 403 `Aparelho não cadastrado: peça acesso de novo`); o main fecha na hora o WebSocket dele (código 4403) e o próximo aviso também fecharia — se estiver errado: o nome do aparelho revogado some do banco (os eventos guardam só o id).
- I-5: lançamento recusado guarda os itens por `comandaId` e devolve ao carrinho no próximo "Lançar" daquela comanda, com ids novos; "Ok" no aviso esquece, como na abertura recusada — se estiver errado: o garçom redigita os itens.
- M-1: o celular lê `/api/dados` ao entrar, em "Tentar de novo" e quando o WebSocket reconecta (aviso com lista vazia); avisos e comandos aceitos releem só `/api/comandas` — se estiver errado: produto editado no caixa só aparece no celular depois de reconectar ou entrar de novo.
- M-3: ids de item já usados ficam na tabela `itens_usados` (migração v3, mantida por gatilho em `eventos`, então vale também para eventos restaurados da nuvem); lançar/transferir/juntar com id repetido dá `Item repetido` — varrer o JSON de todos os eventos a cada lançamento ficaria lento com o tempo — se estiver errado: uma tabela a mais no banco local.
- M-4: `pagar` só aceita dinheiro, pix, débito e crédito (`Forma de pagamento inválida`); `fiado` segue no tipo para a parte 3 — se estiver errado: a parte 3 tira a trava.
- M-5: "comanda sem itens" = nenhum item não cancelado; some das fechadas do caixa e `reabrir` recusa (`Comanda sem itens`) — se estiver errado: comanda fechada com todos os itens cancelados também não reabre (abrir outra resolve).
- M-7: transferir ou juntar para comanda de balcão é recusado no core (`Não dá para transferir para o balcão`); sair do balcão para mesa continua permitido — se estiver errado: nenhum, as telas já escondiam o balcão como destino.
- P-1: impressora removida = `ativo = 0` (a linha fica porque a fila guarda `impressora_id`); `listarImpressoras` devolve só as ativas; linha que falhou numa removida vai para a primeira ativa do papel; erro espera `min(2^tentativas x 3 s, 60 s)` desde `tentado_em` (coluna nova na v3) e "Reimprimir" tenta na hora — se estiver errado: impressora que volta depois de 5 falhas demora até 60 s para imprimir sozinha.
- P-2: "Abrir gaveta" manda só `ESC p 0 25 250` (pino 2) direto para a primeira impressora do caixa com gaveta, fora da fila (gaveta não espera) e exige operador; erro da impressora aparece ao lado do botão — se estiver errado: gaveta ligada no pino 5 não abre (trocar para `ESC p 1`).
- T-13: a fumaça do garçom real virou `test/garcom-real.test.ts`, pulada quando `apps/caixa/out/garcom` não existe — se estiver errado: em máquina sem build o teste não roda (aparece como pulado).

## Pendências menores registradas nas revisões (parte 2)

- Task 1: minor (deferred): `estado.ts:75` cópia rasa de `escolhas`; faltam testes de quantidade→0, `balcao: true` e `sessaoId` nulo; `ev()` usa cast `as`; o reducer aceita transferir unidade paga ou cancelada (a validação da Task 3 bloqueia).
- Task 2: minor (deferred): `aplicarPagamento` em dinheiro com restante 0 devolve valor 0 (a Task 3 rejeita); `dividirIgual` não valida o valor; teste RF2 estranho; sem guarda para `quantidadeAberta < 0`.
- Task 3: minor (deferred): dinheiro por itens pode aplicar menos que a soma dos itens; ramo morto em `comandos.ts:213`; sem checagem de faixa do cartão; mesa/produto inativo aceito; erro enganoso em `juntar` sem `novosIds`; helper `erro` só olha `instanceof Error`; faltam testes (trocar_mesa null, juntar sem novosIds, recebido < valor, "Comanda não encontrada", cancelar em comanda fechada, `structuredClone` do juntar); RED do TDD não registrado.
- Task 4: minor (deferred): teste "fecha sem exigir comandas fechadas" não prova nada; `resumoSessao` ignora eventos depois de `caixa_fechado`; motivo guardado sem `trim`; `exigirCaixa`/`montarEvento`/`Corpo` viraram API pública; `abertura.sessaoId ?? ''` esconde nulo.
- Task 5: minor (deferred): `comandasAbertas` repete em SQL a regra de aberta/fechada; `quantidadeLancada` varre todos os `itens_lancados` com `json_each`; `ultimaSessao(...)!` no ramo de repetição; reativar pessoa sempre limpa o PIN (intencional).
- Task 6: minor (deferred): nenhum teste fixa a ordem `seq` contra `id` (pagamento + estorno empatados com ids invertidos); `seq` é por aparelho (empate entre aparelhos cai no rowid); teste de `seq` quase tautológico; mapeamento de `enviar/baixarEventos` sem teste; jsonb normaliza o texto de `dados`; a guarda do restore só olhava `movimentos` (corrigido na revisão final, C-1); `restaurarMovimentos` ganhou o parâmetro `lojaId`.
- Task 7: minor (deferred): `colunaDupla` estoura RangeError com texto longo à direita; cancelamento imprime só `itens[0]`; teste de timeout usa 10.255.255.1 e esperas de 50 ms; sem teste de cancelamento em 58 colunas; transporte Windows sem teste em impressora real (here-string por stdin, nomes com acento); fila sequencial entre impressoras (uma travada atrasa as outras em até 10 s). (Coluna `ativo` e recuo após erro: feitos na revisão final, P-1.)
- Task 8: minor (deferred): 422 vs 403 para a mesma mensagem de gerente; `ConteudoFila` duplica o tipo do payload do pacote de impressão; job novo pode esperar até 3 s; sem checagem de Host/Origin (DNS rebinding); sem fallback de SPA; corpo em chunks acima do limite e WS mudo por 5 s sem teste; mapas dos limitadores nunca limpam chaves antigas; `salvarInsumo` sem exigir gerente; `ficha.test.tsx` com timeout subido para 15 s.
- Task 9: minor (deferred): os minutos do `MapaMesas` ficam velhos sem re-render (quem chama deve dar o tique); o pacote não traz CSS (os estilos da busca ficam em `telas.css` do caixa).
- Task 10: minor (deferred): falha em `comandasFechadasDaSessao` deixa o mapa em branco; `recebidoTxt` compartilhado entre modos; corrida ao retomar comanda de balcão.
- Task 11: minor (deferred): `pinDeGerente` conta PIN que não é de gerente como falha e `entrarOperador{exigirGerente}` não (inconsistente, seguro); preset de impressora sem transporte fica pendente (sem plano B); build do caixa não rodado de novo na rodada 2; `imprimirTeste` sem exigir gerente.
- Task 12: minor (deferred): `esquecerFalha` antes de `assinar` deixa a barra velha até o próximo evento da fila; `descartando` não limpa na falha; a guarda de confirmação só olha `comandoId`; reset pós-login sem teste no nível do app; WS `pronto` dispara recarga extra; WS 4401 tenta para sempre; `verificar` roda duas vezes com sessão expirada; `out/garcom` some um instante ao rebuildar; o garçom é buildado duas vezes em `pnpm -r build`.
- Geral (parte 2): o `electron-builder` não está configurado, então a cópia de `out/garcom` para um app empacotado não foi verificada; o teste com celular de verdade, Firewall do Windows e impressora real está pendente com o dono.

# Painel do dono + visual do 360giro (29/11/2026)

A maquete `Documents/Craft Anything/loja-360giro-com-br` (tela de entrada no estilo do 360giro + painel com dados de exemplo) foi fundida aqui: o origem é a base e da maquete veio só o visual (cores, fontes Inter/Montserrat, entrada em duas colunas, tema escuro). Os dados de exemplo dela foram descartados.

- Ruling: o painel é um app web (`apps/painel`) servido pelo caixa em `/painel/` no Wi-Fi da loja, como o garçom — sem nuvem, funciona com a internet caída — cost: fora da loja o dono ainda não vê nada (fica para quando o Supabase estiver configurado).
- Ruling: entrada = aparelho aprovado no caixa + PIN de **gerente** (mesmo fluxo do garçom); o aparelho é compartilhado com o garçom no mesmo navegador, a sessão do painel é à parte (`origem.painel.sessao`) — cost: nenhum.
- Ruling: `GET /api/painel` é só leitura (caixa aberto e por forma, comandas abertas, mesas ocupadas, estoque abaixo do mínimo); garçom recebe 403 `Precisa do PIN de um gerente`; a tela atualiza a cada 10 s — cost: sem tempo real por WebSocket ainda.
- Ruling: marca "Origem" no lugar do logotipo neutro "Minha Loja" da maquete; nada da marca 360giro foi usado — cost: nenhum.
- Ruling: "vendas hoje" = pagamentos com `criado_em` no dia local do caixa, menos os estornados no mesmo dia; fiado conta como venda; ticket médio = total ÷ comandas que receberam pagamento hoje — cost: estorno feito hoje de um pagamento de ontem não desconta de hoje.

# Clientes e fiado (29/11/2026)

- Ruling: `Situacao.atacadoPermitido` (padrão verdadeiro) entra no núcleo e o `decidir` repassa ao `calcularConta` — a faixa de atacado precisa saber se vale para aquele cliente — cost: um campo a mais na situação.
- Ruling: `vincular_cliente` é só do caixa; o celular recebe 422 `Só o caixa pode fazer isso` (do núcleo) tanto ao vincular cliente quanto ao pagar em fiado — a spec limita o fiado ao caixa — cost: nenhum.
- Ruling: o comprovante de fiado imprime pelo `@origem/impressao` (tipo `comprovante_fiado`) — o plano já previa mexer no pacote — cost: nenhum.
- Ruling: regras de cadastro — 55 só é tirado do telefone com 12 ou 13 dígitos; documento só é conferido quando há tipo e número; mês sem dia vale no aniversário; arquivado fica fora da busca e dos aniversariantes; busca só com dígitos procura em telefone e documento; anonimizar apaga também aniversário e documento e mantém arquivado e atacado liberado; frequência conta dias do calendário; compra a prazo conta no total e no ticket — coerente com a spec — cost: pequeno, ajustar a regra se o dono pensar diferente.
- Ruling: o banco recusa estornar o **pagamento a prazo** (o fiado lançado na comanda) quando o devedor ficaria com saldo negativo (`Este fiado já foi recebido. Estorne o recebimento antes.`); estornar um recebimento sempre pode (o saldo só sobe) e receber fiado é idempotente por `receber_fiado:<recebimentoId>` — o livro nunca fica com saldo negativo e reenviar não duplica — cost: o estorno do fiado exige estornar o recebimento primeiro.
- Ruling: `Situacao.atacadoPermitido` do banco = `atacadoParaTodos` da loja ou `atacadoLiberado` do cliente vinculado; o evento de pagamento guarda o `gerenteId` quando o devedor é a loja (consumo da loja pede PIN de gerente) — cost: nenhum.
- Ruling: `listarClientes({ arquivados: true })` devolve só os arquivados; os eventos de fiado incluem o estorno de pagamento a prazo — cost: nenhum.
- Ruling: anonimizar com dívida recusa com "Receba antes de anonimizar." e arquivar com "Este cliente ainda deve R$ X. Receba antes de arquivar."; anonimizar exige PIN de gerente — LGPD sem apagar o livro — cost: nenhum.
- Ruling: transferir ou juntar usa um único `atacadoPermitido` (o destino é precificado com a flag da comanda alvo dentro do `decidir`; a tela cobra cada comanda pela própria conta) — cost: borda rara de transferência entre clientes com atacado diferente.
- Ruling: a anonimização é permanente (direito ao esquecimento): `receberCliente` ignora a versão não anonimizada que chegar da nuvem para um cliente já anonimizado aqui, e a `0004_clientes.sql` tem gatilho que mantém `anonimizado = true` e os campos limpos — cost: desfazer só pelo banco, de propósito.
- Ruling: `abrirWhatsApp` recusa cliente sem telefone ("Este cliente não tem telefone") e sem nada em aberto ("Este cliente não tem nada em aberto"); só abre o link `wa.me` no navegador padrão; o nome da loja na mensagem cai em "Origem" — nada é enviado sozinho — cost: nenhum.
- Ruling: toda a ponte de clientes exige operador entrado (`Entre com seu PIN`); só `anonimizarCliente` exige gerente; `buscarCep` fica aberto — o acesso a dado pessoal fica atribuído a quem entrou, como nas comandas — cost: nenhum.
- Ruling: o histórico do cliente mostra onde foi (comanda ou "Balcão") e as formas de pagamento (`CompraCliente.onde` e `formas`), e compras são agregadas por produto — a spec pede isso no perfil — cost: dois campos a mais no histórico.
- Ruling: a lista de clientes ganha o filtro `Arquivados` (só aparece se houver algum) com `Reativar` — a spec diz que arquivado pode voltar — cost: nenhum.
- Ruling: `lerConfigLoja` e `salvarConfigLoja` viram IPC (gerente, atualização parcial que preserva desconto máximo e janela de atacado) para a chave "Atacado para todos" — cost: nenhum.
- Ruling: a barra do cliente fica no topo da comanda e do balcão; fiado só no modo Valor; o motivo opcional do fiado foi descartado porque o `pagar` do núcleo não tem esse campo; fiado para um cliente não vincula a comanda sozinho (o histórico já inclui as comandas com fiado dele) — cost: sem texto livre no fiado.
- Ruling: o formulário curto de novo cliente guarda o id pela vida do formulário e relê a lista ao voltar; o "Deve R$ X" da comanda é relido quando os pagamentos mudam — repetir "Salvar e selecionar" depois de um pagamento que falhou atualiza o mesmo cliente em vez de duplicar o telefone — cost: nenhum.
- Ruling (ordem de lançamento): aplicar `supabase/migrations/0004_clientes.sql` no Supabase **antes** de o caixa novo sincronizar — o caixa novo envia clientes junto com os cadastros e, sem a tabela na nuvem, toda a sincronização de cadastros para — cost: um passo manual na atualização (está no `apps/caixa/README.md`).
- Ruling (revisão final): a tela Caixa e o caixa do painel mostram `Fiado (a prazo)` entre as vendas e o bloco `Recebimento de fiado` (só as formas com valor), para as linhas fecharem com o dinheiro esperado; o painel recebe `recebimentosFiadoPorForma` — cost: nenhum.
- Ruling (revisão final): consumo da loja (fiado com devedor `loja`) não é venda: fica fora de "vendas hoje", do por hora, dos últimos pagamentos e do "Recebido no caixa" do painel (continua em `porForma.fiado`, como na sessão) — cost: nenhum.
- Ruling (revisão final): `executarComandoCaixa(cmd, comandoId?, gerentePin?)` ganha o PIN do gerente no fim (os chamadores antigos não mudam), conferido pelo mesmo `pinDeGerente` do `executarComando`; o perfil do cliente lista todos os recebimentos (`recebimentosDoCliente`, estornados marcados) com `Estornar` (motivo + PIN do gerente) — cost: a ordem dos parâmetros difere da do `executarComando`, que já tinha `comandoId` no fim.
- Ruling (revisão final): o comprovante de fiado usa datas dd/mm/aa e lista só as compras a prazo em aberto e os recebimentos desde a mais antiga delas; a lista de clientes ordena pelo nome em português (`Intl.Collator('pt-BR', { sensitivity: 'base' })`, empate por ordem de cadastro) — cost: o recebimento que quitou parte da compra em aberto antes da data dela não aparece (raro).

# Fornecedores e compras (30/11/2026)

- Ruling: os tipos da compra (`ItemCompra`, `Parcela`, `NotaDaCompra`, forma de pagamento) moram em `compra.ts` do núcleo e o `tipos.ts` só os importa como tipo — segue o padrão que já existia — cost: nenhum.
- Ruling: o lançamento valida as parcelas — valor inteiro maior que zero, números de 1 a N sem repetir, e compra a prazo precisa de parcelas (`Parcelas inválidas`) — dinheiro mal lançado não entra no livro — cost: uma mensagem a mais além das da spec.
- Ruling: o fornecedor criado pela nota usa a razão social como nome e põe o nome fantasia nas observações (`Nome fantasia: X`); se o CNPJ já existe, usa o cadastrado — o cadastro só tem um campo de nome — cost: o dono pode preferir o fantasia (dá para editar).
- Ruling: compra paga à vista grava o pagamento da parcela 1 com id `<compraId>:1` na hora do lançamento; compra de total zero não gera pagamento — cost: nenhum.
- Ruling: pagar com dinheiro do caixa exige caixa aberto (`Abra o caixa para pagar com dinheiro do caixa`) e sai como sangria; estornar esse pagamento (ou a compra paga assim) devolve o dinheiro com um suprimento e também exige caixa aberto — a gaveta e o esperado do fechamento sempre batem — cost: para estornar é preciso abrir o caixa antes.
- Ruling: estornar compra e estornar pagamento exigem PIN de gerente e motivo; um segundo estorno é recusado com `Compra já estornada` ou `Pagamento já estornado`, que aparece na tela, e nada acontece em dobro — cost: nenhum.
- Ruling: o estorno da compra é aceito mesmo se o estoque já foi usado: o insumo fica negativo e a API devolve `{ avisos }` com `estoque_negativo`, que a tela mostra como `Estoque de X ficou negativo` — não trava o dono por algo que já aconteceu — cost: o aviso é só informação.
- Ruling: o estorno devolve o custo médio exatamente ao de antes (movimentos de sinal contrário, com o mesmo custo unitário da entrada) — cost: nenhum.
- Ruling: a mesma nota não entra duas vezes (`Esta nota já foi lançada em dd/mm/aa.`); depois de estornada a compra, a nota pode ser lançada de novo — cost: nenhum.
- Ruling: o caixa aprende os códigos na hora de lançar: EAN vale para a loja toda e `cnpj:código` vale por fornecedor; uma linha marcada `Não entra no estoque` fica lembrada como ligação sem insumo; código bipado que cai numa linha sem código a preenche e soma — cost: nenhum.
- Ruling: na nuvem, o código é único por loja, tipo e código; a `0005_fornecedores.sql` leva fornecedores e códigos e o caixa novo os envia junto dos cadastros — cost: nenhum.
- Ruling (ordem de lançamento): aplicar `supabase/migrations/0005_fornecedores.sql` no Supabase (depois da 0004) **antes** de o caixa novo sincronizar — sem as tabelas na nuvem, toda a sincronização de cadastros para — cost: um passo manual na atualização (está no `apps/caixa/README.md`); a migração ainda não foi rodada num Postgres de verdade.
- Ruling: toda a ponte de fornecedores e compras exige operador entrado (`Entre com seu PIN`); só os estornos exigem PIN de gerente; o WhatsApp do fornecedor usa o celular, senão o telefone, abre só o link `wa.me` sem texto e recusa fornecedor sem número (`Fornecedor sem telefone`) — cost: nenhum.
- Ruling: o perfil do fornecedor não conta compras estornadas nos números; a última compra é pela data de entrada; mostra todas as parcelas (pagas também, para poder estornar) e o último custo por unidade de cada insumo — cost: nenhum.
- Ruling: a aba Entrada sai; entrada de mercadoria agora é pela aba Compras (`Lançar nota` ou `Compra sem nota`); a forma de pagamento começa sem escolha e o botão de lançar só liga depois de escolher; quantidade e custo das linhas da nota são fixos, para a soma bater com o total e as duplicatas — cost: para corrigir um valor da nota é preciso estornar e lançar de novo.
- Ruling: arquivar fornecedor com conta em aberto é recusado, como em Clientes; a lista tem a aba `Arquivados` só quando há algum, com `Reativar` — cost: nenhum.
- Ruling: lista e perfil do fornecedor reusam as classes de estilo dos clientes (`cli-*`) e o hook de CEP foi extraído para `telas/endereco.ts` — cost: nenhum.
- Ruling: textos que a spec não traz e que foram escolhidos na construção: `Pagamentos · N`, `Arquivados · N`, `Resultado · N`, `Pagar conta`, `Cadastrar`, `Salvar alterações`, `O fornecedor "X" será arquivado.`, `Vence dd/mm/aaaa`, `Total em aberto`, `N itens`, `Nenhuma compra registrada ainda.`, `Sem telefone`, `Conferir a nota`, `Confira os produtos e ligue cada linha a um insumo.`, `Código X ainda não cadastrado. Qual insumo é?`, `Escolha como pagou.`, `Escolha o insumo de todas as linhas.`, `Bipe os produtos acima ou pesquise pelo nome.`, `Foto e PDF: em breve. Por enquanto, envie o XML.` e o selo `novo` no fornecedor vindo da nota — cost: o dono pode ajustar a redação.

# Casca igual ao 360giro (30/11/2026)

- Ruling: o menu lateral segue a ordem do 360giro — `Dashboard`, `Caixa`, `Chat`, `Pedidos & Delivery`, `Minha loja`, `Estoque`, `Promoções`, `Clientes`, `Fornecedores`, `Equipe`, `Financeiro`, `Cupom/Nota fiscal`, `Relatórios`, e embaixo, fixos, `Administração`, `Ajuda e tutorial` e `Suporte ao vivo`. Os módulos que ainda não existem abrem a página Em construção (`Este módulo está sendo construído. Em breve ele aparece aqui.`), no lugar da antiga seção "Em breve" do menu — cost: o dono vê no menu módulos que ainda não funcionam.
- Ruling: a antiga tela "Equipe e loja" foi dividida em duas: `Equipe` fica com as pessoas e o PIN; `Administração` fica com o resto (mesas, aparelhos, impressoras, categorias da cozinha e atacado para todos) — cost: nenhum.
- Ruling: no topo, no lugar do "Plano trial" do 360giro, fica o selo de sincronização, com o mesmo formato de pílula com contorno amarelo e o texto de hoje (`Sincronização: ok às HH:MM`; erro em vermelho) — cost: nenhum.
- Ruling: o sino do topo ainda não tem avisos; ao clicar mostra `Sem notificações` — cost: nenhum.
- Ruling: o avatar do topo mostra as iniciais e o nome do operador; ao clicar abre um menu com `Trocar operador`. Somem o texto "Operador:" e o botão solto de antes. Sem operador entrado, não há avatar — cost: trocar de operador agora leva um clique a mais.
- Ruling: o "‹" do topo volta primeiro a subpágina aberta (perfil, novo/editar cliente, compra sem nota, lançar nota, conferir a nota) e, se não houver, o módulo anterior. Na primeira página ele fica escondido. O histórico guarda cada módulo uma vez só (o mais recente vale) e no máximo 20, para não ficar indo e voltando entre os mesmos dois. Sair pelo "‹" depois do `Trocar operador` não mostra o PIN de novo — cost: nenhum.
- Ruling: as telas internas não desenham mais o próprio "‹"; elas avisam o topo do título e do que fazer ao voltar (`usePagina`, em `casca/navegacao.tsx`) — cost: nenhum.
- Ruling: clicar no módulo que já está aberto reabre a página principal dele (a subpágina aberta fecha) — cost: um clique sem querer no menu tira o dono do perfil que estava vendo.
- Ruling: as abas de Caixa e Estoque continuam por enquanto, como pílulas iguais às do print do Estoque; elas mudam nas Partes B (Estoque) e C (Caixa) — cost: a navegação desses dois módulos ainda não é a do 360giro.
- Ruling: os dados do menu ficam em `casca/modulos.ts` e não em `menu.ts`, porque no Windows `menu.ts` e `Menu.tsx` seriam o mesmo arquivo (o sistema não diferencia maiúsculas) — cost: nenhum.

# Estoque igual ao 360giro (30/11/2026)

- Ruling: o Estoque ganha as 8 abas do 360giro, na ordem do print — `Produtos`, `Insumos`, `Fabricação própria`, `Balança`, `Precisa de atenção`, `Trocas e devoluções`, `Métricas`, `Histórico` — e o botão `Cadastrar / Lançar produto` no canto. As antigas telas soltas (Insumos, Produtos, Compras, Contagem, Perdas, Posição, Importar, Simular venda) saíram do menu e vivem dentro do Estoque — cost: o dono que decorou o caminho antigo precisa reaprender.
- Ruling: onde ficou cada coisa que a spec não nomeia: `Perdas` virou o botão `Registrar perda` em `Trocas e devoluções`; `Posição` foi dividida entre o saldo nos cartões de `Insumos` e a aba `Precisa de atenção`; `Simular venda (teste)` fica em `Configurações do Estoque` (a engrenagem); `Importar` fica em `Cadastrar / Lançar produto › Importar lista de outro sistema`; o histórico de compras e os estornos ficam em `Lançar nota › Histórico` — cost: nenhum, só a mudança de lugar.
- Ruling: o `Valor em estoque`, que a Posição mostrava, volta na linha do contador da aba `Insumos` (`N de M insumos · Valor em estoque R$ X`, só insumos ativos) — cost: o valor por insumo não aparece mais em tabela.
- Ruling: ficam como `Em construção` (aviso ou página, sem funcionar): a aba `Balança`, `Etiquetas de preço`, `Do catálogo Origem`, o `Controle de validade` (as chaves aparecem desligadas), `Buscar venda` e `Devolver ao fornecedor` em Trocas, e as sub-abas de `Métricas` que não são `Produtos` — cost: os botões estão no lugar mas ainda não fazem nada. (`Fabricar insumo` estava nesta lista e passou a funcionar em 02/12; ver "Produção em lote".)
- Ruling: em `Precisa de atenção`, o mínimo vale só para insumos (no Origem produto não tem mínimo): insumo ativo com mínimo maior que zero entra como `Zerado` (saldo zero ou menos), `Abaixo do mínimo` ou `No mínimo`; insumo sem mínimo nunca entra, nem zerado, e a tela avisa isso numa nota; garrafa conta as fechadas. As sub-abas Produtos, Fabricação própria e Balança ficam sem itens — cost: insumo importante sem mínimo definido não aparece até o dono definir.
- Ruling: o mínimo em massa (`Configurações do Estoque`) pede confirmação quando o valor é 0 (`Isso tira o mínimo de N insumos e eles deixam de aparecer em Precisa de atenção. Aplicar mesmo assim?`), porque zerar o mínimo apaga todos os alertas de uma vez — cost: um clique a mais; não pede se nenhum insumo tinha mínimo.
- Ruling: `Histórico` mostra os movimentos do período escolhido (padrão `Este mês`) e o seletor `Módulo` só tem `Insumos`, porque só insumo tem movimento no Origem; o filtro `Tipo` tem os 6 tipos (desde 02/12, com `Produção`), a busca é pelo nome do insumo; quando a busca casa com um insumo só, a consulta vai filtrada no banco, senão filtra o que já carregou; vendas do Simular venda aparecem como `Venda de teste`; a lista pagina de 200 em 200 (`Carregar mais`) — cost: a busca não encontra o que está numa página ainda não carregada.
- Ruling: `Métricas` conta faturamento das comandas fechadas no período escolhido (padrão `Este mês`), pela linha final de cada item (preço menos redução). Curva ABC pelo faturamento: A até 80% acumulado, B até 95%, o resto C; produto único fica em A. O consumo da loja (fiado com devedor "loja") não conta como venda, como no painel do dono; comanda dividida entre cliente e loja conta só a parte proporcional do cliente — cost: o faturamento pode ficar abaixo do bruto se o dono quisesse o consumo da casa contado.
- Ruling: em `Métricas`, comanda cancelada não conta, e comanda reaberta e fechada de novo conta uma vez só, pelo último fechamento; a unidade grátis do `Leve N` entra com faturamento zero e a quantidade conta — cost: a unidade grátis pode arredondar 1 centavo.
- Ruling (atualizado em 02/12, ver "Produção em lote": esses produtos agora vêm abaixo dos fabricados, como "Montados na hora"): `Fabricação própria` lista os produtos com 2 ou mais insumos na ficha fixa e mostra `dá para fazer N` (o menor saldo ÷ quantidade entre os insumos da ficha fixa); a aba `Produtos` usa a mesma conta para produto com ficha fixa; o custo do produto conta a primeira opção de cada grupo da ficha — cost: produto sem ficha fixa não tem esse número.
- Ruling: telas do Estoque em fila única — abas e botão numa linha, busca e filtros numa linha (como no print); no 1366px da aba `Insumos` (dois botões no canto) a última aba `Histórico` fica atrás de rolagem lateral — cost: um deslize para ver o `Histórico` nessa aba em tela pequena.
- Ruling: a prévia do desenvolvimento (`.previa`) tem dados de exemplo para todas as abas do Estoque (métricas, movimentos, fichas e insumos zerados/abaixo/no mínimo) para tirar os prints lado a lado com o 360giro; ela não vai para o git — cost: nenhum.
- Ruling: a aba `Métricas` só abre com operador entrado (a API `metricasEstoque` pede o PIN, porque mostra o faturamento da loja); sem operador a aba mostra o pedido de PIN — cost: o dono precisa entrar antes de ver o faturamento.
- Ruling: `Cadastro manual` em `Cadastrar / Lançar produto` só salva com gerente, igual à edição de produto — cost: operador comum consegue abrir o formulário mas não salvar.
- Ruling: `Histórico` e `Métricas` têm o chip de período com menu: `Este mês` (padrão), `Mês passado`, `Últimos 90 dias` e `Escolher datas` (De e Até, o dia do Até entra inteiro; só consulta com as duas datas e De não depois de Até). No `Histórico`, a busca que acha um insumo só passa o insumo ao servidor, então acha movimentos fora da página carregada; com vários insumos casando, continua filtrando no que já carregou — cost: a busca ampla ainda não alcança páginas não carregadas.
- Ruling: produto inativo não aparece em `Produtos` nem em `Fabricação própria`, igual à contagem das Configurações do Estoque; saldo negativo de insumo conta zero no `Valor em estoque` — cost: o produto inativo só é achado reativando-o pela edição.
- Ruling: o botão do canto aparece nas abas `Produtos` (`Cadastrar / Lançar produto`), `Insumos` (`Fabricar insumo` e `Cadastrar insumo`) e, desde 02/12, `Fabricação própria` (`Combinar` e `Fabricar produto`), como nos prints; nas outras cinco abas some — cost: nenhum.

# Caixa e PDV iguais ao 360giro (01/12/2026)

- Ruling: o app não tem barra de menus do Electron (o menu padrão foi removido); o `F11` do próprio PDV é o único jeito de ligar e desligar a tela cheia — cost: no app instalado não há mais o menu Exibir (recarregar e ferramentas do desenvolvedor).
- Ruling: as teclas `F1` a `F11` e `Shift+F4` funcionam mesmo com o cursor num campo de texto, porque não digitam nada; só o `*` (mudar quantidade) fica com o campo, e os números `1` e `2` só valem na janela de devolução ou troca (e sem Ctrl, Alt ou Meta apertados). Com Ctrl, Alt ou Meta apertados as teclas F não fazem nada no PDV (`Alt+F4`, `Ctrl+F4` ficam com o sistema); só o `Shift` vale, no `Shift+F4`. Sem janela nem faixa, o `Esc` é tomado sem fazer nada, para não tirar o app da tela cheia — cost: nenhum.
- Ruling: com uma janela aberta (Atalhos, Consultar preço, Contas a receber, Devolução e troca, Caixa aberto, Finalizar venda), as outras teclas de atalho ficam sem efeito e só o `Esc` vale; com uma faixa (Mesas, Pedidos, Orçamentos, Consignado) e uma janela abertas ao mesmo tempo, o primeiro `Esc` fecha a janela e o segundo volta à venda — cost: para ir de uma janela a outra é preciso fechar a primeira.
- Ruling: o QR do garçom saiu da tela do caixa e ficou em `Administração › Aparelhos`; no PDV, o ícone de ajustes do topo leva para lá — cost: o dono entra em dois cliques para mostrar o QR.
- Ruling: `Pedidos` no PDV é a fila da cozinha (a mesma tela que existia), até a construção de `Pedidos & Delivery`; o aviso de impressora com erro abre essa faixa dentro do PDV e a página Caixa fora dele (com o caixa fechado, fora do PDV, ele abre o PDV só de mesas e pedidos já na faixa `Pedidos`) — cost: ainda não há pedido de delivery nem de balcão nessa faixa.
- Ruling: ficam como `Em construção`: as faixas `Orçamentos` (também pelo `Shift+F4`) e `Consignado` (subtítulo `Em construção`), o botão `Pausar` da janela Caixa aberto (`Pausar: Em construção`) e a devolução e troca de verdade — na janela do `F9` (ou do `↶`), procurar a venda pelo cupom (`Procurar a venda`, `Abrir a venda`) só mostra `Em construção: a troca e a devolução chegam com Trocas e devoluções.` — cost: os botões estão no lugar mas ainda não fazem nada.
- Ruling: depois de fechar o caixa, a página Caixa mostra uma vez a linha `Caixa fechado e conferido · Diferença: … (esperado …, contado …)`, em vermelho quando falta e em verde quando sobra; ela some ao trocar de módulo ou ao acessar o caixa de novo — cost: a diferença não fica guardada para consulta depois.
- Ruling: o carrinho mostra `1 item` no singular (a spec diz `N itens`); lançamentos iguais ficam numa linha só, e a lixeira da linha cancela todos os lançamentos dela, um por vez, com o mesmo motivo e PIN — cost: para tirar só algumas unidades usa-se o `*`.
- Ruling: lançamentos que já têm pagamento ficam de fora do cancelamento da linha, com o aviso `Itens já pagos ficam: estorne o pagamento antes.` — cost: quem pagou uma parte precisa estornar o pagamento antes de cancelar.
- Ruling: o selo de atacado do carrinho só aparece quando o atacado vale para todos; com a opção desligada o atacado só vale para clientes liberados e o selo não aparece — cost: o operador não vê o selo nem para o cliente liberado.
- Ruling: o `F8` (Contas a receber) lista quem deve do maior valor para o menor e, ao tocar, sai do PDV e abre o perfil do cliente; quem deve mas não está na lista de clientes (arquivado, por exemplo) aparece como `(sem cadastro)`, sem poder abrir. O "‹" dentro desse perfil volta para a lista de Clientes, e voltar para Clientes depois de passar por outro módulo também abre a lista, não o perfil — cost: quem saiu do perfil por outro módulo precisa achar o cliente de novo.
- Ruling: nomes de janelas e textos que a spec não traz: `Atalhos do caixa` (F1), `Consultar preço` com a busca `Produto ou código` (F6), `Contas a receber` e `Nenhum cliente devendo.` (F8), `Finalizar venda` (F4), `Mesas` com `Comandas abertas · atualiza sozinho` e `Pedidos` com `Fila da cozinha · atualiza sozinho` — cost: nenhum.
- Ruling: com uma faixa aberta, a barra de busca e botões some (como no print); para trocar de Mesas para Pedidos é preciso voltar ao caixa antes. A busca e a venda continuam montadas por baixo, sem perder o que estava digitado — cost: um passo a mais para trocar de faixa.
- Ruling: com o caixa fechado, a página Caixa mostra, abaixo de `Abrir caixa`, o botão `Ver mesas e pedidos`, que abre o PDV só para ver mesas e pedidos (na faixa `Mesas`): o carrinho mostra `Abra o caixa para vender.`, a busca, o bipe, o catálogo, o `↶`, Orçamentos, Consignado e as teclas `F2`, `F3`, `Shift+F4`, `F4`, `F6`, `F7`, `F8`, `*` e `F9` ficam desligados; valem as faixas `Mesas` e `Pedidos`, o `F1`, o `F11` e o `F10`, que mostra a janela `Caixa fechado` com `Abrir caixa` (leva à página para abrir com o troco) — cost: para vender é preciso sair do PDV e abrir o caixa na página.
- Ruling: leitor de código de barras e foco: ao fechar qualquer janela (×, clique fora, `Esc`, venda paga no `F4`, `Mudar quantidade`…) e depois de tocar num produto do Catálogo, o foco volta à busca. Com o foco fora de um campo de texto (num botão, na página) e sem janela nem faixa aberta, as teclas de texto e o `Enter` vão para a busca (o `*` fica com o Mudar quantidade; um `Enter` sem nada digitado fica com o botão em foco), para um bipe nunca cair no vazio nem "apertar" o produto tocado. Os lançamentos vão para uma fila: um bipe ou um toque com outro lançamento em andamento espera a vez (nada se perde, nada gruda, sem `Aguarde a ação anterior terminar`), e no Catálogo cada toque é uma unidade. Ao abrir, uma janela toma o foco (o primeiro campo, ou a própria janela) e, com ela aberta, nada se bipa — cost: dois toques rápidos sem querer no Catálogo lançam duas unidades.
- Ruling: no Catálogo, `Enter` na busca lança o produto quando só um aparece na grade; com vários ou nenhum não faz nada (não mostra `Produto não encontrado`, que é do Bipe) — cost: nenhum.
- Ruling: com uma faixa aberta (Mesas, Pedidos, Orçamentos, Consignado), `F4`, `F7` e `*` não valem, porque agiriam na venda do balcão que está escondida; as teclas que não valem no momento ficam apagadas no rodapé — cost: para finalizar a venda é preciso voltar ao caixa antes.
- Ruling: a janela Caixa aberto só fecha no clique fora quando está no início; com Reforço, Sangria ou Fechar o meu caixa aberto, o clique fora não fecha (o × e o `Esc` fecham) — cost: nenhum.
- Ruling: o ícone do selo de sincronização do topo do PDV acompanha o estado: o "ok" só com tudo sincronizado, um relógio enquanto restaura e um sino com erro — cost: nenhum.
- Ruling: os dados de exemplo do PDV na prévia do desenvolvimento (`.previa`: caixa aberto, venda de balcão com 3 itens, atacado em horário com janela válida agora, devedores e uma mesa com comanda aberta) servem para os prints lado a lado; a prévia não vai para o git — cost: nenhum.

# Preços e promoções (parte 3a, 01/12/2026)

Decisões tomadas durante a construção, em português simples, cada uma com o custo se estiver errada.

- Ruling: a conta tem sempre a mesma ordem: grupos Leve N, depois atacado (sobre as unidades que sobraram), depois preço promocional, depois preço normal; uma unidade recebe uma regra só — cost: nenhum, é a regra do dono.
- Ruling: cada grupo Leve N pega as unidades **mais caras** e só fecha se a conta ficar mais barata; entre as combinações de grupos vale o melhor total da comanda inteira (empate: mais grupos). O motor nunca cobra mais do que cobraria sem a regra, e uma faixa de atacado só vale se for mais barata que a promoção ou o preço normal da unidade — cost: em regras que se sobrepõem pode escapar a melhor combinação possível.
- Ruling: o preço do grupo se reparte entre as unidades em proporção ao preço cheio de cada uma e os centavos que sobram ficam na última — cost: uma unidade pode ficar 1 centavo acima ou abaixo do que o cliente esperava.
- Ruling: a regra Leve N olha a categoria **atual** do produto (o retrato não guarda categoria) e as regras são lidas ao vivo; editar uma regra ou recategorizar um produto muda o que ainda está em aberto nas comandas abertas — cost: comandas abertas mudam de conta junto com a regra.
- Ruling: o item lançado guarda o retrato (preço base, promoção, composição do combo e acréscimos); no combo os acréscimos das escolhas ficam **por unidade** de combo e cobram por cima do preço do combo — cost: nenhum.
- Ruling: a vigência da promoção e do Leve N é julgada pela hora em que o item foi lançado; a promoção vale a partir do início e acaba **antes** do fim — cost: um item lançado um minuto antes do início paga o normal.
- Ruling: unidade lançada fora da janela do atacado no horário é varejo: não recebe a faixa e não conta para formá-la — cost: quem lança às 16h59 e quem lança às 17h01 podem pagar preços diferentes.
- Ruling: unidades pagas ficam congeladas (cada uma com o seu preço) e continuam contando para formar grupos e faixas; o id do grupo fica gravado no pagamento para um grupo todo pago continuar contado (e o acompanha não voltar ao estoque) — cost: pagamentos anteriores a esta versão não têm o id; só afeta comandas que estavam abertas na atualização.
- Ruling: desconto só no caixa, sempre com motivo, na conta toda ou num item, em R$ ou em % (o % vira R$ na hora, sobre o valor em aberto do alvo); o limite % da loja (padrão 0) vale para o desconto **acumulado** no alvo: (descontos que ele já tem + o novo) × 100 acima de limite × valor bruto do alvo (conta: a comanda toda; item: aquele item; pagas inclusive) pede PIN de gerente, então descontos em sequência não passam do limite; não passa do valor em aberto do alvo nem do que resta da conta, para não virar devolução escondida — cost: para devolver dinheiro é preciso estornar o pagamento, e o caixa pede o PIN mais cedo ao dar um segundo desconto.
- Ruling: o desconto se reparte entre as unidades em aberto em proporção ao preço de cada uma (centavos na última); o desconto de uma unidade já paga fica com ela, e remover o desconto só tira o das unidades ainda abertas — cost: nenhum.
- Ruling: a conta fechada é lida do que foi gravado no fechamento (preço e desconto de cada unidade), nunca recalculada, e o desconto mostrado na conta aberta inclui o das unidades já pagas, igual ao da fechada — cost: nenhum.
- Ruling: o combo baixa o estoque de cada componente com as escolhas de cada unidade, mais os utensílios, a partir da composição do retrato; transferir ou cancelar parte de um combo leva só as escolhas e os acréscimos das unidades que saíram — cost: nenhum.
- Ruling: o produto que acompanha um Leve N baixa o estoque pela ficha **fixa** dele, uma vez por grupo fechado (a mais ou a menos quando o número de grupos muda); não pode ter escolhas nem ser combo — cost: reabrir uma comanda fechada antes desta versão baixa o acompanha pela primeira vez.
- Ruling: o `disp.` do combo é o menor saldo entre os insumos fixos dos componentes; combo sem nenhum insumo fixo mostra `sem controle`; insumo inativo não conta — cost: o `disp.` ignora escolhas que gastam insumo.
- Ruling: pagar por itens soma o preço líquido das unidades em aberto, na ordem em que o pagamento consome; com Leve N ou desconto o valor não é mais `quantidade × preço` — cost: nenhum.
- Ruling: o combo tem preço único (sem separar balcão e loja online), e a aba `Imagens geradas` e o passo `Imagem` do Novo combo ficam `Em construção` até a loja online e a chave de IA existirem — cost: as telas diferem do print nesses pontos.
- Ruling: ao salvar um produto o caixa valida só o combo e a promoção que **mudaram** (um valor ruim que veio da nuvem não trava salvar outro campo); mudar o preço normal revalida a promoção. Horário de atacado inválido e limite fora de 0 a 100 são recusados ao salvar — cost: um valor ruim da nuvem continua valendo até alguém corrigi-lo.
- Ruling: o celular do garçom recebe só as regras Leve N ativas (e produtos inativos só quando são componente de um combo ativo); uma regra desativada depois aparece nas linhas antigas com o texto do motor (`Leve N: nome`) — cost: o rótulo `Leve 3 por R$ 25` some dessas linhas.
- Ruling: a nuvem (`0003_precos.sql`) guarda combo, promoção, regras e a configuração da loja; uma regra que chega da nuvem entra só normalizada, sem validar, para uma regra ruim nunca travar a sincronização — cost: a migração 0003 ainda não foi rodada num Postgres de verdade.
- Ruling: no celular do garçom, em Mesas, no carrinho do PDV e na conferência impressa, cada linha mostra o valor **bruto** (antes dos descontos; o preço por unidade do rótulo da regra também é o bruto) e as linhas de desconto subtraem: soma das linhas − soma dos descontos = TOTAL. A conferência impressa leva uma linha `Desconto` com a soma — cost: nenhum.
- Ruling: importar o cardápio continua depois de um produto recusado pelo caixa (combo ou promoção inválidos); no fim a tela lista `N produtos não foram atualizados:` com o motivo de cada um — cost: a importação pode terminar pela metade sem parar.
- Ruling: a página Promoções só abre com operador entrado (como Caixa, Clientes e Fornecedores); salvar combo, promoção ou regra exige gerente — cost: o dono precisa entrar antes de ver as promoções.
- Ruling: o caixa (main) valida o `acompanha` da regra Leve N ao salvar: o produto precisa existir e não pode ser combo nem ter escolhas — cost: nenhum.
- Ruling: os editores de combo e de preço promocional releem o produto na hora de salvar e mudam só os campos que editam (outra tela pode ter mudado código, ficha, ativo); o combo pode levar produto inativo (aparece marcado `inativo` no seletor), mas não outro combo — cost: nenhum.

## Comanda por nome

Print: `docs/telas/comandas-por-nome.jpg`.

- Ruling: "Pediu a conta" vem de um evento novo `conta_pedida` (sem dados), gravado junto com a linha da conferência na fila de impressão, na mesma transação. Só grava com autor (sessão do garçom ou operador entrado no caixa) e fora da restauração. A cor volta ao normal quando um item é lançado depois do pedido — cost: conferência pedida no caixa sem operador imprime, mas não marca a comanda.
- Ruling: o número `C: n` da comanda por nome é o maior `numero` já usado num `comanda_aberta` da loja + 1, lido do banco local do caixa. Continua depois de fechar; comanda sem nome não gasta número; renomear não dá número — cost: dois caixas abrindo por nome sem sincronizar podem repetir um número.
- Ruling: o cartão de comanda por nome mostra o tempo aberta em `9d 16h24m` / `12h9m` / `35m`; os botões de mesa e de cartão continuam com `R$ x · N min` — cost: dois formatos de tempo na mesma tela.
- Ruling: cores do mapa por classe `status-*`: Disponível (verde, `--sucesso`), Em consumo (azul, `--info`, novo), Pediu a conta (`--aviso`), Ociosa (vermelho, `--perigo`; nenhum item lançado nos últimos 30 min). No caixa ficam fundo suave e borda, não o vermelho cheio do print — cost: no tema escuro "Pediu a conta" fica amarelo, não laranja.
- Ruling: nome repetido numa comanda aberta é recusado ao abrir, ao renomear e ao reabrir (sem diferenciar maiúscula e acento). No celular, abrir um nome que já está aberto leva à comanda existente; no caixa, a abertura é recusada com `Já existe uma comanda aberta com esse nome` — cost: o caixa e o garçom se comportam diferente com o mesmo nome.
- Ruling: só a comanda sem mesa e sem cartão vai para "Comandas sem mesa". O cartão que ganha nome continua nos Cartões como `Cartão N · nome` — cost: nenhum.

## Produção em lote

Desenho: `docs/specs/2026-12-02-producao-em-lote-design.md`. Prints: `docs/telas/fabricacao-escolha.jpg`, `docs/telas/fabricacao-aba.jpg` e, lado a lado com o 360giro, `docs/telas/lado-fabricacao-escolha.jpg` e `docs/telas/lado-fabricacao-aba.jpg`.

- Ruling: a data de fabricação vai na referência dos movimentos, sem coluna nova: `producao:<producaoId>:<AAAA-MM-DD>`, em todos os movimentos da produção (ingredientes, abertura de garrafa e a entrada). A idempotência usa `comandos_executados` (`producao:<producaoId>`), como as compras — cost: quem procurar por `producao:<id>` exato não acha; use `lerReferenciaProducao` ou o começo do texto.
- Ruling: `salvarInsumo` continua sem exigir gerente (as compras criam insumo com qualquer operador), então `Fabricar insumo` e `Produzir` pedem só o operador (PIN). Cadastrar produto exige gerente, como antes — cost: um operador comum pode criar um insumo fabricado.
- Ruling: `Fabricar produto` confere o gerente antes de gravar qualquer coisa: com o operador gerente, ou sem gerente ativo na loja (a mesma regra do caixa), grava direto; senão pede o PIN de um gerente (`entrarOperador` com `exigirGerente`) e só então grava o insumo pronto e o produto. Assim o insumo pronto não fica órfão quando o produto é recusado — cost: o operador comum precisa chamar o gerente para fabricar um produto novo (produzir de novo não precisa).
- Ruling: a `Categoria` do `Fabricar insumo` fica no lugar do print, mas desligada (`Selecionar`), e o `+ novo` avisa que está em construção, porque insumo não tem categoria no Origem e a migração v7 não a criou. No `Fabricar produto` a categoria funciona: escolhe entre as dos produtos ou digita uma nova no `+ novo` — cost: o insumo fabricado não se agrupa por categoria.
- Ruling: as unidades do rendimento são as do Origem (`g`, `ml`, `un`; o print mostra `kg`), e o custo de cada unidade aparece por kg, por L ou por un — cost: quem pensa em kg digita 1500 g em vez de 1,5 kg.
- Ruling: o `Quanto tem uma unidade` do produto pronto (passo Tamanho e embalagem) não é gravado, porque não há campo para ele e a migração está fechada. Serve para liberar a receita (sem ele a receita fica esmaecida com a pílula do print) e para rotular a linha de preço e a prévia — cost: o tamanho some depois de fabricar.
- Ruling: o `Fabricante` mostra só "Origem", só para leitura; o cadastro não tem nome de loja nem CNPJ — cost: não aparece o CNPJ como no print.
- Ruling: o produto pronto é um insumo `un` com receita de 1 unidade (rendimento 1) mais um produto com ficha fixa `[{ pronto, 1 }]`; cada venda tira 1 do pronto e não mexe nos ingredientes. Na aba `Fabricação própria` os dois aparecem como um item só, com o nome do produto; o `Produzir` aponta para o pronto. Um insumo com receita sem produto pronto aparece sozinho — cost: o pronto também aparece na aba `Insumos`.
- Ruling: o custo de cada unidade nas listas da Fabricação própria sai da receita com o custo de hoje dos ingredientes (`custoDaReceita`), não do custo médio do que está no estoque — cost: depois de um aumento de preço, o número mostra o custo de fazer agora, não o do lote guardado.
- Ruling: a aba `Fabricação própria` (e a contagem dela nas Configurações do Estoque) lista os fabricados e, abaixo, os "Montados na hora" (produtos ativos com 2 ou mais insumos na ficha fixa) — cost: nenhum.
- Ruling: ficam em construção: `Fabrico na hora da venda` (Etapa 2), `Combinar` (Etapa 3), a loja online na linha de preço, a foto (Escolher foto, Buscar na internet, Criar com IA) e a validade — cost: o produto feito na hora continua sendo cadastrado pelo editor de produto.
- Ruling: o preço do produto pronto tem só a linha `Balcão`, obrigatória (`Informe o preço de balcão`); o atacado liga na linha e entra como uma faixa (inteiro a partir de 2, preço menor que o de balcão) — cost: mais faixas só pelo editor de produto.
- Ruling: produção em que NENHUM ingrediente tem custo grava a entrada sem custo (`custoTotalCentavos` e `custoUnitarioCentavos` nulos), e o custo médio a ignora em vez de fazer média com R$ 0 — o caso típico é a carga inicial "Já tinha pronto" antes de lançar as compras. Com custo parcial, a entrada leva o custo dos ingredientes que têm, e a tela avisa os que ficaram de fora — cost: o estoque dessa carga não entra no valor em estoque até sair um lote custeado.
- Ruling: o produto pronto cujo insumo foi desativado continua na aba `Fabricação própria` (marcado `Inativo`) enquanto o produto estiver ativo; o insumo com receita inativo e sem produto sai da lista — cost: nenhum.
- Ruling: a conferência do gerente no `Fabricar produto` segue a do caixa: o operador só conta se o cadastro de agora dele está ativo e é gerente — cost: nenhum.
- Ruling (passo de liberação): aplicar a migração `supabase/migrations/0006_fabricacao.sql` no Supabase ANTES de sincronizar esta versão. Sem as colunas `receita` e `tarjas` na nuvem, a sincronização de insumos falha ou apaga a receita — cost: um passo manual na atualização.
- Ruling: o recado depois de produzir diz quando a produção já estava registrada (repetir o mesmo `producaoId`) e lista os ingredientes que entraram sem custo — cost: nenhum.

## Fabrico na hora

Desenho: `docs/specs/2026-12-02-fabrico-na-hora-design.md`. Prints: `docs/telas/fabrico-na-hora-1.jpg` a `fabrico-na-hora-4.jpg` (os 4 passos) e, lado a lado com o 360giro, `docs/telas/lado-fabrico-na-hora-1.jpg` a `lado-fabrico-na-hora-4.jpg`.

Modelo:
- Os `fixos` guardam a receita do **primeiro tamanho** (receita de uma unidade × tamanho₀/unidade). Com mais de um tamanho, o grupo `papel: 'tamanho'` (`fabrico:tamanho`, escolha 1) tem uma opção por tamanho: a primeira leva só a embalagem dela; as outras levam o que falta além do primeiro (receita × (tamanhoₖ − tamanho₀)/unidade) mais a embalagem delas, com acréscimo = preço do tamanho − preço do primeiro. `Produto.precoCentavos` é o preço do primeiro tamanho.
- Os adicionais são o grupo `papel: 'adicionais'` (`fabrico:adicionais`, mínimo 0, máximo = número de opções).
- `FichaTecnica.removiveis` lista o que o cliente pode pedir "sem"; o item lançado leva `removidos`. Um removido não sai **nem dos fixos nem das opções do tamanho**, mas os adicionais saem normalmente. Os removidos não mudam o preço. O servidor (e o `registrarVenda`/`simularVenda`) recusa removido fora de `removiveis` com `Não dá para tirar esse ingrediente`. Itens, fichas e eventos antigos, sem esses campos, funcionam como antes.

- Ruling 1: a embalagem fica na opção do tamanho (com um tamanho só, vai no fim dos fixos) — cost: nenhum.
- Ruling 2: `FichaTecnica.fabrico` guarda o que a ficha sozinha não guarda (unidade, quantidade e embalagem de cada tamanho e as tarjas) e marca a ficha que veio do assistente; a baixa não lê esse campo — cost: um campo a mais na ficha.
- Ruling 3: os tamanhos crescem do menor para o maior (`Os tamanhos devem crescer do menor para o maior`) e os fixos são a receita escalada para o primeiro tamanho, então nenhuma opção tem quantidade negativa — cost: não dá para cadastrar um tamanho menor que o primeiro.
- Ruling 4: o bipe de um produto que só tem removíveis lança direto; os botões `Sem X` aparecem ao tocar o produto no Catálogo. Produto com tamanho abre a escolha no bipe, porque o tamanho é obrigatório — cost: no bipe não dá para tirar ingrediente.
- Ruling 5: a revisão da Task 3 (assistente) entrou na revisão final da etapa — cost: nenhum.
- Ruling 6: o atacado vale só para o primeiro tamanho: num produto com grupo `tamanho`, só as unidades do primeiro tamanho (ou sem escolha de tamanho) contam para a faixa e pegam o preço dela; os outros tamanhos pagam balcão + acréscimo e não contam. Produto sem tamanhos fica como antes — cost: 5 de 300 ml + 5 de 500 ml não alcançam uma faixa de 10.
- Ruling 7: `lerFichaFabricoNaHora` é estrita: só lê a ficha se montar de novo o que foi lido der os mesmos fixos, as mesmas opções de tamanho e o grupo de adicionais no formato dele. Uma ficha mexida fora do assistente cai no caminho da ficha antiga (receita de um tamanho, grupos em "Outras escolhas"); se ela já tem os grupos do assistente, o assistente avisa `Este produto foi alterado fora do assistente. Edite a ficha em Produtos.` e não grava — cost: depois de mexer na ficha pelo editor de produto, o assistente não abre mais essa ficha.
- Ruling: ao editar, renomear um tamanho ou um adicional mantém o id da opção (as comandas abertas continuam valendo); um tamanho novo com o nome de um id que ficou ganha ` (2)` — cost: o id deixa de bater com o nome.
- Ruling: o assistente só cuida do atacado quando o produto tem uma faixa só; com várias faixas (da tela Preço de atacado), elas ficam como estão e o assistente avisa — cost: nesse caso o atacado se muda só pela tela Preço de atacado.
- Ruling: o nome de tamanho deixado em branco grava o padrão (`500 ml`, `0,5 un`) e volta em branco ao editar — cost: quem digitar exatamente o padrão também vê o campo em branco.

Limites conhecidos:
- Tirar um tamanho ou um adicional (ou voltar para um tamanho só) apaga a opção; comanda aberta com ela fica como quando se apaga uma opção no editor de produto.
- O assistente edita um insumo por adicional; insumos a mais que a ficha já tinha ficam e aparecem só como aviso.
- Combo não aceita `removidos` nos componentes.
- Caixa antigo que não manda `nomesRemoviveis` faz o celular mostrar o id no botão `Sem`.
- Produto antigo cuja ficha só tem escolhas (sem fixos) ou sem preço não é publicado pelo assistente sem ajuste.
- O cartão `Assim o seu cliente vê` mostra o nome do primeiro tamanho; no print do 360giro aparece `Unidade`.
- Os nomes dos insumos (`Sem X`) são recarregados por tela (PDV, Fechamento, Comandas); só custo de IPC, sem efeito na venda.
- Item antigo de comanda cujo ingrediente deixou de ser removível mostra o id no celular.

## Combinar (meio a meio)

Desenho: `docs/specs/2026-12-02-combinar-design.md`. Prints: `docs/telas/combinar-vazio.jpg`, `combinar-lista.jpg`, `nova-combinacao-1.jpg` a `nova-combinacao-3.jpg`, `combinar-lancar.jpg`, `combinar-carrinho.jpg` e, lado a lado com o 360giro, `docs/telas/lado-combinar-vista.jpg` e `lado-nova-combinacao.jpg`.

Modelo:
- `FichaTecnica.combinacao?: { categorias; partes: 2 | 3 | 4; preco: 'mais_cara' | 'media'; utensilios; explicacao? }`. Na ficha da combinação, `fixos` = a embalagem e os utensílios (`utensilios` lista os insumoIds dos fixos que são utensílios, só para a tela separar), `grupos` = os opcionais; `precoCentavos` = 0 e `faixasPreco` = []. Fichas sem o campo funcionam como antes.
- `ItemLancado.sabores?: string[]`: `partes × quantidade` produtoIds, unidade a unidade. O `decidir` confere o tamanho da lista, sabor ativo e de categoria marcada, nenhum combo nem combinação, nenhum repetido na mesma unidade (`Escolha um sabor diferente para cada parte`).
- Receita do sabor (`receitaDoSabor`): os `fixos` dele, sem a embalagem do Fabrico na hora (com um tamanho só ela é o último fixo) e sem os grupos (tamanhos, adicionais, escolhas): o sabor entra no tamanho base.
- Baixa por unidade: os fixos da combinação (embalagem e utensílios), os opcionais escolhidos e a receita de cada sabor × 1/partes.
- Preço por unidade: "A parte mais cara" = o maior preço de balcão dos sabores; "A média das partes" = a média arredondada ao centavo (meio centavo para cima). Promoção e atacado dos sabores (e a promoção da combinação) não entram. O retrato guarda `precosBasePorUnidadeCentavos` (uma entrada por unidade, sem os opcionais), então editar um sabor depois não muda um item já lançado. Os opcionais somam uma vez por unidade.
- Texto da linha: `½ Batata + ½ Calabresa`; 3 partes `⅓`, 4 partes `¼` (no papel, `1/2`, `1/3`, `1/4`).
- Leve N: a combinação conta pelo próprio produto e pela categoria dela.

- Ruling P1: a combinação nunca mostra `R$ 0,00`; onde há preço de produto aparece `a partir de R$ X`, com os `partes` sabores mais baratos (`precoMinimoDaCombinacao`); sem sabores bastantes, não mostra preço — cost: nenhum.
- Ruling R2: `Simular venda` (`registrarVenda`/`simularVenda`) e `custoTeorico` não conhecem os sabores — cost: a tela de teste não simula uma combinação.
- Ruling R3: com quantidade maior que 1, as unidades repetem os mesmos sabores (o `*` do PDV também repete os da 1ª unidade) — cost: para sabores diferentes, lança de novo.
- Ruling R4: os opcionais se agrupam pelo nome da categoria (um grupo por categoria, mínimo 0, máximo = opções); ao editar, os ids dos grupos e das opções ficam (por nome, ou pela linha ao renomear). A `Uma linha de explicação` fica em `ficha.combinacao.explicacao` (o produto não tem campo de descrição) e aparece embaixo do nome ao lançar — cost: nenhum.
- Ruling R5: a revisão da Task 3 entrou na revisão final da etapa — cost: nenhum.
- Ruling R6: a combinação não entra num combo (`Combo não pode conter uma combinação`), não vai junto num Leve N e não ganha preço promocional (as telas não a oferecem; o main recusa) — cost: para promover, cadastre outra combinação.
- Ruling R7: a validação pede pelo menos `partes` sabores ativos somando as categorias marcadas (o desenho falava em "uma categoria com 2 ou mais") — cost: nenhum.
- Ruling R8: os textos de 3 e 4 partes (`Três terços`, `Quatro quartos`) seguem o molde do de 2; não estão na transcrição — cost: nenhum.
- Ruling R9: os utensílios nunca vêm preenchidos, porque o sabor não tem utensílios no modelo; o texto literal do print fica — cost: o texto promete algo que não acontece.

Limites conhecidos:
- Exportar CSV do Estoque mostra preço 0 para a combinação.
- "Dá para fazer N" e o custo da combinação contam só a embalagem e os opcionais.
- O que foi puxado de uma categoria fica na tela ao desmarcá-la.
- Uma linha puxada e tirada pode voltar ao marcar a categoria numa edição seguinte.
- Não há "Sem X" dentro da combinação.
- Celular antigo não lança combinação (o servidor recusa).

## Balança (vender por peso)

Desenho: `docs/specs/2026-12-02-balanca-design.md`. Prints: `docs/telas/balanca-aba.jpg`, `balanca-cadastrar.jpg`, `balanca-pdv-etiqueta.jpg`, `balanca-quanto-pesou.jpg` e, lado a lado com o 360giro, `docs/telas/lado-balanca-aba.jpg` e `lado-balanca-cadastrar.jpg`.

Modelo:
- Tabela `balancas` (SQLite v8, Supabase `0007_balancas.sql`), sincronizada como os fornecedores (a edição mais nova ganha): `id`, `lojaId`, `nome`, `marca`, `modelo`, `tipo: 'peso' | 'preco' | 'visor'`, `prefixo` (`'2'` = qualquer código começando com 2, ou `'20'` a `'29'`), `digitos: 4 | 5 | 6` do código do produto, `ativo`, `atualizadoEm`.
- Etiqueta EAN-13: `prefixo` + código do produto (`digitos`) + valor (os `12 − prefixo − digitos` que sobram) + verificador (módulo 10). No tipo `peso` o valor é em gramas; no `preco`, em centavos. Quando várias balanças batem, ganha o prefixo mais longo. `visor` e inativa nunca leem etiqueta.
- Produto por quilo: `FichaTecnica.porQuilo?: { codigoBalanca; balancaId | null }` (JSON na ficha, sem migração de produtos). `precoCentavos` é o preço do quilo; a ficha vale para 1 kg, com `fixos = [{ insumo em g, 1000 }]`. O `codigoBalanca` é único entre os por quilo ativos da loja.
- Item vendido: `ItemLancado.pesoGramas?` (inteiro > 0) e `valorEtiquetaCentavos?` (só da etiqueta de preço); o item por quilo tem sempre `quantidade` 1.
- Preço: preço do quilo × gramas ÷ 1000, meio centavo para cima (`precoPorPeso`); na etiqueta de preço vale o valor dela e o peso é derivado (`round(valor ÷ preço/kg × 1000)`, pelo menos 1 g). Fica no retrato em `precosBasePorUnidadeCentavos[0]`.
- Promoção: a vigente vale por kg; na etiqueta de preço não (manda a etiqueta).
- Baixa: a ficha × gramas ÷ 1000, cada componente arredondado ao grama inteiro; o insumo `g` sai exatamente o peso vendido.
- Peso digitado: `pesoDigitadoEmGramas` / `kgDigitadoParaGramas` (core). Sem vírgula, um único ponto é sempre a casa decimal (`1.500` kg = 1500 g); com vírgula vale o padrão brasileiro. Acima de 50 kg, "Quanto pesou?" e o `*` pedem `Confirmar N kg?`.
- Texto da linha: `0,679 kg × R$ 59,90/kg` no carrinho, na comanda, na cozinha, na conferência, no fechamento e na impressão.

- Ruling P1: o código da balança é conferido no main ao salvar (`exigirCodigoBalancaLivre`), só quando o código ou o ativo mudam, para um repetido vindo da nuvem não travar outras edições — cost: um repetido da nuvem fica até alguém editar.
- Ruling P2: antes de rodar a v8, fazer backup de `%APPDATA%\caixa\origem.db`; aplicar no Postgres as migrações 0004 a 0007 antes de sincronizar — cost: passo manual.
- Ruling R3: mensagens a mais, além de `Informe quanto pesou`: `Este produto não é vendido por peso`, `Etiqueta sem peso` / `Etiqueta sem preço` e `Nenhum produto da balança com o código N` — cost: nenhum.
- Ruling R4: produto por quilo não entra em combo, não é combo nem combinação e não vai junto num Leve N — cost: kit de carne fica para depois.
- Ruling R5: os acréscimos das opções não são multiplicados pelo peso (somam uma vez por item) — cost: opção "por kg" não existe.
- Ruling R6: `Já tenho aqui` só muda o texto; a entrada é sempre gravada com o custo. A Marca é texto livre e não é gravada; o Fornecedor aparece mas só é gravado quando vier o Financeiro/a compra — cost: a marca e o fornecedor digitados se perdem.
- Ruling R7: as revisões das Tasks 3 e 4 entraram na revisão final da etapa — cost: nenhum.
- Ruling R8: linhas por quilo nunca se juntam no carrinho (cada pesagem é uma linha); a linha de etiqueta de preço não muda o peso (`Item de etiqueta de preço não muda o peso`) — cost: nenhum.
- Ruling R9: no bipe, um produto cujo código é exatamente o texto ganha de qualquer etiqueta; códigos antigos começando com 2 seguem vendendo — cost: um produto com código igual a uma etiqueta esconde a etiqueta.
- Ruling R10: o `*` numa linha por quilo lança a nova pesagem e depois cancela a antiga (motivo `Peso mudou`; PIN do gerente se ela já saiu na cozinha) — cost: fica uma linha cancelada no histórico.
- Fora desta etapa: atacado e Leve N por peso, loja online, "Em unidades", "A compra" e a balança ligada na serial.

Limites conhecidos:
- Trocar códigos entre dois produtos pelo `Subir a tabela da balança` falha (salva um por um, e o código tem de ser único a cada gravação).
- `Aplicar` com o PIN do gerente pendente aceita um segundo toque.
- `Testar uma etiqueta` calcula o peso da etiqueta de preço pelo preço de balcão (como o servidor), sem a promoção.
- Cadastrar por peso grava o insumo antes do produto (tentar de novo reaproveita os ids); `Cancelar` depois de o produto ser recusado deixa um insumo `g` sem uso.
- `*` (Mudar o peso) lança o peso novo antes de cancelar o antigo: se o cancelamento falhar (PIN errado) e a janela for fechada, as duas linhas ficam no carrinho (as duas aparecem; basta cancelar a velha).

## Pedidos & Delivery

Desenho: `docs/specs/2026-12-03-pedidos-leitor-design.md`. Plano: `docs/plans/2026-12-03-pedidos-leitor.md`. Prints: `docs/telas/pedidos-lista.jpg`, `pedidos-colunas.jpg`, `pedidos-leitor-kanban.jpg`, `pedidos-leitor-celular.jpg` e, lado a lado com o 360giro, `docs/telas/lado-pedidos-lista.jpg`, `lado-pedidos-colunas.jpg`, `lado-pedidos-leitor-kanban.jpg` e `lado-pedidos-leitor-celular.jpg`.

Antes de rodar a v9: fazer backup de `%APPDATA%\caixa\origem.db`; aplicar no Postgres as migrações 0004 a 0008 antes de sincronizar.

Modelo:
- Pedido da cozinha = um lançamento (`itens_lancados`) com item da cozinha. O `decidir` grava no evento `numeroCozinha` (sequencial da loja) e `itensPedido` (os ids dos itens que foram para a cozinha, pela mesma conferência que dá o número). Os itens do pedido vêm só dessa lista: mudar as categorias da cozinha depois não muda pedidos antigos. Cancelado = todos os `itensPedido` cancelados.
- Status: eventos `pedido_status { loteId, status }`, status `novo | em_preparo | em_entrega | finalizado` (cancelado é derivado). Comando `mudar_status_pedido`, só do caixa (`Só o caixa pode fazer isso`), idempotente pelo `comandoId`.
- Tipos: `mesa` (comanda com mesa), `balcao` e `comanda` (o resto). Rótulos `Mesa 4`, `C: 24 Walter`, `Cartão 12`, `Balcão`.
- Caminho por tipo (Configurar): `FluxoPedidos` com `preparo` e `entrega` por tipo; padrão mesa e comanda com os dois, balcão sem entrega. `config_loja.fluxo_pedidos` (SQLite v9, Supabase `0008_fluxo_pedidos.sql`; nulo = padrão). Salvar pede o gerente.
- Quadro: abertos lançados nas últimas 24 h, e finalizados e cancelados de hoje (meia-noite em America/Sao_Paulo, calculada no main). Lista (6 abas) e Colunas (arrastar muda o status, pode voltar; clique no cartão abre o detalhe com Avançar e Mover para). Ao vivo a cada 3 s.
- Papel da cozinha: `Pedido N` e o CODE128 com o número em 6 dígitos ou mais (`000123`), só dígitos.

Leitor Kanban (leitor USB/Bluetooth em modo teclado), ativado por computador (guardado no aparelho):
- Escuta na casca inteira. Leitura = pelo menos 4 dígitos com menos de 50 ms entre as teclas (medido em `e.timeStamp`) e Enter, fora de campos de texto. O Enter da leitura não aperta o botão com foco; o Enter extra de leitores CR+LF (até 150 ms depois, sem dígitos) é engolido.
- Qualquer ação manual pausa (tecla lenta, letra, digitar num campo, clique fora da faixa verde); a pausa por tecla lenta vem na tecla seguinte. Com uma janela modal aberta a escuta não faz nada. A faixa verde diz `Leitor ativo` / `Leitor pausado — clique para reativar`.
- Cada leitura avança para o próximo status do caminho e mostra `Pedido 123 → Em preparo` ou o erro.

Leitor no celular (segurança):
- QR com `https://<ip da rede>:<porta do garçom + 1>/leitor#t=<token>`. Token aleatório de 32 bytes (base64url); o caixa guarda só o sha256 no userData (`leitor-celular.json`) e compara com `timingSafeEqual`. O token vai no fragmento (não aparece em linha de log) e a página o manda em `Authorization: Bearer`. Gerar um QR novo troca o hash: os celulares antigos recebem 401 (`QR code inválido — leia de novo no caixa`).
- Servidor HTTPS próprio (a câmera exige HTTPS), certificado autoassinado gerado pelo caixa (pacote `selfsigned`) e guardado no userData; gerado de novo quando o IP da rede não está no certificado. Serve só a página, o JS, o CSS e `POST /api/leitor/avancar`, com CSP só `'self'`. Porta ocupada não derruba o caixa (a aba diz `Não foi possível abrir o leitor no celular (porta N ocupada)`); sem rede a aba diz `Sem rede: conecte o caixa ao Wi-Fi para usar o leitor no celular`.
- `POST /api/leitor/avancar`: no máximo 10 por segundo por IP (antes do token), corpo `{ codigo: 1–15 dígitos, comandoId }` (o caixa põe o prefixo `leitor:` no id). Avança em nome do operador logado no caixa, origem `caixa`; sem operador, `Abra o caixa com um operador para usar o leitor`.
- Página: câmera traseira com `BarcodeDetector` (CODE128), o mesmo código ignorado por 3 s; sem `BarcodeDetector` (iPhone), campo do número e `Avançar`.

- Ruling P1: a mudança de status passa por um comando do caixa (`executarComando`, idempotente pelo `comandoId`), o mesmo caminho para garçom e celular — cost: nenhum.
- Ruling P2: o certificado HTTPS é gerado com um pacote pequeno e muito usado (`selfsigned` 5.5.0), pois o Node não gera X.509 — cost: uma dependência nova.
- Ruling R3: pedidos abertos com mais de 24 h saem do quadro — cost: um pedido esquecido de ontem só aparece no histórico.
- Ruling R4: `pedido_status` aceita `novo` (arrastar de volta) — cost: nenhum.
- Ruling R5: status fora do caminho do tipo é recusado no banco (`Este pedido não passa por X`) — cost: nenhum.
- Ruling R6: o leitor Kanban escuta na casca inteira; leitura = 4 ou mais dígitos com menos de 50 ms entre eles + Enter, fora de campos — cost: alguém digitando muito rápido fora de um campo poderia disparar.
- Ruling R7: o leitor Kanban não roda dentro do PDV em tela cheia (o PDV manda as teclas soltas para a busca) — cost: o terminal da cozinha não pode ficar na tela do PDV.
- Ruling R8: leitor no celular = HTTPS autoassinado em porta própria, token de 32 bytes com hash no fragmento do QR, operador logado no caixa — cost: aviso do navegador uma vez no celular.
- Ruling R9: a revisão da Task 4 entrou na revisão final, com checklist de segurança — cost: os achados vieram uma rodada depois.
- Ruling F3: o mesmo pedido lido de novo em até 3 s por qualquer leitor (Kanban ou celular, de qualquer aparelho) é ignorado com `Pedido N já foi lido agora`; o clique no quadro não passa por essa trava — cost: um pedido que precisa andar dois status pelo leitor espera 3 s.

Aceito como está (sem código):
- Gerar um QR novo pede só um operador, não o gerente.
- Depois de reabrir o caixa, o QR em uso não pode ser mostrado de novo (só o hash ficou): a aba mostra `Selecione para recarregar o QR code`, e ligar mais um celular então exige um QR novo.
- O modo 0600 dos arquivos do leitor não tem efeito no Windows.
- Um pedido com mais de 24 h cancelado hoje não aparece em Cancelados.
- Teste num celular de verdade (câmera, aviso do certificado) ainda pendente.

# Financeiro (03/12/2026)

Desenho: `docs/specs/2026-12-03-financeiro-design.md`. Plano: `docs/plans/2026-12-03-financeiro.md`. Prints: `docs/telas/financeiro-lancamentos.jpg`, `financeiro-a-receber.jpg`, `financeiro-a-pagar.jpg`, `financeiro-lancar.jpg`, `financeiro-por-foto.jpg`, `financeiro-confira-a-pagar.jpg`, `financeiro-confira-a-receber.jpg` e, lado a lado com o 360giro, `docs/telas/lado-financeiro.jpg`, `lado-financeiro-lancar.jpg`, `lado-financeiro-por-foto.jpg`, `lado-financeiro-confira-a-pagar.jpg` e `lado-financeiro-confira-a-receber.jpg`.

Sem migração: tudo são eventos novos na tabela de eventos que já existe (e sincronizam como os outros, com `comandaId`/`sessaoId` nulos). DRE e Fluxo de caixa ficam para Relatórios. Ler a conta por foto ou PDF (IA) aparece como "em construção".

Modelo (eventos):
- `financeiro_lancado { lancamentoId, natureza: 'a_receber' | 'a_pagar' | 'pago', itens, clienteId, fornecedorId, fornecedorNome, emitidoEm, parcelas, forma, pagoEm, observacao, comprovante, totalCentavos }`. O tipo do lançamento se chama `natureza`, porque `tipo` já é o do evento. O Pago não tem parcelas; o A receber não tem forma.
- `financeiro_quitado { quitacaoId, lancamentoId, parcela, valorCentavos, forma, em }`: receber (A receber) ou pagar (A pagar e recorrente), no todo ou em parte.
- `financeiro_quitacao_estornada { quitacaoId, motivo, gerenteId }` e `financeiro_estornado { lancamentoId, motivo, gerenteId }`. O estorno do lançamento é recusado enquanto houver quitação valendo (`Estorne os recebimentos antes.` / `Estorne os pagamentos antes.`).
- `financeiro_recorrente_criado { recorrenteId, descricao, categoria, valorCentavos, dia, fornecedor…, forma, desde: AAAA-MM }` e `financeiro_recorrente_encerrado { recorrenteId, em }`.
  - Cada mês gera uma ocorrência com o id `recorrente:<id>:<AAAA-MM>`. Ela é paga pelo `quitarFinanceiro` com esse id e a parcela 1.
  - O dia que passa do fim do mês cai no último dia.
  - Encerrado, o mês de `em` ainda tem a ocorrência; os seguintes não.
  - Só dá para pagar até o mês atual.
- Todo comando passa pelo caixa com autor e idempotência em `comandos_executados`, como em compras. As chaves são `financeiro:<id>`, `financeiro-lote:<id>`, `financeiro-quitacao:<id>` e `recorrente:<id>`.

Cards do período (Lançamentos e Pagos usam o mesmo período, `[de, ate)`, calculado no main em America/Sao_Paulo):
- **Entradas:**
  - pagamentos do caixa que não são fiado, sem os estornados (o estorno tira a qualquer tempo);
  - fiado recebido;
  - quitações de A receber.
- **Saídas:**
  - `conta_paga` de fornecedores (inclusive a compra à vista);
  - Pagos do Financeiro;
  - quitações de A pagar e de recorrente.
- Sangria e suprimento nunca contam, nem os que o Financeiro e as compras geram.
- **Custo (CMV):** o que saiu como `venda` no período × o custo médio atual, por `custosBaseDaLoja` (o mesmo de Métricas; garrafa por ml). Devolução e cancelamento se anulam, e o `teste:` do Simular venda fica de fora.
- **Lucro recebido:** a parte de venda das entradas menos o CMV. Caixa e fiado entram inteiros; a quitação de A receber entra na proporção dos itens de categoria "Vendas".
- Fatos com só a data (pago em, recebido em) ficam no instante do registro se forem do mesmo dia da loja; se não, às 03:00Z daquele dia.

Lançar:
- **A pagar e Pago:** um lançamento por categoria numa chamada (`<id>` se só uma; `<id>:1`, `<id>:2`… se várias).
  - Cada um leva as mesmas datas de parcela, com o valor na proporção do seu total, arredondado para baixo e a sobra na última.
  - Uma parcela que daria R$ 0,00 sai, e as outras são renumeradas.
  - O A receber não se divide.
- **Parcelas:** A pagar a cada 30 dias; A receber mensal, no mesmo dia (o que passa do mês cai no último dia). Datas e valores são editáveis, e a soma tem de bater com o total.
- **Itens:** cada um precisa de valor maior que zero (`Informe o valor de cada item`), para nada sumir calado do total.
- **Fornecedor digitado:** se o nome for igual a um cadastrado ativo (sem diferença de maiúsculas e espaços), liga ao cadastro, na tela e no banco (`resolverFornecedor`). Outro nome vai só como texto.
- **A receber com produto:** baixa o estoque como venda (a ficha × a quantidade, como o caixa), com movimentos `venda` na referência `financeiro:<id>` e o preço do balcão.
  - O estorno devolve com movimentos opostos (`estorno-financeiro:<id>`).
  - Combo, combinação, por quilo e produto com escolha obrigatória são recusados com `Este produto não pode ser lançado aqui` (`produtoLancaNoFinanceiro`, o mesmo teste na tela e no banco).
  - "Valor avulso" não mexe no estoque.
  - Os avisos de estoque do A receber não aparecem na tela, como no PDV.
- **Cliente:** um A receber com cliente soma no "devendo" dele (Clientes e o selo do menu) e aparece no perfil, no cartão "A receber (Financeiro)", separado do fiado.
  - O Receber e o WhatsApp do perfil são só do fiado.
  - Com o fiado zerado, o cartão Fiado fica `Em dia`, mesmo com A receber aberto.
  - Arquivar ou anonimizar é recusado enquanto o cliente deve no Financeiro.
  - Sem cliente, o lançamento fica em Outros a receber.
- **Comprovante do A receber:** sai pela fila do papel do caixa (`comprovante_a_receber`), com os itens, o bloco "A prazo" e a assinatura na 1ª via; em 2 vias, "1ª via — loja" e "2ª via — cliente".
  - As duas chaves ficam lembradas no aparelho.
  - Dá para tirar de novo pelo botão `Comprovante` na aba A receber (2 vias).
  - Se a impressão falhar, o lançamento não se desfaz, e o recado com o erro fica até ser fechado.
- **Dinheiro do caixa:** pagar (Pago, A pagar, recorrente) com dinheiro do caixa vira sangria; receber A receber vira suprimento; os estornos desfazem. Precisa do caixa aberto.
  - No Pago, só aparece com Pago em = hoje, e o main recusa outra data (`Dinheiro do caixa só para pagamento de hoje.`).
- **Datas:** Pago em não pode passar de hoje (`A data do pagamento não pode ser depois de hoje.`). Receber ou pagar uma parcela também não (`A data não pode ser depois de hoje.`): o campo tem `max` e o main recusa. "Hoje" é o dia de São Paulo no relógio do main.
- **Permissões:** lançar, quitar e ver exigem operador. Estornar e encerrar recorrente exigem o PIN de um gerente.

- Ruling P1: os comandos financeiros passam pelo caixa (funções do banco com autor e idempotência em `comandos_executados`), como compras — cost: nenhum.
- Ruling P2: o CMV usa o mesmo custo médio de Métricas (`custosBaseDaLoja`, compartilhado) — cost: nenhum.
- Ruling R3: o A receber recusa combo, combinação, por quilo e escolha obrigatória — cost: esses só se vendem pelo caixa.
- Ruling R4: o estorno tira o lançamento do período original; o CMV volta na hora do cancelamento — cost: o lucro de um período fechado pode mudar depois.
- Ruling R5: o período é calculado no main (America/Sao_Paulo); a tela manda só a chave — cost: nenhum.
- Ruling R6: "Dinheiro do caixa" só no Pago e com o caixa aberto; parcelas do A pagar a cada 30 dias, editáveis — cost: nenhum.
- Ruling R7: a revisão da Task 3 entrou na revisão final — cost: os achados vieram uma rodada depois.
- Ruling R8: a falha da impressão nunca desfaz o lançamento do A receber — cost: nenhum.
- Ruling R9: a revisão da Task 4 entrou na revisão final — cost: os achados vieram uma rodada depois.
- Ruling F2: receber ou pagar uma parcela só até hoje (tela e main) — cost: um recebimento de amanhã só se lança amanhã.
- Ruling F3: "Dinheiro do caixa" no Pago só com Pago em = hoje (tela e main) — cost: um pagamento esquecido de ontem com dinheiro da gaveta vira sangria hoje, lançado como de hoje.

Aceito como está (sem código):
- Os avisos de estoque do A receber com produto não aparecem.
- A receber parcela mês a mês; A pagar a cada 30 dias.
- "Itens" no TOTAL do A receber conta linhas, não unidades.
- Recorrente encerrado ainda tem a ocorrência do mês do encerramento.
- Sem verificação visual no Electron rodando, além dos prints acima.

## Relatórios

Treze abas (Vendas detalhadas, Vendas por produto, Por forma de pagamento, Fluxo de caixa, Operador de caixa, Mesas, Central de custos, Descontos, Taxas, Estoque parado, Ajustes de estoque, Consumo interno e DRE), todas sobre o mesmo período. Tudo só lê os eventos e os movimentos já gravados; a única coisa que se grava é a taxa da maquininha.

- **O que é uma venda:** uma comanda fechada com itens. Entra no período em que fechou (o último fechamento, se foi reaberta).
  - O vendido é o total menos o consumo interno (casa e equipe); o bruto é antes dos descontos.
  - Comanda paga toda como consumo interno não é venda: aparece só em Consumo interno.
  - O fiado de cliente é venda (fica na forma Fiado); o recebimento do fiado depois não é venda e não entra nas vendas, nas formas nem nas taxas.
  - Os cards do topo são sempre do período inteiro; o filtro PORTA e a busca mexem só na tabela e no total dela.
- **Nº da venda:** o número sequencial da venda na história da loja (a 1ª venda é a 1), calculado no banco, para não mudar quando o período muda.
  - Conta comandas fechadas, inclusive as de consumo total; se uma comanda é reaberta e fecha de novo, ela vai para o fim e os números entre uma e outra deslocam 1.
  - Pode haver buracos na numeração. Não é o mesmo número do 360giro.
- **Período:** Hoje, Ontem, Últimos 7/14/30 dias, Este mês, Mês passado, Máximo e Personalizado (fim inclusivo; datas na ordem trocada são invertidas).
  - Os dias são os da loja (America/Sao_Paulo) e são resolvidos no main; a tela manda só a chave.
  - O período fica guardado enquanto a tela está aberta; a abertura padrão é Este mês.
- **Porta / Loja online:** Balcão soma todas as vendas (mesa, comanda e balcão); Loja online fica em R$ 0,00 e 0 pedidos até a Minha loja existir.
- **Tempos, pico e ritmo (Mesas › Salão):**
  - Cozinha = do lançamento até o pronto; Balcão = do pronto até o finalizado; Mesa = da abertura até o fechamento. São médias em minutos inteiros (os segundos se perdem). Sem `em_preparo`, o primeiro `em_entrega` ou `finalizado` vale como pronto.
  - MESAS = mesas diferentes; CLIENTES = comandas de mesa; GIRO = comandas ÷ mesas, com uma casa decimal.
  - O pico é a hora cheia em que mais comandas de mesa foram abertas (empate: a mais cedo) e só aparece com pelo menos 20 comandas de mesa no período; antes disso diz que ainda não dá para ver o horário.
  - Prato esperando = mais de 10 minutos estrito entre pronto e finalizado. Cancelado depois de pronto mostra o motivo, o gerente e o preço de tabela do item.
  - Ritmo da mesa = tempo médio entre um lançamento e o seguinte da mesma comanda.
  - Cozinha, Balcão, Prato esperando e Cancelado depois de pronto olham todas as comandas fechadas com lote; Movimento, Pico, Mesa e Ritmo olham só as de mesa.
- **Garçons:** uma linha por pessoa, de quem lançou mais para quem lançou menos.
  - Itens lançados = unidades vendidas (não canceladas) ao preço antes do desconto, inclusive a parte paga como consumo interno; o combo conta 1.
  - Pedidos levados = lotes em que a pessoa marcou `em_entrega` ou `finalizado`; cada lote conta 1 por pessoa.
  - Comandas fechadas e valor fechado = as vendas que ela fechou.
- **Central de custos:** as saídas do período por categoria, com a % de cada uma e a lista dos lançamentos ao clicar.
  - Usa as mesmas regras do Financeiro; só as compras pagas a fornecedor aparecem como "Mercadoria (compras)". Um Pago no Financeiro com categoria "Mercadoria" continua como "Mercadoria".
- **DRE:** Receita bruta − Descontos = Receita líquida − CMV = Lucro bruto − Taxas − Consumo interno (a custo) − Despesas = Resultado.
  - O CMV é o custo do que foi vendido no período: o custo casado das vendas (a baixa de cada item vendido × o custo médio, o mesmo do Vendas por produto), então o Lucro bruto é a margem do Vendas por produto. A baixa de uma comanda ainda aberta não entra.
  - As compras entram só pelo CMV; por isso as compras de fornecedor e a categoria "Mercadoria" ficam fora das despesas.
  - O consumo interno (casa e equipe) do período entra a custo, numa linha logo depois das taxas, e sai do Resultado.
  - O DRE não bate com o "Lucro recebido" do Financeiro: lá o CMV é por data do movimento de estoque, sobre o que foi recebido.
  - O CMV usa o custo médio de hoje, então o lucro de um período antigo pode mudar com uma compra nova.
- **Taxas da maquininha:** o débito, o crédito e o Pix têm uma taxa em % cada.
  - Salvar grava o evento `taxas_maquininha_definidas` (com um `definicaoId` para não duplicar) e exige o PIN de um gerente; vale de hoje em diante e as anteriores ficam no histórico.
  - A taxa do período é uma estimativa: cada pagamento não estornado × a taxa que valia no dia dele, arredondada ao centavo por pagamento. Não é o que a operadora de fato cobrou.
  - Campo vazio salva 0%. A taxa só entra por pagamento das vendas do período, sem o recebimento de fiado.
- **Estoque parado:** só insumos com saldo e sem saída por venda no período escolhido; o dono precisa escolher "Últimos 30 dias" se quer 30 dias (o período é o compartilhado).
  - O valor é o saldo de hoje × o custo médio, não o saldo do fim do período. Produto não entra, porque ele baixa insumos.
- **Ajustes de estoque:** perdas (com o motivo), ajustes de contagem e abertura de garrafa, em ordem cronológica.
  - "Quem fez" mostra o aparelho, porque o movimento de estoque não guarda a pessoa.
- **Consumo interno:** Casa (precisa de gerente) e Equipe, ao preço e ao custo.
  - Em Equipe, "quem liberou" é quem registrou o pagamento (a equipe não tem gerente).
- **Descontos:** só das vendas do período (comanda paga toda como consumo interno não é venda e fica fora); a % é sobre o vendido (depois dos descontos); o desconto removido não conta. A tela mostra o valor cheio do desconto, mesmo quando parte da venda foi consumo interno.
- **Operador de caixa:** uma linha por abertura de caixa; o total é o Vendido e a diferença total vai nos cards (contado − esperado; negativo é falta). Com o caixa aberto, Fechou, Contado e Diferença mostram "aberto". A coluna Fiado inclui o consumo da casa e da equipe (o subtítulo avisa). O Fluxo de caixa mostra só os dias com movimento e o Previsto (A receber e A pagar do período).
- **Exportar:** CSV e PDF saem do que está na tela (cards e a tabela visível, já formatados), com o período por extenso.
  - Mesas diz a vista (Salão ou Garçons) no nome do arquivo; o PDF do Fluxo leva o Previsto numa 2ª tabela.
  - No CSV, o texto que começa com = + - @, tab ou CR ganha um apóstrofo na frente (a planilha não lê como fórmula); valores e números não mudam.
- Ruling: o Vendido tira o consumo de casa e de equipe (spec), então Métricas e Relatórios podem mostrar números diferentes para consumo de equipe — custo: duas telas, dois números.
- Ruling: comanda de R$ 50 com desconto de R$ 5 fecha em R$ 45; o bruto é R$ 50 — custo: nenhum.
- Ruling: a venda com consumo interno parcial reparte bruto e desconto pela proporção, então pode errar 1 centavo — custo: nenhum que se veja.

Limites conhecidos (aceitos, sem código):
- Cancelado depois de pronto e prato esperando só enxergam comandas fechadas; comanda aberta ou cancelada inteira não entra.
- O valor de um item cancelado é o de tabela (sem atacado nem Leve N).
- O estoque parado e a numeração percorrem todo o histórico a cada pedido; está bem para o tamanho de hoje.
- O pagamento de uma venda feito em outra data cai no período do fechamento, não no do pagamento.
- O erro do PDF não tem teste; o PDF usa cores fixas e a tela de detalhe usa o estilo de Clientes.
- Os prints não mostram o Electron rodando: a conferência visual foi só na prévia do navegador.

## Minha loja

Desenho: `docs/specs/2026-12-09-minha-loja-design.md`. Plano: `docs/plans/2026-12-09-minha-loja.md`. Prints: `docs/telas/minha-loja-*.png` e `docs/telas/lado-minha-loja-*.jpg`.

Quatro abas (Balcão, Loja online, Categorias e Galeria de imagens) e um app novo para o celular do cliente, `apps/cardapio`, servido pelo servidor da loja em `/cardapio/`. Nada vai para a internet nesta etapa: a Loja online fica pronta na tela, mas só liga quando o Origem estiver na internet. Sem migração: o SQLite continua na v9.

Modelo:
- **QR do balcão:** o cliente abre `http://<ip>:<porta>/cardapio/`, pede e informa o nome (obrigatório) e o celular (opcional). Abre uma comanda `balcao` com o nome e `qr: 'balcao'`; aparece em Pedidos & Delivery como `Balcão · <nome>` com a etiqueta `QR`. É paga no caixa, na retirada, pelo PDV como qualquer comanda. Sem pagamento no celular.
- **QR da mesa:** cada mesa tem o próprio QR (`?m=<token>`). O pedido cai na comanda aberta da mesa (a aberta primeiro, se houver mais de uma) ou abre uma com `qr: 'mesa'`; vai para a cozinha como os outros. O caixa e o garçom recebem o aviso "Pedido do QR na Mesa N" pelo WebSocket (`pedido_qr`); o caixa mostra como toast e o garçom na barra do topo.
- **Origem `cliente`:** o autor é a pessoa fixa "Cliente (QR)" (id `cliente-qr`), que existe só no código: nunca é gravada em pessoas, não aparece em Equipe e é recusada no login. O `aparelho` é `cardapio:<ip>`. Só pode `abrir` (balcão com nome, ou mesa) e `lancar`; o resto recusa com `Só o caixa pode fazer isso`. Os Relatórios mostram "Cliente (QR)" em Mesas › Garçons e no detalhe da venda; o detalhe da comanda mostra o celular quando houver.
- **Status no celular:** vem do `mudar_status_pedido` de sempre (quadro de Pedidos e leitores): `Recebido` = novo, `Em preparo`, `Pronto: retire no balcão`, e `Retirado` = comanda fechada. O celular consulta a cada 5 s.
- **Segurança (o cliente do Wi-Fi é anônimo):** só `GET /api/cliente/cardapio`, `POST /api/cliente/pedido` e `GET /api/cliente/pedido/:id`; nunca usam a sessão nem as rotas da equipe, e as respostas não trazem custos, estoques em número, pessoas nem outras comandas. O token da mesa tem 16 bytes aleatórios (base64url), é comparado com `timingSafeEqual` e `Trocar os QRs` (gerente) invalida os impressos. O preço é sempre recalculado no caixa; o preço que o celular viu só serve para recusar se subiu. Caixa fechado recusa balcão e mesa. Há um interruptor por tipo para aceitar pedidos. CSP só `'self'`.
- **Limites:** 5 pedidos e 60 consultas por minuto por IP, 120 pedidos por minuto no total; até 30 unidades e 40 linhas por pedido; corpo até 32 KB; textos aparados e limitados (observação até 140 letras, nome de 1 a 40).
- **Onde guarda:** tudo em eventos que sincronizam, valendo o último: `minha_loja_configurada`, `tokens_mesas_definidos`, `cardapio_visibilidade`, `categorias_organizadas` e `foto_produto_trocada`. As fotos são arquivos em `userData/fotos/<produtoId>.jpg` (reduzidas a 800 px no lado maior, JPG) e não sincronizam nesta etapa. Pedem gerente: o Wi-Fi, o horário, os dois interruptores de aceitar pedidos (balcão e mesas), `Trocar os QRs`, a `Taxa e área de entrega` e apagar categoria; os outros campos (inclusive `Mostrar esgotados`), operador.
- **Recomendação: fixar o IP do caixa no roteador** (reserva de DHCP). Se o IP mudar, os QRs impressos param de abrir; a aba Balcão guarda o último endereço impresso e avisa "O endereço do caixa mudou. Imprima o cartaz e os QRs das mesas de novo.", mas só o IP fixo evita reimprimir.

Decisões de quem construiu (a ordem é a do registro da construção):
- Ruling PF1: o cardápio do cliente leva só os campos que a sequência de escolhas precisa (escolhas da ficha, combo, sabores), sem custo, saldo nem custo de insumo — cost: se faltar um campo, é preciso um adaptador.
- Ruling PF2: construído com implementadores no sonnet e a revisão final no opus — cost: nenhum no produto.
- Ruling T1a: um item aparece esgotado quando o combo não monta a quantidade, ou quando a baixa deixaria negativo um insumo que já tem movimento de estoque (ou a garrafa sem estoque); insumo nunca lançado nunca esgota — cost: um item com estoque real zero, mas sem nenhuma entrada lançada, aparece disponível.
- Ruling T1b: cada item do pedido pode levar o preço que o cliente viu, para a mensagem "O preço de X mudou" citar o item certo — cost: nenhum.
- Ruling T1c: os itens do pedido do cliente carregam os mesmos campos de escolha do lançamento (combo e sabores), porque o desenho manda os combos poderem ser pedidos — cost: nenhum.
- Ruling T1d: o preço visto é o unitário antes da quantidade (promoção e adicionais), e o pedido só é recusado se o preço recalculado de algum item passar do visto ou se o total recalculado passar do total visto (preço mais baixo é aceito, nos dois) — cost: nenhum, porque Leve N e atacado só baixam o valor e o cliente nunca paga mais do que viu.
- Ruling T1e: os limites do pedido também valem no banco, além do servidor — cost: nenhum.
- Ruling T2a: o horário do balcão é conferido dentro de `receberPedidoCliente` (só no balcão); o interruptor de aceitar pedidos fica no servidor — cost: nenhum.
- Ruling T2b: a parte fixa de um combo entra sempre, mesmo escondida, mas não pode ser escolhida; as opções (escolhas do combo e sabores) tiram inativos e escondidos, e o esgotado sai ou fica marcado conforme "Mostrar esgotados"; o pedido valida o que foi escolhido — cost: se o dono esconde um sabor que é parte fixa de um combo, ele continua entrando nesse combo.
- Ruling T2c: `Trocar os QRs` troca o token de todas as mesas, inclusive as inativas — cost: nenhum, só tokens a mais.
- Ruling T4a: a escolha de itens do garçom ganhou a propriedade `permitirTrocar`, e o Logo e o gerador de id passam para `@origem/ui`, em vez de esconder o botão com CSS e copiar código — cost: o garçom e o cardápio dependem de um componente compartilhado.
- Ruling T7a: o main põe User-Agent e Referer nos pedidos aos mapas do OpenStreetMap (webRequest) e o `connect-src` não usado sai — cost: o mapa depende da regra de uso do OSM e de internet.
- Ruling T7b: "Agrupar unidade e pacote" começa desligado e agrupa só produtos vizinhos na lista — cost: dois pacotes do mesmo produto separados por outro item não se agrupam.

- Ruling F1 (revisão final): ao receber um 422 do pedido, o celular busca o cardápio de novo, refaz o preço de cada linha da sacola, tira a linha cujo produto saiu ou esgotou e mostra a mensagem do servidor mais `Sacola atualizada: confira e envie de novo`, mantendo o resto da sacola; no banco, o item só é recusado se o preço subiu (preço mais baixo é aceito, como no total) — cost: uma busca a mais do cardápio a cada recusa, e a sacola pode mudar de valor sozinha (o cliente vê o total novo antes de reenviar).
- Ruling F2 (revisão final): o card `PEDIDOS NAS MESAS` conta por lote do QR: cada lançamento de `cliente-qr` numa comanda de mesa vendida no período, não importa quem abriu a comanda, valorizado pelas linhas finais desse lote, antes de qualquer desconto da conta — cost: o valor do card é o preço cheio dos itens do lote, então não bate com o que a mesa pagou quando houve desconto na conta; lote todo cancelado não conta.
- Ruling F3 (revisão final): o balcão tem o próprio `Mostrar esgotados` (`balcao.mostrarEsgotados`, padrão ligado, no bloco Catálogo do balcão, operador), e é ele que manda no cardápio do celular (balcão e mesas); o da loja online (`online.mostrarEsgotados`) fica só para a loja online — cost: dois interruptores com o mesmo nome em abas diferentes.

Aceito como está:
- Dois produtos que dividem o mesmo insumo podem vender mais do que o estoque, porque a conferência de esgotado olha cada produto sozinho.
- O agrupamento de unidade e pacote só junta vizinhos.
- Um só campo, `enderecoImpresso`, vale para o cartaz e para as folhas das mesas: imprimir um deles marca o endereço como atualizado para os dois.
- `loja.nome` é a constante "Origem" (título, logo e cartaz), sem campo para trocar.
- O evento `minha_loja_configurada` é gravado a cada impressão, mesmo quando o endereço não mudou.
- Se `relatorioPeriodo` falhar, o Desempenho do balcão engole o erro (o card fica sem números).
- A consulta de status do celular (a cada 5 s) varre o histórico de lançamentos da loja; o custo cresce com os meses de história.
- `validarParcial` deixa passar chaves desconhecidas para o evento permanente (só a equipe chega lá).
- A comparação de datas ISO no desempenho erra por alguns milissegundos na borda do período.
- `servirCardapio` repete o código de arquivos estáticos de `servirArquivo`.
- O acompanhamento no celular mostra "Recebido" até a primeira resposta e, com 404, continua consultando por até 12 h.
- Nomes de balcão repetidos: a comanda recebe o número, mas o rótulo em Pedidos, `Balcão · nome`, não mostra número; quem distingue é o número da cozinha.

Conferências manuais que faltam (nenhuma roda em teste automático):
- O PDF e o PNG do cartaz e das mesas, de verdade, no Electron.
- O envio de foto de verdade (a redução no canvas) no Electron.
- Os mapas do OpenStreetMap no app empacotado (os cabeçalhos do pedido de mapa).
- Um teste num celular de verdade, no Wi-Fi da loja: abrir o QR, pedir no balcão e na mesa e ver o aviso no caixa e no garçom.

## Temas

Desenho: `docs/specs/2026-12-10-temas-design.md`. Plano: `docs/plans/2026-12-10-temas.md`.

O dono pediu os Temas em 29/11 e escolheu fazer em 10/12, depois da Minha loja. A aba Temas fica em Administração, igual ao print do 360giro (Claro, Escuro e Sistema, Logos, Login), mais um bloco novo de Paletas. O tema vale no caixa, no garçom, no painel e no cardápio do celular. Sem migração: o SQLite continua na v9; tudo fica em eventos e em arquivos na pasta `marca/`.

Escolhas do dono:
- **"360giro + paletas":** a aba igual ao print, com um bloco novo de Paletas (as prontas e o Personalizar).
- **Paletas prontas:** a **Origem** (a de hoje, que continua sendo o padrão) e a **Bandana Azul**, no clima da bandana azul que ele mandou de referência. O nome é só "Bandana Azul": nenhum nome, foto ou logotipo de artista.
- **Garçom: "Passar para a paleta":** o `estilo.css` do garçom, que era branco e verde fixos, passa a usar as variáveis do tema, com claro, escuro e sol/lua no topo. Por padrão fica com a Origem, então a cara do garçom muda já nesta etapa. Os textos e o lugar de cada coisa não mudam.

Como funciona:
- **Servidor:** `GET /api/tema` é público (como `/cardapio/`) e devolve o modo, as variáveis calculadas do claro e do escuro, os endereços dos logos, o tamanho do logo no menu e o Login. Os logos ficam em `/tema/logo-claro` e `/tema/logo-escuro` (sem extensão; o tipo vem no cabeçalho), com `?v=` e o id do logo. Nunca leva PIN nem dado da loja.
- **Caixa:** o sol/lua do topo vale só naquele aparelho, por cima do modo da loja. O caixa abre no escuro quando a loja não salvou tema. Usa o mesmo hook `useTemaDaLoja` dos outros apps (chave `origem.caixa.tema`, padrão escuro; a escolha antiga `light`/`dark` passa para o formato novo). Lê o tema ao abrir mesmo sem operador (a tela do PIN já sai com as cores e a mensagem) e de novo quando o operador entra ou troca. A prévia das cores também não pede operador; enviar logo pede (grava arquivo e diz quem fez), e sem operador o erro aparece no bloco, com o botão para entrar com o PIN ali mesmo.
- **Garçom:** aplica o tema ao abrir e de novo quando chega o aviso `tema` pelo WebSocket (só para aparelho já com sessão). Sol/lua no topo e na tela do PIN; chave local `origem.garcom.tema`, padrão `sistema`. Se o caixa não responde, fica o `estilo.css`, sem erro na tela.
- **Painel:** aplica ao abrir e de novo quando a janela volta a ter foco (não tem WebSocket). Chave `origem.painel.tema`, padrão `sistema`. A escolha antiga (`dark`/`light`) é lida e passada para o formato novo.
- **Cardápio:** aplica ao abrir, sem sol/lua. Usa o modo salvo da loja; `sistema` ou sem modo seguem o celular, como hoje.
- **Modo `sistema`:** no garçom, no painel e no cardápio (e no caixa, se a loja salvar `sistema`), sem sol/lua local, o app acompanha o aparelho trocando de claro para escuro no meio do uso.
- **Logo:** o `Logo` do `packages/ui` usa a imagem do tema e, sem imagem para o modo atual, o Origem. A escala de 50% a 150% vale só para o menu do caixa.
- **Cupom:** o logo sai na conferência, no comprovante de fiado e no de a receber; nunca no pedido da cozinha nem no cancelamento. Sem logo de cupom, o papel sai como hoje. O cartaz e os PDFs (`cartaz.ts`, `relatorioPdf.ts`) continuam com a paleta e o logo Origem.
- **Permissões:** qualquer operador vê a aba; Salvar alterações pede o PIN do gerente. A prévia é só local: nada é gravado nem avisado antes de salvar.

Decisões de quem escreveu a especificação:
- **Loja sem tema salvo:** cada app fica como hoje (o caixa no escuro; painel e cardápio seguem o sistema). Depois que o dono salva um modo, ele vale em todos os apps.
- **Cores de status fixas:** livre, ocupada, pediu conta, ociosa, atrasado e pronto, o papel do cupom, as fontes, o raio e as sombras não mudam com a paleta, porque têm significado. No garçom as 4 cores do mapa continuam as de antes; só o texto do botão do mapa ficou `#111` fixo, porque o fundo dele é sempre claro.
- **Versão do tema:** o aparelho só esquece a escolha local de sol/lua quando o **modo** salvo muda; trocar só a paleta não apaga nada.
- **Contraste:** todo par de texto (texto, apagado, tinta e cor-texto sobre o destaque) passa de 4,5:1, nas paletas prontas e no Personalizar. As bordas ficam livres. Destaque e alerta com matiz a menos de 30° mostram o aviso "Destaque e alerta muito parecidos: os avisos de erro podem passar despercebidos"; o aviso não bloqueia.
- **Personalizar:** só 3 cores (destaque, alerta, tom do fundo) e só uma paleta personalizada, "Minha paleta". O resto é calculado.
- **Logo enviado:** PNG ou JPG de até 2 MB, reduzido a no máximo 600 px de largura; o histórico guarda os últimos 12. Logo do cupom de 20% a 100% da largura do papel (padrão 55%). Mensagem de boas-vindas de até 60 letras.
- **Em outro caixa:** só o evento sincroniza; os arquivos de logo e o histórico ficam neste caixa. No outro aparece o logo Origem.
- **Imagem no papel é novidade:** o `packages/impressao` ganhou a rotina de imagem em 1 bit (`GS v 0`), com a largura sempre em múltiplo de 8 pontos e no máximo 384 (58 mm).

Decisões de quem construiu:
- Ruling: o garçom abre em `sistema` (acompanha o aparelho) em vez de só claro — cost: num celular no escuro, o garçom abre escuro sem o dono ter salvo modo.
- Ruling: `--brilho-cor` acompanha o destaque — cost: nenhum visível.
- Ruling: ao escolher Origem ou Bandana, as últimas cores do Personalizar ficam no rascunho — cost: nenhum.
- Ruling: a tela de PIN do caixa mostra o logo Origem mesmo sem tema salvo, porque "Logo na entrada" nasce ligado — cost: muda um pouco a tela de PIN de hoje.
- Ruling: sair da aba sem salvar volta ao tema salvo — cost: nenhum.
- Ruling: a barra do topo do garçom usa `--superficie` e `--texto`, não mais o cinza escuro fixo — cost: a barra do garçom fica clara no tema claro.
- Ruling: a lógica do tema nos apps (`temaValido`, `buscarTema` e o hook `useTemaDaLoja`, com o sol/lua) fica uma vez só no `@origem/ui`; cada app só decide quando buscar de novo — cost: o garçom e o painel dependem do hook compartilhado.
- Ruling: o garçom, o painel e o cardápio só aceitam como tema uma resposta com `variaveis`, `logos`, `logoMenu`, `login` (`mostrarLogo` e `mensagem`), `modo` (`claro`, `escuro`, `sistema` ou nulo) e `versaoModo` (texto ou nulo); qualquer outra coisa (caixa antigo, erro) vale como "sem tema" — cost: nenhum.
- Ruling: o logo do cupom sai com no máximo 1200 linhas de pontos; um logo mais alto é reduzido para caber (a largura cai junto) — cost: um logo muito comprido sai mais estreito que a % escolhida.
- Ruling: `tema()` do caixa responde sem operador (o mesmo que a rede já serve em `/api/tema`, mais os logos em data URL, o histórico e o logo do cupom, só para a tela deste caixa) — cost: nenhum; salvar continua pedindo o PIN do gerente.

Aceito como está:
- O caixa só lê o tema de novo ao abrir, quando o operador entra ou troca e depois de salvar ali mesmo; ele não acompanha ao vivo o que outro caixa salva. Se uma dessas leituras trouxer um tema salvo em outro aparelho enquanto o dono mexe na prévia, o rascunho dele zera.
- O Bandana Azul usa azul no `--aviso`, em vez de amarelo.
- Se o arquivo de logo for apagado da pasta `marca/` com o tema ainda apontando para ele, o app mostra o logo Origem e `/tema/logo-claro` (ou `/tema/logo-escuro`) dá 404.
- O garçom busca o tema ao abrir, no aviso `tema` do WebSocket e de novo quando o WebSocket reconecta (assim um aviso perdido enquanto estava fora é recuperado); com o WebSocket caído, a troca espera a reconexão. O painel só vê a troca quando a janela volta a ter foco.

Em breve (aparecem desligados, com o aviso na tela): "Gerar tema com IA", "Criar logo com IA", a Pré-visualização no WhatsApp (depende da loja online no ar), Auditoria e Segurança.

Falta testar de verdade (nenhum roda em teste automático):
- O logo na impressora térmica de 58 e de 80 mm: o tamanho e o pontilhado no papel.
- A troca de tema ao vivo no celular do garçom, com o aviso `tema` chegando pelo WebSocket.
- O envio de logo de verdade no Electron (a redução no canvas e o arquivo em `marca/`).

## Loja online

Desenho: `docs/specs/2026-12-10-loja-online-design.md`. Plano: `docs/plans/2026-12-10-loja-online.md`. Guia do dono: `docs/guia-loja-online.md`.

O dono escolheu fazer a Loja online em 10/12, depois dos Temas. A aba Loja online da Minha loja ficava pronta só na tela; agora a loja vai para a internet de verdade. Sem migração no SQLite (continua na v9); no Supabase entra a `0009_loja_online.sql`, que só acrescenta tabelas novas e não depende da 0004–0008.

Escolhas do dono:
- **"Nuvem grátis":** o cardápio fica num site grátis (Cloudflare Pages) e os pedidos num banco grátis (Supabase). A loja funciona com o caixa desligado ou sem internet, e o caixa puxa os pedidos quando volta. O dono cria as duas contas, e o programa guia passo a passo.
- **"Na entrega/retirada":** o cliente escolhe Dinheiro (com troco), Cartão na maquininha ou Pix na entrega. Sem gateway e sem conta de pagamento.

Como funciona:
- **Publicar:** o caixa grava o cardápio da loja online no Supabase ao ligar, a cada mudança (espera 5 s para juntar) e a cada 5 min. As fotos vão para o bucket público `fotos-loja`.
- **Batimento:** a cada 60 s o caixa grava "estou no ar". O site só aceita pedido se o batimento tem menos de 3 min, o caixa está aberto, o horário permite e "Ligar loja online" está ligado. Fora disso mostra o cardápio com "Loja fechada agora".
- **Pedido:** o site chama `fazer_pedido`, que confere tudo no banco (item no ar, não esgotado, quantidades, pedido mínimo, endereço no raio, taxa) e devolve o número curto e um código secreto para acompanhar.
- **Caixa puxa:** a cada 10 s (ou quando a internet volta). Cada pedido novo abre uma comanda de Entrega ou Retirada, vai para a cozinha e para o quadro de Pedidos & Delivery, e sai a via do entregador na impressora. Se o caixa recusar, o site mostra o motivo. O caixa recusa também com a loja online desligada ("A loja online foi desligada") e o pedido feito há mais de 30 min ("O pedido demorou demais para chegar à loja").
- **Batimento na hora:** ligar ou desligar a loja, mudar a Minha loja e abrir ou fechar o caixa mandam o batimento na hora, sem esperar os 60 s. Fechar o caixa manda `aceita_ate = null` primeiro e depois puxa uma vez (no máximo 15 s).
- **Status de volta:** o caixa grava o andamento na nuvem; o site consulta a cada 10 s com o código secreto.
- **Segurança:** o público só chama 4 funções do banco (`cardapio_online`, `fazer_pedido`, `status_pedido`, `contar_visita`); as tabelas negam tudo ao público. A `service_role` fica só no processo principal do caixa, criptografada pelo Windows.
- **Dados pessoais:** 30 dias depois de finalizado, cancelado ou recusado (ou parado em recebido, em preparo ou saiu para entrega), o caixa apaga nome, celular, endereço, troco, IP e as observações dos itens na nuvem e deixa só os números do pedido.
- **Aba Loja online:** link, QR, "Copiar link", "Mandar no WhatsApp", desempenho real, pedidos online e o assistente "Conectar à nuvem" (4 passos).

Decisões de quem escreveu a especificação:
- **Horário:** a loja online usa o mesmo horário do balcão, somado ao "Ligar loja online".
- **Sem caixa aberto:** a loja fecha; o pedido não fica esperando.
- **Taxa:** pela distância em linha reta do pino da loja até o endereço, com as faixas ou o fixo + por km já configurados; fora do raio, não aceita.
- **Entregador:** não se escolhe entregador no pedido; fica só o status "Saiu para entrega".
- **Estrutura do banco:** só "Copiar o SQL" e colar no SQL Editor do Supabase (o programa não tem driver de Postgres e a conexão direta do plano grátis é só IPv6).
- **Limites:** 5 pedidos por celular por hora, 10 por IP por hora e 60 por hora na loja.

Decisões durante a construção:
- Ruling: o banco da 0009 é testado com PGlite (devDependency), sem Postgres real — custo: diferenças entre PGlite e Supabase (papéis e storage simulados) podem esconder um erro que só aparece no Supabase de verdade.
- Ruling: `prepararSite` foi testado com uma pasta de origem falsa, porque o site só nasceu na tarefa seguinte — custo: nenhum.
- Ruling: a Retirada tem dois passos, preparo e entrega ("Pronto: retire na loja") — custo: um passo a mais na retirada.
- Ruling: o celular vai só com dígitos do site para a nuvem — custo: nenhum.
- Ruling: `totalVistoCentavos` é só a soma dos itens, sem a taxa — custo: nenhum se todos seguirem.
- Ruling: o limite por IP usa o primeiro `x-forwarded-for`, que dá para falsificar; celular e loja continuam valendo — custo: quem trocar o cabeçalho passa do limite por IP.
- Ruling: a mensagem do limite da loja é "Muitos pedidos agora. Tente mais tarde" — custo: nenhum.
- Ruling: a limpeza de 30 dias também apaga a coluna `ip` — custo: nenhum.
- Ruling: o cardápio publicado continua visível com a loja desligada, com "Loja fechada agora" — custo: o cardápio fica público mesmo com a loja fora do ar.
- Ruling: as métricas do caixa usam o total recalculado da comanda, nunca o `total_visto_centavos` — custo: nenhum.
- Ruling: sem checagem de total informado >= soma (Leve N e atacado deixam o total menor) — custo: o troco pode ser conferido contra um total baixo informado pelo cliente.
- Ruling: a porta "Balcão" deixa de somar entrega e retirada (Balcão + Loja online = total) — custo: relatórios antigos de Balcão mudam de significado se houver pedidos online.
- Ruling: a taxa de entrega é um produto fixo inativo `taxa-entrega`, com o preço reescrito a cada lançamento (o retrato congela) — custo: aparece como "Taxa de entrega" nos relatórios por produto.
- Ruling: retirada com taxa maior que zero é recusada, não forçada a 0 — custo: nenhum (a nuvem já grava 0).
- Ruling: o status `novo` não vai para a nuvem; ela fica em `recebido` até o preparo — custo: nenhum.
- Ruling: o endereço para retirada ganhou o campo "Endereço para retirada" na aba, porque não existia no programa — custo: um campo a mais.
- Ruling: o endereço do site fica no `nuvem.json`, não em evento — custo: num segundo caixa é preciso colar de novo.
- Ruling: componentes de combo inativos podem ir no cardápio publicado (sem preço, não pedíveis) — custo: o nome de um item escondido aparece como parte do combo.
- Ruling: Cartão chega sem pré-seleção no PDV, porque o site não diz débito ou crédito — custo: um clique a mais.
- Ruling: a via do entregador usa o número da cozinha no código de barras e imprime "Pedido online N" à parte; sem item de cozinha, sai sem código de barras — custo: dois números no papel.
- Ruling: a aba Loja online fica sempre visível, com "Ligar loja online" desabilitado até conectar — custo: muda a Minha loja da etapa anterior.
- Ruling: o QR e o WhatsApp levam `?de=qr` e `?de=whatsapp`; "Copiar link" é limpo — custo: nenhum.
- Ruling: `abrirLinkExterno` só abre `wa.me`, `supabase.com` e `cloudflare.com` (https) — custo: outro link precisa entrar na lista.
- Ruling: clicar num pedido online que já saiu do quadro de hoje mostra "Este pedido já saiu do quadro de hoje", e as linhas antigas são apagadas — custo: não dá para abrir pedido antigo pela lista.
- Ruling: a nuvem só confere que o item está publicado, não esgotado, com o preço visto inteiro maior ou igual a zero e a quantidade de 1 a 30; o pedido mínimo vale pelo preço base (preço publicado × quantidade, e o site soma igual), e o caixa é a autoridade do preço (itens com acréscimo, combos e sabores não podem ser barrados pela nuvem) — custo: o total visto pela nuvem pode ser alto, e isso só afeta troco e registro.
- Ruling: `fechaAs` e `abreEm` são calculados no caixa e publicados ("fecha às HH:MM") — custo: nenhum.
- Ruling: `fazer_pedido` é idempotente por uma chave do cliente (uuid), com coluna nova na 0009 — custo: nenhum.
- Ruling: os mapas do OpenStreetMap mostram a região aproximada do cliente ao OSM — custo: o OSM sabe a área de quem pede entrega.
- Ruling: "Atualize o site": o core tem `VERSAO_SITE_ONLINE` (hoje 1); "Preparar o site" grava `versaoSite` no `config.json` e `sitePreparado` no `nuvem.json` (em claro, ao lado do endereço). Com o site no ar e `sitePreparado` menor (ou ausente), a aba mostra "Atualize o site" com o botão que abre o assistente no passo 4 — custo: quem mudar o site precisa lembrar de subir a versão.
- Ruling: o caixa confere as chaves ao salvar: a anon precisa ser JWT com `role` anon (ou `sb_publishable_`) e a service_role, JWT com `role` service_role (ou `sb_secret_`), e as duas diferentes; "Preparar o site" confere de novo e só roda com o último "Conferir" ok (o Próximo do passo 3 também) — custo: um formato de chave novo do Supabase precisa entrar na regra.

Aceito como está:
- O robô pode esgotar a cota de 60 pedidos por hora da loja usando celulares aleatórios, e a loja fica sem aceitar pedido até a hora virar.
- Alguém pode gastar a cota de 5 por hora de um celular alheio, usando o número dele.
- As visitas podem ser infladas até 5000 por dia, então "Visitas" e "Conversão" não são prova.
- O limite por IP é falsificável (ver o Ruling acima).
- `_lo_endereco` depende de o `OR` parar cedo (latitude "abc" pode dar um erro cru do banco), e o arredondamento `::int` pode diferir com configuração fracionada.
- Um pedido online sem item de cozinha fica "novo" no quadro e na nuvem até fechar, e o título da via dele mostra o número do site.
- O chip "Loja online" do quadro de Pedidos continua desabilitado.
- `conectarNuvem` grava as chaves antes de conferir: um erro depois disso mantém o campo preenchido.
- `baixarQr` usa data URL e não foi conferido no Electron.
- `crypto.randomUUID` fica fora do `try` (só falha em HTTP sem TLS; o site é https).
- `fechaAs` e `abreEm` congelam se o caixa ficar desligado (o "aberto" continua certo).
- A concorrência (dois pedidos ao mesmo tempo no limite) só foi argumentada: o PGlite tem uma conexão só.
- Retirada com taxa maior que zero chega ao core, mas a nuvem e o caixa a recusam.
- Os componentes de nome e escolhas do item não têm limite de tamanho no core (a nuvem limita).

Fica para depois:
- Pix online, cartão no site e gateway.
- Conta ou login do cliente, cupom de desconto e fidelidade.
- Entregador com app, rastreio no mapa e escolha do entregador no pedido.
- Domínio próprio (por exemplo `origemporcoes.com.br`), como passo opcional.
- Distância pelas ruas, em vez de linha reta.
- Horário separado para a loja online.
- "Vistos, mas não comprados": continua com o vazio e o "em breve".
- A prévia do link no WhatsApp com o logo (continua "em breve" nos Temas).
- O resto do sync com o Supabase (estoque, comandas e clientes, migrações 0004–0008).

Falta testar de verdade (nenhum roda em teste automático):
- Um projeto Supabase real: colar a 0009, "Conferir", publicar, pedir e ver o pedido chegar no caixa.
- O envio da pasta `site-loja-online` ao Cloudflare Pages e o endereço `*.pages.dev` funcionando.
- Um pedido feito de um celular fora da loja, em entrega e em retirada, até "Entregue".
- A via do entregador na impressora (58 e 80 mm).
- Um teste de concorrência com duas conexões num Postgres de verdade (os limites por hora e a chave de idempotência).

Antes de usar: colar o `supabase/migrations/0009_loja_online.sql` no SQL Editor do Supabase e clicar em Run (o botão "Copiar o SQL" do assistente "Conectar à nuvem" entrega o texto pronto).

## Do catálogo Origem

Desenho: `docs/specs/2026-12-11-catalogo-design.md`. Plano: `docs/plans/2026-12-11-catalogo.md`. Créditos das fotos e dos dados: `docs/ATRIBUICOES.md`.

O dono pediu, em Estoque › Cadastrar / Lançar produto, a opção "Do catálogo Origem": produtos que o Origem já conhece, com nome, volume, foto e código de barras, e o dono só diz quanto pagou, por quanto vende e quantos entraram. Sem migração no SQLite (continua na v9): os arquivos do catálogo vão junto do app e não são dados da loja. Ainda não há instalador; quando houver, `apps/caixa/resources/catalogo` vai como `extraResources` para a pasta `catalogo` dos recursos, que é onde o app instalado procura (`process.resourcesPath/catalogo`; no dev, `apps/caixa/resources/catalogo`).

Como a lista foi montada:
- **1.060 produtos:** 233 vindos dos prints (conferidos, com o dígito verificador do código) e 827 do Open Food Facts (OFF), com 995 fotos e 16,9 MB no total.
- **Prints:** só Cervejas, Refrigerantes e o começo de Cigarros. De lá saem só os fatos (nome, marca, volume, código, categoria, tamanho do pacote); nenhuma foto do 360giro foi copiada.
- **OFF:** só categorias de comida e bebida, teto de 1.500, e cada item precisa de código válido, nome e foto. Prefixo 789/790 (Brasil) com uma lista de importados, nome limpo (sem caixa alta, sem volume repetido) e marca acrescentada quando o nome é curto. Pedidos com o User-Agent genérico `OrigemCaixa/1.0`.
- **Fotos:** JPG de no máximo 400 px, qualidade 80; produto sem foto continua e aparece com a inicial.

Como funciona:
- **Página:** busca por nome, marca ou código (sem diferenciar acento e maiúscula), pílulas de setor e de categoria com as contagens, cartões agrupados por categoria (título com nome e contagem, como "Cervejas 168" no catálogo de hoje) em blocos de 60 com "Mostrar mais". A foto só é pedida quando o cartão aparece na tela (IntersectionObserver), com cache de no máximo 300 fotos, as mais antigas saindo primeiro.
- **Ordem:** setores em Bebidas, Tabacaria, Mercearia e depois o resto; categorias, dentro do setor, na ordem do bar (Cervejas, Refrigerantes, Energéticos, Destilados, Águas, Sucos, Vinhos; Cigarros; Chocolates, Balas…, Salgadinhos, Biscoitos), e as que não estão na lista no fim, em ordem alfabética. As pílulas seguem a mesma ordem. Assim o bar vê cerveja primeiro.
- **Janela do produto:** duas colunas, UNIDADE e PACOTE DE N. "Levar a unidade" já vem marcada (o dono desmarca se quiser só o pacote) e "Levar o pacote" (pelo menos uma marcada). Pacote sem código no catálogo pede "Bipe o código do pacote" (com dígito verificador). Item do OFF mostra "Confira o código com a embalagem" na janela e numa linha pequena no cartão.
- **Cadastrar na loja:** abre o cadastro de produto já preenchido; o dono diz preço, quanto pagou e quantos entraram. O produto é sempre a unidade, e o código da unidade é o código do produto. "Levar o pacote" cria a embalagem de compra "Pacote de N". A categoria é a da loja com o mesmo nome (sem diferenciar acento e maiúscula) ou uma nova com o nome do catálogo. Salvar manda tudo numa chamada só ao main (uma transação); cancelar não grava nada nem copia foto. Se o dono troca (ou apaga) o código, a foto do catálogo não é copiada, porque pode ser de outro produto, e o cadastro avisa "A foto do catálogo não foi usada porque o código mudou".
- **Depois de salvar:** volta para a página do catálogo com "<nome> cadastrado na loja" e o cartão marcado "Já na loja".
- **"Já na loja" e "Ver":** vale quando o código da unidade ou do pacote está num produto ativo ou numa embalagem. "Ver" abre o produto pelo código; se só a embalagem bate, abre o produto cuja ficha usa o insumo; se nada serve, avisa na página.
- **Catálogo ausente ou corrompido:** a página mostra "Catálogo indisponível nesta instalação", sem quebrar o Estoque.

Decisões durante a construção:
- Ruling: o tipo `ProdutoDoCatalogo` mora em `packages/core/src/catalogo.ts` e o roteiro importa de lá — custo: nenhum.
- Ruling: o código do pacote da Amstel no print (7896045505311) tem dígito errado e foi descartado; a regra do dígito vence o plano — custo: nenhum.
- Ruling: só 233 itens vieram dos prints (Cervejas, Refrigerantes, começo de Cigarros), e o resto vem do OFF — custo: menos itens conferidos à mão.
- Ruling: UPC-A fica com 12 dígitos em tudo (o leitor manda 12 e o PDV compara o código); o EAN-13 com 0 na frente que o OFF devolve volta a 12, com o dígito verificador conferido. Toda comparação de código do catálogo é por GTIN (`mesmoGtin`/`gtinNormal` do core, sem os zeros da frente): o conflito do cadastro, o "Já na loja", o "Ver" e o bipe do PDV (este só quando não há código exato e o texto é um código de barras válido). A primeira versão desta decisão dizia que virar EAN-13 "o caixa bipa igual", e estava errado: o PDV compara o texto exato — custo: nenhum.
- Ruling: a busca do OFF usa o `search.openfoodfacts.org`, porque a `/api/v2/search` pede conta — custo: só 827 itens do OFF (o índice tem pouco do Brasil), bem abaixo do teto de 1.500.
- Ruling: o OFF só entra com prefixo 789/790 (menos uma lista de importados), com filtro de qualidade de nome e marca quando o nome é curto; catálogo menor aceito (cerca de 1.000) — custo: menos produtos prontos.
- Ruling: o cadastro pelo catálogo grava o insumo (un), o produto ligado a ele, os códigos e a entrada opcional (`registrarEntrada`, sem conta a pagar) — custo: a entrada não vira conta no Financeiro.
- Ruling: o cadastro é uma chamada só no main, numa transação, que confere os códigos (dígito e dono) e o gerente antes de gravar; "Já na loja" só conta produto ativo — custo: um código repetido é recusado em vez de ser reaproveitado.
- Ruling: depois de cadastrar, volta para a página do catálogo e não segue para a ficha — custo: ficha e preço de atacado ficam para abrir pelo "Ver" ou pela lista de Produtos.
- Ruling: o "Ver" de um item que só bate com a embalagem usa o código achado e o primeiro produto ativo cuja ficha fixa usa aquele insumo — custo: se vários produtos usam o mesmo insumo, abre o primeiro.
- Ruling: o cartão de um item "Já na loja" não abre a janela do produto, só o "Ver" — custo: não dá para cadastrar de novo o mesmo código por engano.
- Ruling: a foto do pacote usa a mesma foto do produto, porque o catálogo só tem uma por código — custo: a coluna do pacote não mostra a embalagem de verdade.
- Ruling: "Cadastrada por uma loja em… N lojas têm", do print, não existe no Origem — custo: nenhum (não há rede de lojas).

Aceito como está (anotado nas revisões, não corrigido):
- Sem teste de EAN-8 inválido nos prints.
- O Xeque Mate (`798190259659`, 12 dígitos) continua fora: o dígito confere como UPC-A, mas produto brasileiro não tem UPC-A; parece um EAN-13 lido com um dígito a menos.
- Marcas e volumes estranhos ficam fiéis ao print (a tela limpa só a exibição).
- O marcador espanhol "con" pode derrubar um nome raro do OFF.
- `scripts/` fica fora do typecheck.
- `shared/api.ts` importa um tipo de `main/cadastroDoCatalogo`.
- O cadastro manual (sem catálogo) continua sem conferir código repetido; fica como próxima tarefa.
- A conferência de código do cadastro pelo catálogo ignora produtos inativos: reativar um produto antigo com o mesmo código pode deixar dois produtos com o código.

Falta testar de verdade (nenhum roda em teste automático):
- O catálogo no app instalado (quando houver instalador): `resources/catalogo` chega em `process.resourcesPath/catalogo` e a página lê catálogo e fotos.
- Cadastrar um produto real pelo catálogo e bipar o código dele no PDV.

## Código repetido no cadastro
- O `salvarProduto` do processo principal recusa um produto cujo código de barras já é de outro produto ativo. Ele serve o cadastro manual, a edição, o por quilo, a fabricação, a combinação, o atacado e a importação.
- Só confere quando o código mudou ou quando o produto volta a ficar ativo (produto novo conta como mudança). Código vazio ou nulo não é conferido. Assim, um repetido que veio da nuvem não trava a edição de outro campo.
- É repetido: outro produto ativo com o mesmo código, ou o mesmo GTIN quando os dois são códigos de barras válidos (o de 12 e o de 13 dígitos). Também é repetido o código ligado em `codigos_insumo` a um insumo que está na ficha de outro produto ativo; o insumo da ficha do próprio produto não conta.
- Código interno curto (como "101") só é comparado por igualdade exata: "101" e "0101" são códigos diferentes.
- A mensagem é `Esse código já é de <nome do outro produto>` e nada é gravado. Na importação, cada repetido entra na lista de falhas com esse motivo.
- A regra de "mesmo código" e de "dono do código" é uma só (`donoDoCodigo.ts`), usada também pelo cadastro pelo catálogo.
- Fica fora: conferir o dígito verificador no cadastro manual, limpar os repetidos que já existem no banco e índice único no banco (a sincronização travaria com repetido vindo da nuvem). Produto inativo nunca conta como dono.

## Licenças e painel do dono
- Especificação em `docs/specs/2026-12-15-licencas-design.md`, plano em `docs/plans/2026-12-15-licencas.md` e passo a passo do dono em `docs/guia-central.md`.

Escolhas do dono:
- **Licenças + painel seu:** cada loja tem licença com teste, plano e validade; o dono tem um painel só dele na internet; o caixa mostra "Meu plano"; vencida, bloqueia vender mas guarda tudo; funciona alguns dias sem internet.
- **Você marca no painel:** a loja paga por Pix ou transferência e o dono marca o "pago até". Não há gateway nem taxa.
- **Licenças primeiro:** instalador do Windows e atualização automática ficam para a próxima etapa.
- **Planos só com preço:** os planos existem com nome e preço e aparecem no "Meu plano"; todas as funções ficam liberadas e só o vencimento bloqueia.

Decisões da especificação:
- A central é um Supabase só do dono, separado do da loja online. O painel é `apps/central`, um site estático (Cloudflare Pages), com login do Supabase Auth; só entram os e-mails da tabela `donos`.
- O caixa fala com a central por duas Edge Functions, `ativar` e `conferir`, com a chave anon (a antiga, JWT que começa com `eyJ`; com a chave nova `sb_publishable_…`, as funções vão ao ar com `--no-verify-jwt`, porque conferem sozinhas o que recebem). Recusa do Supabase sem o corpo da própria função aparece como "Erro na central (confira a chave anon)", nunca como "Código inválido". A licença é um JSON assinado com Ed25519; sem assinatura válida não vale. A chave privada fica só no segredo `LICENCA_CHAVE_PRIVADA`; a pública vai embutida em `apps/caixa/src/main/central.ts`.
- Prazos: conferência ao abrir e a cada 6 h; 7 dias sem internet desde a última conferência boa; 7 dias para ativar (contados da primeira vez que esta versão abriu, também em instalação nova ou loja antiga), valendo até o fim do dia de São Paulo mostrado em "Ative o Origem até DD/MM"; relógio voltado mais de 5 min conta como sem conferência.
- Código de ativação `ORIG-XXXX-XXXX` (sem 0, O, 1, I), guardado só como sha256; token do aparelho com 32 bytes aleatórios, também só o sha256 na central e criptografado com `safeStorage` no caixa. Um código vale para quantos caixas a loja tiver; "Gerar novo código" desliga todos.
- Situações: teste, ativa, vencida, bloqueada (manual, vence as outras) e vitalícia (manual, nunca vence). A loja do dono, "Origem Porções", é vitalícia. Bloquear uma vitalícia e liberar devolve a vitalícia (coluna `vitalicia_antes` na central).
- Bloqueio (vencida, bloqueada ou sem conferência há mais de 7 dias): proíbe abrir caixa, vender, lançar em comanda e aceitar pedido online; libera ver tudo, receber comanda aberta, fechar caixa, Relatórios, Financeiro, Administração e "Meu plano". Nunca apaga dado. Quem faz valer é o próprio caixa (`api.ts`, `servidor.ts` e a loja online); quem mexer no programa consegue fugir, e isso é aceito.
- Pagamento: o dono digita o valor; não se edita nem se apaga pagamento; erro se corrige com "Corrigir pago até", com motivo, que fica no histórico.
- `ORIGEM_SEM_LICENCA=1` pula a licença, só quando o programa não está empacotado. Sem migração do SQLite.
- Telas da licença no caixa: relógio atrasado em relação à central mostra "Acerte o relógio do computador" (com "Tentar de novo"); token que este computador não lê, ou licença sem token, mostra "Este computador precisa ser ativado de novo." com "Ativar de novo", que abre "Ativar o Origem" por cima da casca; faixas vencida e bloqueada e o "Meu plano" têm "Conferir agora"; "Meu plano" sem WhatsApp de vendas esconde os botões Assinar.
- Sem ativação (prazo passado ou novo código gerado) com o caixa aberto ou comandas abertas: a casca fica, com a faixa vermelha "Ative o Origem para voltar a vender." e o botão "Ativar" (o main já barra vender); só com nada aberto a tela "Ativar o Origem" toma tudo.
- No painel: plano novo com o nome de um que já existe dá "Já existe um plano com esse nome" (nunca sobrescreve); erro de rede ao conferir o dono mostra o erro, com "Tentar de novo", sem deslogar; "Nova loja" exige plano e espera os planos carregarem.
- Fica fora: instalador e atualização automática, travar módulos por plano, pagamento dentro do programa, nota fiscal, a área de Segurança do 360giro e a figura de pessoa do print.

Rulings das revisões:
- Ruling: a chave pública inicial no `central.ts` é de teste, gerada pelo roteiro, até o dono gerar a dele; o guia manda trocar — custo: se esquecer de trocar, as licenças da central real não validam (falha visível).
- Ruling: licença de teste ou ativa com `validaAte` vencida e sem internet conta como vencida, sem ganhar mais 7 dias — custo: loja que esqueceu de pagar e ficou sem internet bloqueia no dia certo.
- Ruling: só `licenca.ts` (sem imports) é copiado para as Edge Functions — custo: nenhum.
- Ruling: sem regra que ignora o `ultimoVisto`; só uma conferência online conserta relógio adiantado — custo: um caixa que teve o relógio adiantado fica bloqueado até ter internet.
- Ruling: limite de 10 falhas por IP por hora e 300 por hora no total na ativação; o código de ativação não expira — custo: durante um ataque, ativações legítimas esperam 1 h.
- Ruling: o limite global de 300/h também barra códigos certos durante um ataque (deixar o certo passar reabriria a adivinhação com IPs rotativos) — custo: alguém pode travar as ativações por até 1 h mandando códigos errados.
- Ruling: o sha256 do código sem sal fica (o limite cobre a adivinhação online) — custo: quem roubar o banco da central descobre os códigos.
- Ruling: ativar a licença não pede PIN de gerente (precisa do código) — custo: qualquer operador pode ativar com o código.
- Ruling: pedido online já aceito antes do bloqueio e puxado de novo vira "recebido" (idempotência) — custo: nenhum.
- Ruling: o `conferidaEm` vem do `emitidaEm` assinado; a primeira vez é espelhada num evento do `origem.db` (vale a mais antiga); a chave pública só é trocável em desenvolvimento — custo: nenhum.
- Ruling: editar o `ultimoVisto` para trás no arquivo continua possível (aceito, não é uso casual) — custo: quem editar o arquivo à mão tira a proteção do relógio.
- Ruling: o caixa recusa licença com `emitidaEm` mais antiga que a guardada (repetição de resposta velha) e, se `emitidaEm` passar de agora + 5 min, mostra "Acerte o relógio do computador".
- Ruling: a Task 4 foi feita sem o print `meu-plano.png`; a tela segue o texto do plano e da especificação — custo: pequenas diferenças visuais em relação ao 360giro, ajustáveis depois.
- Ruling: "Meu plano" fica fora do menu lateral (abre pelo selo e pelas faixas) — custo: o dono pode querer o item no menu depois.
- Ruling: a faixa de "sem conferência" mostra só "Tentar de novo" — custo: nenhum.
- Ruling: relógio atrasado continua bloqueando (só muda a mensagem para "Acerte o relógio do computador"); corrigir com o horário da central seria mudança de desenho — custo: a loja paga com relógio errado vende só depois de acertar o relógio.
- Ruling (revisão final): sem ativação, a tela de ativação não toma o caixa no meio do expediente (caixa ou comandas abertos); leitura que falha conta como aberto — custo: com a leitura sempre falhando, a ativação só abre pelo botão da faixa.
- Ruling: "Mudar plano" no painel atualiza `lojas_clientes.plano_id` direto, pela regra de acesso do dono (não há função no banco) — custo: a troca de plano não deixa registro em `correcoes`.
- Ruling: `fabricar-produto.test.tsx` falha só no ambiente Linux de nuvem (`node:sqlite` no jsdom) e não toca em licenças — custo: se for regressão real, a revisão final no Windows mostra.

Aceito como está (anotado nas revisões, não corrigido):
- Sem teste do desfazer quando a assinatura falha, na ativação.
- `_somar_meses` está marcada como `immutable` mas usa `timestamptz`.
- Não existe `drop column observacao` para um banco já criado (a central nunca foi aplicada).
- O evento `licenca_primeira_vez` vai para a nuvem pelos eventos pendentes, de propósito; conferir na revisão final se a tabela remota aceita esse tipo.

Pendências pequenas (Meu plano e o painel):
- Sem teste do erro "Sem internet" na ativação.
- "Meu plano" no prazo de ativação não tem o botão Ativar.
- "Plano vencido em" sai sem data quando `validaAte` é nulo.
- O erro antigo do "Tentar de novo" continua visível.
- `role=region` redundante e `autoFocus` na tela de ativação.
- No painel: o valor do pagamento só se preenche ao trocar o período.
- Sem testes dos caminhos de erro e do `config.json` ausente.
- Um comentário "da maquete 360giro" no `estilo.css` (conferir que é só CSS, sem imagem).

Falta testar de verdade (nenhum roda em teste automático):
- A central real: criar o projeto, colar o SQL, criar a conta de dono e entrar no painel publicado.
- As Edge Functions no ar (pelo CLI ou pelo editor de vários arquivos), com a chave de serviço nova (`sb_secret_`) e a chave anon em `Authorization: Bearer`, e o teste do vetor da assinatura no Deno.
- A ativação de um caixa real, com a chave pública trocada pela do dono.
- O bloqueio de verdade: vencer ou bloquear uma loja e ver o caixa recusar vender, lançar e aceitar pedido online, ainda deixando receber e fechar o caixa; e o caso de ficar sem internet por mais de 7 dias.

## Instalador e atualização automática

O dono pediu o instalador do Windows com atualização automática (17/12/2026), o passo que faltava para o Origem sair
do computador de quem programa. Design em `docs/specs/2026-12-17-instalador-design.md`; guia em
[`guia-instalador.md`](guia-instalador.md).

**Escolhas do dono (17/12):**
- As versões ficam no GitHub Releases do próprio repositório, que é público. Ele foi renomeado em 17/12 para
  `PAPAIDOALOK/OrigemOS`.
- Fechar o Origem com uma versão nova baixada instala, mesmo com caixa ou comandas abertos (tudo fica no banco).
- O caixa procura versão nova 1 minuto depois de abrir e a cada 4 horas.
- Na Origem Porções, primeiro a central de licenças no ar, depois a instalação.

**Escolhas do Claude:**
- electron-builder com instalador NSIS de um clique, por usuário (sem pedir administrador), e electron-updater.
  Ficaram de fora o electron-forge/Squirrel (atalho e desinstalação piores, não combina com o electron-vite) e um
  atualizador próprio (mais código para manter, sem ganho).
- A pasta de dados fica fixa em `%APPDATA%\caixa`, onde ela sempre esteve: o instalador chama o programa de "Origem",
  e sem isso a loja poderia abrir vazia. Desinstalar não apaga essa pasta.
- Versão `0.4.0`. O `pnpm caixa:publicar` publica como versão final (não rascunho) e recusa a chave de teste da
  licença, a falta do `GH_TOKEN` e uma versão já publicada. O `pnpm caixa:instalador` deixa gerar com a chave de
  teste, com um aviso grande, só para experimentar.
- "Instalar agora" só fica liberado sem caixa nem comandas abertos, porque fecha o programa na hora; o main confere
  de novo antes de instalar.
- Sem certificado de assinatura por enquanto (é pago): na primeira instalação o Windows mostra "O Windows protegeu o
  computador"; o guia explica. Vale comprar quando for vender para outras lojas.
- Ícone: a marca do logo Origem (círculo amarelo com o anel escuro).
- O `electron-winstaller` (dependência do electron-builder, só para Squirrel) não roda script de instalação.

**Falta testar de verdade:**
- Gerar o `.exe` no Windows (aqui só deu para conferir o pacote montado, no Linux, sem o NSIS).
- Instalar numa máquina, ver o atalho e o ícone, abrir e conferir que o banco está em `%APPDATA%\caixa`.
- Publicar a 0.4.0 e depois a 0.4.1, e ver o caixa baixar, mostrar a faixa e instalar ao fechar e pelo botão.
- Desinstalar e conferir que `%APPDATA%\caixa` ficou.

## Gratuito e de código aberto

Em 17/12/2026 o dono decidiu que o Origem é **público e gratuito**: sem venda de planos nem qualquer cobrança, com o
código aberto no GitHub, o instalador disponível para qualquer pessoa baixar e todos os módulos liberados.

**Escolhas do dono (17/12):**
- Tirar tudo da licença: a tela "Ativar o Origem", o código `ORIG-XXXX-XXXX`, o prazo de 7 dias, o bloqueio de vendas,
  o selo do plano, as faixas e o "Meu plano".
- Código aberto no GitHub, instalador nas Releases e nenhum módulo travado.
- Juntar tudo na `main` e publicar.
- O endereço `origemos.pages.dev` vai ser usado para o **caixa no navegador** (projeto novo, ainda a desenhar).

**O que saiu do código:** `packages/core/src/licenca`, `apps/caixa/src/main/licenca` e `central.ts`, as telas
`telas/plano` (Ativar o Origem e Meu plano), `FaixaLicenca` e `useLicenca`, o painel `apps/central`, a central em
`supabase/central` (SQL e Edge Functions), os roteiros `scripts/central` e o `docs/guia-central.md`. As seções
"Licenças e painel do dono" acima ficam como histórico.

**Escolhas do Claude:**
- Licença **MIT** (a mais simples e permissiva), no arquivo `LICENSE`, em nome de "Origem".
- O tipo de evento `licenca_primeira_vez` continua no core e o banco continua ignorando ele (relatórios e "banco em
  uso"): um banco de desenvolvimento que já tenha o evento abre igual. Ninguém grava mais.
- A versão do programa, que ficava no rodapé do "Meu plano", passou para o pé do menu.
- O `pnpm caixa:publicar` deixou de conferir a chave da licença; continua recusando a falta do token e versão repetida.
- O Supabase "OrigemOS" e o projeto do Cloudflare "origemos" criados em 17/12 ficam como estão até o desenho do caixa
  no navegador (as tabelas e funções de licença lá não são mais usadas pelo programa).
- O teste `apps/caixa/test/fabricar-produto.test.tsx` estava quebrado havia dias, e não só no Linux, como se achava: o
  Vite atual se recusa a empacotar o `node:sqlite` para o ambiente de navegador do teste (jsdom). Ele passou a rodar no
  ambiente Node com um jsdom montado em `test/dom-no-node.ts`; os 19 testes voltaram a passar, no Linux e no Windows.
