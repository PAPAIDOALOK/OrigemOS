# Loja online na internet: plano de implementação

> **Para quem executa (agentes):** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development (recomendada) ou superpowers:executing-plans, tarefa por tarefa. Os passos usam checkbox (`- [ ]`).

**Objetivo:** pôr a loja na internet. O cardápio fica num site estático, os pedidos num Supabase. O caixa publica o cardápio, puxa os pedidos como comandas de **Entrega** ou **Retirada**, devolve o status e mostra o desempenho real na aba Loja online.

**Arquitetura:**
- O Supabase ganha só coisas novas, na `0009_loja_online.sql`: tabelas com RLS que nega tudo ao público, e 4 funções `security definer`. O público usa apenas essas funções.
- O caixa fala com o Supabase só no processo principal, com a `service_role` guardada criptografada. Três laços cuidam disso: publicar, batimento e puxar.
- O site é o próprio `apps/cardapio`, montado em "modo online", com um adaptador de dados para as funções do Supabase e a tela Finalizar pedido.
- Entrega e Retirada são dois tipos novos de comanda, com caminho de status próprio em Pedidos & Delivery.

**Tecnologia:** TypeScript, pnpm monorepo, React, Electron, `node:sqlite`, Vitest, `@supabase/supabase-js` (já é dependência), Postgres/plpgsql, `@electric-sql/pglite` (nova, só nos testes do SQL), Leaflet (já usado em Taxa e área).

**Especificação:** `docs/specs/2026-12-10-loja-online-design.md`.

## Restrições globais
- **Textos e nomes**
  - Textos literais da especificação, em português. Nome da loja no site: "Origem Porções".
  - Rótulos `Entrega · <nome>` e `Retirada · <nome>`, com etiqueta `Online`. Autor `Cliente (online)` (id `cliente-online`, origem `cliente`).
  - No quadro e no site, o status `em_entrega` aparece como "Saiu para entrega" na Entrega e como "Pronto: retire na loja" na Retirada.
- **Limites do pedido**
  - 30 unidades por item, 40 itens, observação de 140 letras.
  - Nome com até 60 letras. Celular brasileiro com DDD: 10 ou 11 dígitos.
  - Endereço: CEP de 8 dígitos; rua, bairro e cidade com até 80; número até 10; complemento até 60; referência até 100.
- **Limites de frequência:** 5 pedidos por celular por hora, 60 por hora na loja, 10 por hora por IP (quando o cabeçalho vier).
- **Aberto ou fechado:** a nuvem só aceita pedido com `now() < aceita_ate`. O caixa calcula `aceita_ate = min(agora + 3 min, fim do horário de hoje do balcão)` a cada 60 s. Fica `null` com a loja online desligada, o caixa fechado ou o balcão fechado agora.
- **Ritmo do caixa:**
  - Publica ao ligar, a cada mudança (espera de 5 s) e a cada 5 min.
  - Puxa os pedidos a cada 10 s.
  - Limpa os dados pessoais ao ligar e a cada 24 h: nome, celular, endereço e troco de pedidos finalizados, cancelados ou recusados há mais de 30 dias. Guarda antes `celular_resumo = sha256(sal_da_loja || celular)`.
- **Preço:**
  - A nuvem confere o `precoVisto` de cada item contra o preço unitário publicado, e o pedido mínimo pela soma desses preços.
  - O caixa recalcula ao puxar e só recusa se ficou mais caro, como no QR.
- **Taxa de entrega:** haversine do pino da loja até o ponto do cliente, aplicando o `EntregaConfig` já salvo (`faixa` ou `fixa_km`). Acima de `raioKm`, recusa com "Fora da área de entrega".
- **Status:**
  - Na nuvem: `novo | recebido | em_preparo | em_entrega | finalizado | cancelado | recusado`.
  - Entrega e Retirada usam `preparo: true, entrega: true` por padrão.
- **Segurança e dados**
  - O público nunca lê tabela direto.
  - `status_pedido` devolve número, status, tipo, itens resumidos, total, forma de pagamento e troco, nunca o endereço.
  - O código de acompanhamento tem 16 bytes aleatórios (hex).
  - A `service_role` nunca sai do processo principal. As chaves vão em `<userData>/nuvem.json`, criptografadas com `safeStorage`.
  - O caixa nunca manda dados pessoais para serviços de terceiros. O site do cliente usa ViaCEP e Nominatim pelo navegador do próprio cliente.
- **Sem migração do SQLite**, que continua na v9. No Supabase, só a `0009` nova, que só acrescenta e não toca 0001–0008.
- **Repositório:** arquivos em LF. Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca push nem merge.

## Pontos de atenção na revisão
1. **Pedido chega à nuvem e o caixa fecha antes de puxar.** Ao puxar com o caixa fechado, o pedido vira `recusado` com "A loja fechou antes de aceitar o pedido". Nunca abre comanda. Testado na Tarefa 3.
2. **Mesmo pedido puxado duas vezes** (rede caiu depois de abrir a comanda e antes de marcar `recebido`): abre uma comanda só, pelo `jaExecutado` com o id da nuvem. Testado na Tarefa 3.
3. **Alguém chama `fazer_pedido` direto, com preço inventado, item fora do ar, quantidade 999 ou fora do raio:** é recusado no banco. Testado na Tarefa 2 com PGlite.
4. **Sem internet:** os laços não travam o caixa nem jogam erro na tela de venda. A aba mostra "Sem internet: os pedidos esperam na nuvem". Testado na Tarefa 4.
5. **Um cliente tenta ver o pedido de outro pelo número curto:** não consegue. Só o código de 16 bytes abre o status. Testado na Tarefa 2.

---

### Task 1: core — Entrega/Retirada, taxa, `aceita_ate` e cardápio online

**Arquivos:**
- Criar: `packages/core/src/lojaOnline/entrega.ts`, `aberto.ts`, `pedidoOnline.ts`, `index.ts` e testes `*.test.ts` na mesma pasta
- Alterar:
  - `packages/core/src/comanda/tipos.ts`: o `comanda_aberta` ganha `online?`
  - `packages/core/src/comanda/pedidos.ts`: `FluxoPedidos` ganha `entrega` e `retirada`, o padrão fica `{preparo:true, entrega:true}` nos dois, e entram os rótulos
  - `packages/core/src/comanda/cliente.ts`: `CLIENTE_ONLINE`
  - os tipos de venda em `relatorios/vendas.ts` (`'entrega' | 'retirada'`)
  - `packages/core/src/index.ts`

**Interfaces que produz:**
```ts
type TipoOnline = 'entrega' | 'retirada';
type FormaPrevista = 'dinheiro' | 'cartao' | 'pix';
interface EnderecoOnline { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string; lat: number; lng: number }
interface DadosOnline { tipo: TipoOnline; pedidoNuvemId: string; numero: number; telefone: string; endereco: EnderecoOnline | null;
  pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null }; taxaCentavos: number; de: string }
// comanda_aberta: { ...; online?: DadosOnline }
const CLIENTE_ONLINE: { id: 'cliente-online'; nome: 'Cliente (online)' };
function distanciaKm(a: {lat:number;lng:number}, b: {lat:number;lng:number}): number;            // haversine, R = 6371
function taxaDeEntrega(c: EntregaConfig, ponto: {lat:number;lng:number}): { taxaCentavos: number } | { fora: true }; // pino null → { fora: true }
function aceitaAte(p: { ligada: boolean; caixaAberto: boolean; horario: HorarioBalcao; agora: string; fuso: string }): string | null;
function tipoDeVenda(c: ComandaAberta): 'mesa' | 'comanda' | 'balcao' | 'entrega' | 'retirada';
function rotuloDoStatus(tipo: TipoVenda, s: StatusPedido): string;  // em_entrega: 'Saiu para entrega' | 'Pronto: retire na loja' | o de hoje
function validarPedidoOnline(p: unknown): PedidoOnlineNuvem;        // confere formato e limites; ErroComando('Pedido inválido')
interface PedidoOnlineNuvem { id: string; numero: number; criadoEm: string; tipo: TipoOnline; nome: string; telefone: string;
  endereco: EnderecoOnline | null; pagamento: DadosOnline['pagamento']; taxaCentavos: number; de: string;
  itens: ItemPedidoCliente[] /* o mesmo formato do QR, com precoVistoCentavos */; totalVistoCentavos: number }
```
- [ ] **Passo 1: testes que falham**
  - `distanciaKm` de (-23.55,-46.63) a (-23.56,-46.64) fica entre 1,4 e 1,6 km.
  - `taxaDeEntrega`, modo `faixa` com faixas `[{ateKm:2,taxa:500},{ateKm:5,taxa:900}]` e raio 5:
    - a 1 km dá 500;
    - a 3 km dá 900;
    - a 6 km dá `{fora:true}`;
    - sem pino dá `{fora:true}`.
  - `taxaDeEntrega`, modo `fixa_km` com fixa 300 e 150 por km, a 2,4 km dá 300+round(2,4×150) = 660.
  - `aceitaAte`:
    - às 20:00 com horário até 22:00 dá agora + 3 min;
    - às 21:58 dá 22:00;
    - com o caixa fechado, a loja online desligada ou fora do horário dá `null`;
    - com `dia_todo` dá agora + 3 min.
  - `FLUXO_PADRAO.entrega` e `.retirada` são `{preparo:true, entrega:true}`. `normalizarFluxo` de um fluxo antigo, sem as chaves, preenche o padrão.
  - `rotuloDoStatus('retirada','em_entrega')` é 'Pronto: retire na loja'. `rotuloDoStatus('entrega','em_entrega')` é 'Saiu para entrega'.
  - `tipoDeVenda` de uma comanda com `online.tipo='entrega'` é 'entrega'.
  - `validarPedidoOnline` recusa:
    - 31 unidades;
    - 41 itens;
    - celular com 9 dígitos;
    - CEP com 7;
    - entrega sem endereço;
    - troco menor que o total;
    - textos acima dos limites.
  - `validarPedidoOnline` aceita retirada com `endereco:null`.
- [ ] **Passo 2:** `pnpm vitest run packages/core/src/lojaOnline packages/core/src/comanda`. Esperado: FALHA.
- [ ] **Passo 3:** implementar. Os demais lugares que fazem `switch` no tipo de venda passam a tratar os dois tipos novos; o typecheck acusa cada um.
- [ ] **Passo 4:** `pnpm test` e `pnpm typecheck`. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(core): Entrega e Retirada, taxa por distância e aceita_ate da loja online`.

### Task 2: Supabase — `0009_loja_online.sql` testada com PGlite

**Arquivos:**
- Criar:
  - `supabase/migrations/0009_loja_online.sql`
  - `supabase/test/loja-online.test.ts`, com um `preparar.ts` que cria o que o Supabase já tem: os papéis `anon`, `authenticated` e `service_role`, um schema `storage` mínimo com `buckets` e `objects`, e a função `current_setting('request.headers')` com valor configurável no teste.
- Alterar: `package.json` da raiz (devDependency `@electric-sql/pglite`) e `vitest.config.ts`, se precisar incluir a pasta.

**Interfaces (SQL):**
```sql
-- tabelas (RLS ligada, nenhuma policy para anon/authenticated; service_role ignora RLS)
loja_online(loja_id text pk, aceita_ate timestamptz, publicado_em timestamptz, sal text not null)
cardapio_publicado(loja_id text pk, versao text, dados jsonb not null, publicado_em timestamptz)
  -- dados: { loja:{nome,endereco}, cardapio: CardapioPublico, precos: {produtoId: centavos}, esgotados: [ids],
  --          pedidoMinimoCentavos, entrega: EntregaConfig, retirada: boolean, tema: TemaPublico|null, horarioTexto: string }
pedidos_online(id uuid pk, loja_id, numero int, codigo text unique, criado_em, tipo, nome, telefone, celular_resumo, endereco jsonb,
  pagamento jsonb, taxa_centavos, itens jsonb, total_visto_centavos, de text, status text, motivo text, ip text, atualizado_em)
visitas_online(loja_id, dia date, visitante text, de text, primary key (loja_id, dia, visitante))
-- funções públicas (security definer, search_path fixo, grant execute to anon):
cardapio_online(p_loja text) returns jsonb                    -- dados publicados + aberto (now() < aceita_ate)
fazer_pedido(p_loja text, p jsonb) returns jsonb              -- { numero, codigo } ou raise com a mensagem para o cliente
status_pedido(p_codigo text) returns jsonb                    -- sem endereço/telefone
contar_visita(p_loja text, p_visitante text, p_de text) returns void
-- bucket público 'fotos-loja' (insert em storage.buckets) + policy de leitura pública
```
- [ ] **Passo 1: testes que falham** (PGlite; carregam `preparar.ts` e a 0009; o papel muda com `set role anon`)
  - Como `anon`, `select` direto em `pedidos_online`, `loja_online` e `cardapio_publicado` dá 0 linhas ou erro de permissão. `insert` e `update` falham.
  - `cardapio_online('origem')` devolve os dados publicados e `aberto:false` quando `aceita_ate` é nulo ou já passou.
  - `fazer_pedido` recusa com mensagem:
    - loja fechada: "Loja fechada agora";
    - item fora do publicado ou esgotado: "Um item não está mais disponível";
    - `precoVisto` diferente: "O preço de um item mudou";
    - 31 unidades: "Pedido inválido";
    - abaixo do mínimo: "Pedido mínimo R$ X,XX";
    - fora do raio: "Fora da área de entrega";
    - 6º pedido do mesmo celular na hora: "Muitos pedidos deste celular. Tente mais tarde";
    - 11º do mesmo IP (cabeçalho `x-forwarded-for` configurado no teste): o mesmo texto com "desta conexão".
  - `fazer_pedido` válido devolve `numero` (sequencial por loja, começando em 1) e `codigo` com 32 hex. Grava a `taxa_centavos` calculada no banco, que confere com `taxaDeEntrega` do core para os mesmos números dos testes da Tarefa 1, e o status `novo`.
  - `status_pedido` com o código certo devolve o status e **não** tem `telefone`, `endereco` nem `nome`. Com o código errado ou só o número, devolve `null`.
  - `contar_visita` repetido no mesmo dia e com o mesmo visitante conta 1.
- [ ] **Passo 2:** `pnpm vitest run supabase/test`. Esperado: FALHA.
- [ ] **Passo 3:** escrever a 0009.
  - Haversine em plpgsql, com as faixas e o raio lidos de `dados->'entrega'`.
  - Mensagens literais como acima.
  - Todas as funções com `set search_path = public, pg_temp`. Comentários em português.
- [ ] **Passo 4:** `pnpm vitest run supabase/test` e `pnpm test`. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(supabase): 0009 loja online com funções públicas seguras`.

### Task 3: db — receber o pedido online, cancelar, ler desempenho

**Arquivos:**
- Criar: `packages/db/src/pedidoOnline.ts` e `packages/db/test/pedidoOnline.test.ts`
- Alterar:
  - `packages/db/src/pedidoCliente.ts`: extrair o miolo comum de lançar e validar itens, sem mudar o comportamento do QR;
  - `packages/db/src/relatorios.ts`: o nome `cliente-online` vira "Cliente (online)", e a porta "Loja online" soma as comandas com `online`;
  - `packages/db/src/index.ts`.

**Interfaces que produz:**
```ts
type ResultadoPuxado = { aceito: true; comandaId: string; numeroCozinha: number | null; jaExecutado: boolean }
                     | { aceito: false; motivo: string };
function receberPedidoOnline(db: SqlDriver, p: PedidoOnlineNuvem, ctx: Contexto): ResultadoPuxado;
  // caixa fechado → { aceito:false, motivo:'A loja fechou antes de aceitar o pedido' } (nada gravado)
  // item inválido/esgotado/mais caro → { aceito:false, motivo: a mensagem do QR }
  // senão: abre comanda (online: DadosOnline, nome), lança itens (autor CLIENTE_ONLINE) + item "Taxa de entrega" (sem estoque, fora da cozinha)
  //        se taxaCentavos > 0; idempotente por `online:${p.id}`
function pedidosOnlineDaLoja(db: SqlDriver, lojaId: string, desde: string): { comandaId; pedidoNuvemId; numero; criadoEm; nome; tipo; totalCentavos; status: StatusPedido | 'cancelado' }[];
function desempenhoOnline(db: SqlDriver, lojaId: string, periodo: { de: string; ate: string }): { pedidos: number; faturamentoCentavos: number; ticketMedioCentavos: number; porDia: {dia: string; centavos: number}[]; maisVendidos: {nome: string; quantidade: number}[]; clientesQueVoltaram: number };
function statusParaNuvem(db: SqlDriver, lojaId: string, desde: string): { pedidoNuvemId: string; status: 'em_preparo' | 'em_entrega' | 'finalizado' | 'cancelado' }[]; // o status atual de cada comanda online
```
- [ ] **Passo 1: testes que falham**
  - Pedido válido de Entrega abre uma comanda com `online.tipo='entrega'`. Os itens vão para a cozinha (`numeroCozinha` ≠ null), e a "Taxa de entrega" de 900 entra no total, mas não no pedido da cozinha.
  - O mesmo pedido de novo devolve `jaExecutado:true` e uma comanda só.
  - Com o caixa fechado, devolve `{aceito:false, motivo:'A loja fechou antes de aceitar o pedido'}` e não grava nenhum evento.
  - Um item que ficou mais caro é recusado com a mensagem do QR. Um que ficou mais barato é aceito pelo preço novo.
  - `statusParaNuvem` reflete `mudar_status_pedido`, e a comanda cancelada sai `cancelado`.
  - `desempenhoOnline` conta só as comandas online. Ticket médio = faturamento ÷ pedidos, e com 0 pedidos dá 0. "Clientes que voltaram" conta os celulares com 2 pedidos ou mais.
  - Nos relatórios, a porta "Loja online" soma o pedido online e o autor aparece "Cliente (online)".
  - Os testes do QR que já existem continuam passando.
- [ ] **Passo 2:** `pnpm vitest run packages/db`. Esperado: FALHA.
- [ ] **Passo 3:** implementar seguindo `receberPedidoCliente`.
- [ ] **Passo 4:** `pnpm test` e `pnpm typecheck`. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(db): pedido online vira comanda de Entrega ou Retirada`.

### Task 4: caixa (main) — ligação com a nuvem, publicar, batimento, puxar, status, limpeza

**Arquivos:**
- Criar:
  - `apps/caixa/src/main/nuvem/credenciais.ts`: `nuvem.json` com `safeStorage`;
  - `apps/caixa/src/main/nuvem/remoto.ts`: a interface `RemotoLoja` e a implementação com supabase-js;
  - `apps/caixa/src/main/nuvem/lojaOnline.ts`: os laços;
  - `apps/caixa/src/main/nuvem/publicar.ts`: monta o jsonb;
  - testes em `apps/caixa/test/nuvem-*.test.ts` com um `RemotoLoja` falso.
- Alterar:
  - `apps/caixa/src/main/index.ts`: liga os laços, e no fechar caixa faz puxar e depois grava `aceita_ate = null`;
  - `apps/caixa/src/main/api.ts` e `apps/caixa/src/shared/api.ts`: métodos novos e canais;
  - `apps/caixa/src/main/sql0009.ts`: lê o texto da migração para o "Copiar o SQL", importado como string no build.

**Interfaces:**
```ts
interface CredenciaisNuvem { url: string; anon: string; servico: string }
function lerCredenciaisNuvem(pasta: string, cripto: { decifrar(b: Buffer): string }): CredenciaisNuvem | null;
function salvarCredenciaisNuvem(pasta: string, c: CredenciaisNuvem, cripto: { cifrar(s: string): Buffer }): void; // valida url https://*.supabase.co e chaves não vazias
interface RemotoLoja {
  publicar(lojaId: string, versao: string, dados: unknown): Promise<void>;
  enviarFoto(produtoId: string, jpg: Buffer, hash: string): Promise<string>;      // url pública; pula se o hash já foi enviado
  batimento(lojaId: string, aceitaAte: string | null): Promise<void>;
  pedidosNovos(lojaId: string): Promise<unknown[]>;
  marcar(id: string, status: string, motivo?: string): Promise<void>;
  limparPessoais(lojaId: string, antesDe: string): Promise<number>;
  visitas(lojaId: string, de: string, ate: string): Promise<{ total: number; porOrigem: { de: string; visitas: number }[] }>;
  conferir(): Promise<'ok' | 'sem_tabelas' | 'chave_invalida' | 'sem_internet'>;
}
function iniciarLojaOnline(o: { db; lojaId; remoto: () => RemotoLoja | null; relogio?; avisarPedido(p: {numero; tipo; bairro: string | null}): void; imprimirVia(comandaId: string): void }): { publicarJa(): void; puxarJa(): Promise<void>; estado(): EstadoNuvem; parar(): void };
type EstadoNuvem = { conectado: boolean; publicadoEm: string | null; ultimoPedidoEm: string | null; erro: null | 'sem_internet' | 'sem_tabelas' | 'chave_invalida' };
// API (window.api): nuvemEstado(), conectarNuvem(c, gerentePin), sqlDaLojaOnline(): string, prepararSite(pasta, gerentePin) (escreve config.json + copia out/cardapio-online), definirEnderecoSite(url, gerentePin), visitasOnline(periodo), desempenhoOnline(periodo), pedidosOnline()
```
- [ ] **Passo 1: testes que falham** (relógio falso e `RemotoLoja` falso)
  - Publica ao iniciar. Uma mudança chama `publicarJa`, e duas mudanças dentro de 5 s dão uma publicação só. Publica de novo a cada 5 min.
  - O jsonb publicado:
    - tem só os produtos com `noOnline`;
    - segue o `mostrarEsgotados` do online;
    - tem os preços unitários com promoção;
    - tem `entrega` e `pedidoMinimoCentavos`;
    - **não** tem custo, estoque, Wi-Fi nem tokens das mesas.
  - O batimento a cada 60 s manda `aceitaAte` com a loja ligada e o caixa aberto, e `null` com o caixa fechado.
  - Puxar a cada 10 s:
    - um pedido válido chama `receberPedidoOnline` e depois `marcar(id,'recebido')`, mais `avisarPedido` e `imprimirVia` (só na entrega);
    - um pedido recusado chama `marcar(id,'recusado',motivo)`;
    - um pedido com formato inválido também vira `recusado` com "Pedido inválido".
  - O status muda no quadro, e o próximo ciclo chama `marcar(id,'em_preparo')` uma vez só (lembra o último enviado).
  - Sem internet (o remoto lança erro):
    - os laços não lançam para fora;
    - `estado().erro` é `'sem_internet'`;
    - volta a funcionar sozinho no ciclo seguinte.
  - `limparPessoais` roda ao iniciar e a cada 24 h, com `antesDe` = agora − 30 dias.
  - Credenciais:
    - `salvarCredenciaisNuvem` recusa uma url que não seja `https://<algo>.supabase.co`;
    - o arquivo gravado não contém a chave em texto puro;
    - nada chega ao renderer: `nuvemEstado` não tem as chaves.
  - `conectarNuvem` e `prepararSite` pedem o gerente.
- [ ] **Passo 2:** `pnpm vitest run apps/caixa/test/nuvem`. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
  - O `RemotoLoja` real usa `createClient(url, servico)`.
  - Os pedidos novos são `select ... where status='novo' order by numero`.
  - O fechar caixa chama `puxarJa()` e depois o batimento com `null`.
- [ ] **Passo 4:** `pnpm test` e `pnpm typecheck`. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(caixa): loja online publica, puxa pedidos e devolve o status`.

### Task 5: Pedidos & Delivery, via do entregador, aviso e PDV

**Arquivos:**
- Alterar:
  - `packages/impressao/src/layouts.ts`, `fila.ts` e `index.ts`: layout `montarViaEntrega` e payload `via_entrega`;
  - `apps/caixa/src/renderer/src/telas/pedidos/*`: os tipos Entrega e Retirada nas abas, nos rótulos e na etiqueta Online; os dois tipos novos no Configurar; "Reimprimir via" no Detalhe; o `rotuloDoStatus`;
  - `casca/AvisoPedidoQr.tsx`: o aviso "Pedido online N · Entrega · <bairro>";
  - o PDV, para já sugerir a forma prevista ao pagar uma comanda online;
  - `apps/caixa/src/main/api.ts`: `reimprimirVia(comandaId)`.
- Testes: os do impressao e do renderer de pedidos que já existem, e mais os abaixo.

**Interfaces:**
```ts
interface ViaEntrega { numero: number; nome: string; telefone: string; endereco: EnderecoOnline; itens: { quantidade: number; nome: string; totalCentavos: number }[];
  taxaCentavos: number; totalCentavos: number; pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null }; logo?: Imagem1Bit }
function montarViaEntrega(v: ViaEntrega, largura: Largura): Uint8Array; // "ENTREGA · Pedido N", ..., "Levar troco para R$ X (troco R$ Y)", CODE128 do número
```
- [ ] **Passo 1: testes que falham**
  - A via sai com `ENTREGA · Pedido 12`, o celular formatado `(11) 91234-5678`, o endereço em linhas e "Levar troco para R$ 100,00 (troco R$ 23,50)". Sem troco, sai "Pagamento: Cartão na entrega". Tem o código de barras `000012`.
  - Na fila, `via_entrega` usa o logo do cupom quando houver, como a conferência.
  - O quadro mostra `Entrega · Ana` e `Retirada · João` com a etiqueta `Online`. Em `em_entrega` aparecem "Saiu para entrega" e "Pronto: retire na loja".
  - Configurar mostra Entrega e Retirada com os interruptores. Salvar pede o gerente, como hoje.
  - Ao pagar uma comanda online com `pagamento.forma='pix'`, o PDV abre com Pix selecionado.
- [ ] **Passo 2:** rodar os testes. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** `pnpm test` e `pnpm typecheck`. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat: Entrega e Retirada no quadro, via do entregador e forma prevista no PDV`.

### Task 6: aba Loja online de verdade e Conectar à nuvem

**Arquivos:**
- Alterar: `apps/caixa/src/renderer/src/telas/minhaLoja/AbaLojaOnline.tsx`
- Criar: `ConectarNuvem.tsx`, `DesempenhoOnline.tsx`, `PedidosOnline.tsx` e o teste `lojaOnline.test.tsx`, em `telas/minhaLoja/`

**Interfaces:**
- Usa a API da Tarefa 4 e `pedidosOnline`/`desempenhoOnline` da Tarefa 3 pela API.

**Tela:**
- **Topo:**
  - Antes de conectar, aparece "Conecte à nuvem para pôr a loja no ar" com o botão **Conectar à nuvem**.
  - Conectada e com o endereço do site, aparecem o QR (o `gerarQr` que já existe) e o link, com **Copiar link**, **Baixar QR** e **Mandar no WhatsApp** (`https://wa.me/?text=` com o link, sem número).
  - O interruptor **Ligar loja online** fica desabilitado até conectar.
- **Estado:** "Conectado · cardápio publicado às HH:MM · último pedido às HH:MM", ou um destes:
  - "Sem internet: os pedidos esperam na nuvem";
  - "Falta preparar o banco (passo 3)";
  - "Chave inválida: confira o passo 2".
- **Conectar à nuvem**, um modal em 4 passos, com os textos da especificação:
  1. Links para criar a conta e o projeto no Supabase.
  2. Campos Project URL, anon key e service_role key (tipo senha). Salvar pede o gerente.
  3. O SQL num bloco só de leitura, com **Copiar o SQL**, e o botão **Conferir**, que chama `conferir`.
  4. **Escolher pasta e preparar o site**, que pede o gerente. Depois vêm as instruções do Cloudflare Pages ("Upload assets") e o campo "Endereço do site" (`https://*.pages.dev` ou qualquer `https://`), salvo com o gerente.
- **Desempenho online:** os 6 cartões com dados reais: visitas e origem vêm de `visitasOnline`, o resto de `desempenhoOnline`. O gráfico por dia e os períodos são os que a tela já tem.
- **Listas:**
  - Mais vendidos online: real.
  - De onde vieram: real.
  - Vistos, mas não comprados: continua com o vazio do print e o selo "em breve".
- **Pedidos online:** número, hora, cliente, tipo, total e status. Clicar abre Pedidos & Delivery no pedido.

- [ ] **Passo 1: testes que falham** (`window.api` falso)
  - Sem conexão, o interruptor fica desabilitado e o botão Conectar aparece.
  - Conectada, o link aparece, e Copiar chama o clipboard com o link.
  - O passo 2 com uma url inválida mostra o erro da API.
  - Os cartões mostram "R$ 45,00" de ticket médio para 2 pedidos que somam R$ 90,00, e uma conversão de 10% para 2 pedidos em 20 visitas.
  - Em "Pedidos online", clicar navega para Pedidos com o id.
- [ ] **Passo 2:** `pnpm vitest run apps/caixa/src/renderer/src/telas/minhaLoja`. Esperado: FALHA.
- [ ] **Passo 3:** implementar. Só variáveis CSS do tema.
- [ ] **Passo 4:** `pnpm test` e `pnpm typecheck`. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(caixa): aba Loja online conectada à nuvem com desempenho real`.

### Task 7: o site do cliente (`apps/cardapio` em modo online)

**Arquivos:**
- Criar:
  - `apps/cardapio/src/online/apiOnline.ts`: o adaptador das funções do Supabase por `fetch`, em `POST {url}/rest/v1/rpc/<função>` com os cabeçalhos `apikey` e `Authorization: Bearer <anon>`, sem supabase-js no bundle;
  - `apps/cardapio/src/online/Finalizar.tsx`, `Endereco.tsx` (CEP pelo ViaCEP, Nominatim e um mini mapa Leaflet com pino arrastável) e `AcompanharOnline.tsx`;
  - os testes em `apps/cardapio/test/online-*.test.tsx`.
- Alterar:
  - `apps/cardapio/src/main.tsx` e `App.tsx`: o modo vem de `import.meta.env.MODE === 'online'`, que lê o `config.json` ao lado do `index.html`;
  - `apps/cardapio/vite.config.ts`: no modo `online`, `base: './'` e `outDir: 'dist-online'`;
  - `apps/cardapio/package.json`: script `build:online`;
  - `apps/caixa/package.json`: o build também roda `pnpm --filter cardapio build:online` e copia para `out/cardapio-online`, que é o que `prepararSite` copia.

**Comportamento:** o descrito na especificação, seção "O site do cliente". Pontos a fixar:
- O topo mostra "Aberto agora · fecha às HH:MM" ou "Loja fechada agora", com o `horarioTexto` publicado. Fechado, a sacola fica desabilitada com "Loja fechada agora".
- **Finalizar:**
  - Retirar ou Receber; Receber só aparece se `entrega.taxaDefinida`.
  - Nome e Celular, com máscara `(11) 91234-5678`.
  - Endereço: o CEP preenche os campos e o Nominatim acha o ponto. Se falhar, aparece o mapa com "Arraste o pino até a sua casa".
  - A taxa mostrada vem do `taxaDeEntrega` do core, e o banco confere de novo.
  - Pagamento Dinheiro, Cartão ou Pix, com "Precisa de troco para quanto?".
  - A linha "Usamos seus dados só para entregar este pedido".
- **Erros do banco:** aparecem na tela com a mensagem que o banco mandou. "O preço de um item mudou" busca o cardápio de novo, como o QR já faz.
- **Acompanhar:** a URL `#p=<codigo>` faz a consulta a cada 10 s e mostra os passos com os rótulos da Tarefa 1. "Recusado" aparece como "A loja não conseguiu aceitar: <motivo>".
- **Visita:** `contar_visita` ao abrir, com o id aleatório no `localStorage` e `?de=` (padrão "direto").
- **Tema:** `aplicarVariaveis` com o tema publicado. Os logos vêm por URL pública no publicado.

- [ ] **Passo 1: testes que falham** (`fetch` falso)
  - O modo online chama `rpc/cardapio_online` com os cabeçalhos certos.
  - Com `aberto:false`, aparece "Loja fechada agora" e o botão de pedir fica desabilitado.
  - O Finalizar sem nome ou com celular inválido não envia e mostra o erro no campo.
  - Na entrega fora do raio aparece "Fora da área de entrega" e o botão fica desabilitado.
  - O envio manda `tipo`, `endereco` com lat e lng, `pagamento` e os itens com `precoVistoCentavos`. A resposta `{numero:7,codigo}` leva a `#p=<codigo>` e mostra "Pedido 7 recebido".
  - O erro "O preço de um item mudou" busca o cardápio de novo e ajusta a sacola.
  - A visita é contada uma vez por dia, e `?de=instagram` envia 'instagram'.
  - O modo da loja (Wi-Fi), os testes que já existem, continua igual.
- [ ] **Passo 2:** `pnpm vitest run apps/cardapio`. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** `pnpm test`, `pnpm typecheck` e `pnpm -r build`. Esperado: PASSA, e `apps/caixa/out/cardapio-online/index.html` existe.
- [ ] **Passo 5:** commit `feat(cardapio): site da loja online com entrega, retirada e acompanhamento`.

### Task 8: DECISOES e guia do dono

**Arquivos:**
- Alterar: `docs/DECISOES.md`, nova seção "## Loja online"
- Criar: `docs/guia-loja-online.md`, o passo a passo do dono em linguagem simples: criar a conta no Supabase, colar as chaves, colar o SQL, preparar e subir o site no Cloudflare Pages, pôr o link no Instagram e no WhatsApp, e o que fazer quando aparece "Atualize o site".

- [ ] **Passo 1:** escrever as duas peças.
  - Na DECISOES: as escolhas do dono, as decisões da especificação, as decisões tomadas durante a construção (o ledger), o que fica para depois e "Falta testar de verdade":
    - um projeto Supabase real;
    - o envio ao Cloudflare;
    - um pedido feito de um celular fora da loja;
    - a via do entregador na impressora.
- [ ] **Passo 2:** commit `docs: Loja online nas decisões e guia do dono`.
