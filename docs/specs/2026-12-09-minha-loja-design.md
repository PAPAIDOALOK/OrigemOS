# Minha loja: balcão e mesas pelo QR (design, 09/12/2026)

O dono pediu a Minha loja em 09/12, depois dos Relatórios.

**Escolhas do dono:**
- **"Balcão agora, online depois":** as telas são iguais às do 360giro. O QR funciona já, pelo Wi-Fi da loja. A Loja online fica pronta na tela, mas só liga quando o Origem estiver na internet, numa etapa futura.
- **"Balcão e mesa":** o QR do balcão gera um pedido de retirada, pago no caixa. Cada mesa tem o próprio QR, e o pedido feito por ele cai direto na conta da mesa.

**Fontes:**
- `programa origem cardapio/Minha Loja.PNG`: aba Balcão.
- `loja.360giro.com.br_products_aba=online.png`: aba Loja online e o modal de pedido mínimo.
- `loja.360giro.com.br_products_aba=categorias.png`: aba Categorias.
- `loja.360giro.com.br_loja-online_taxa-e-area.png`: Taxa e área de entrega.
- `docs/pesquisa/360giro.md:71`.

Os textos são literais dos prints, a paleta é a do Origem e não há print da Galeria.

## Por quê
O cliente aponta a câmera, vê o cardápio com fotos e preços e pede sem esperar o garçom ou a fila do caixa. Para o bar, isso significa:
- mais pedidos nos horários cheios;
- menos erro de anotação;
- o garçom livre para levar e cobrar.

O dono também quer ver quantos pedidos chegam pelo QR.

## Objetivos
- **Aba Balcão** como no print: o QR com o cartaz, o horário do balcão, o desempenho e mais o catálogo do balcão (o que aparece no cardápio).
- **QR de cada mesa:** o pedido cai na comanda da mesa e vai para a cozinha como os outros.
- **Cardápio no celular** (página nova, sem instalar nada), com as cores do Origem:
  - departamentos e categorias, foto, preço (com promoção) e esgotado;
  - sacola e enviar;
  - acompanhar o pedido do balcão.
- **Abas Categorias e Galeria de imagens.**
- **Aba Loja online e tela Taxa e área de entrega:** iguais aos prints, gravam as configurações, mas "Ativar loja online" ainda não põe nada no ar.

## Fora desta etapa (anti-objetivos)
- **Nada na internet:** sem Supabase, sem site publicado, sem link para fora do Wi-Fi.
- **Sem pagamento no celular.** O pedido do balcão é pago no caixa, na retirada. O da mesa vai para a conta da mesa.
- **Sem preço online diferente**, sem entrega de verdade e sem taxa cobrada.
- **Sem imagem por IA** (vem com o catálogo, em [[pedido-temas-e-dono-do-software]]).
- **Falhas que contariam como fracasso, mesmo com tudo funcionando:**
  - um cliente do Wi-Fi conseguir ver ou mexer em algo do caixa (comandas de outros, operadores, valores);
  - um pedido entrar sem ir para a cozinha;
  - o garçom não ver o pedido da mesa.

## Como o celular chega no Origem
- **Servidor:** o caixa já tem o servidor da loja no Wi-Fi (`main/servidor.ts`, porta 5000, HTTP), que serve o app do garçom. O cardápio é **um app novo, `apps/cardapio`** (Vite + React, como o garçom), servido pelo mesmo servidor em `/cardapio/`.
- **API do cliente:** é separada, em `/api/cliente/*`. Ela nunca usa as rotas, as sessões nem os dados da equipe.
- **Endereço:** o QR aponta para `http://<ip da rede>:<porta>/cardapio/` (balcão) ou `.../cardapio/?m=<token da mesa>` (mesa).
- **Wi-Fi:**
  - O cliente precisa estar no Wi-Fi da loja. Por isso o cartaz impresso tem **dois QRs**: o primeiro, "1. Conecte no Wi-Fi", com o padrão `WIFI:T:WPA;S:<rede>;P:<senha>;;`; o segundo, "2. Peça aqui", com o cardápio.
  - O nome e a senha do Wi-Fi são digitados pelo dono em Personalizar. Sem esses dados, o cartaz sai só com o QR do cardápio.
- **IP que muda:** se o IP do caixa mudar, os QRs impressos param de abrir. A aba Balcão guarda o último endereço impresso e, quando ele difere do atual, mostra: "O endereço do caixa mudou. Imprima o cartaz e os QRs das mesas de novo." O DECISOES deve recomendar fixar o IP do caixa no roteador.

## Abas (pílulas, iguais ao print)
A ordem é `Balcão` · `Loja online` · `Categorias` · `Galeria de imagens`. No canto fica o interruptor `Ativar loja online`.

A aba Loja online só aparece depois que o interruptor é ligado, como no 360giro. Ao ligar, abre o aviso: "A loja online precisa do Origem na internet. Deixe tudo pronto aqui; ela entra no ar na próxima etapa." A escolha fica gravada.

No menu lateral, o subtítulo de Minha loja é "N no balcão": quantos pedidos do QR do balcão estão abertos agora.

### 1. Balcão (igual ao print)
**Bloco "SEU QR DO BALCÃO":**
- Título "Mostre este QR e o cliente pede do celular" e o texto do print, com "na hora" no lugar de "com a loja online ligada ou não".
- O endereço, com `copiar` e `abrir`.
- O status: "Balcão aberto · hoje HH às HH" ou "Balcão fechado agora", seguido de `horário do balcão ›`, que abre o editor de horário.
- Os botões:
  - **`Imprimir o cartaz`:** A4 com a logo do Origem, o título do cartaz, os dois QRs e "Aponte a câmera e peça aqui no balcão".
  - **`WhatsApp`:** abre o aviso "O link só abre no Wi-Fi da loja. Para mandar pelo WhatsApp, ligue a loja online (próxima etapa)."
  - **`Baixar`:** salva o cartaz em PNG.
  - **`Personalizar`:** título e subtítulo do cartaz, nome e senha do Wi-Fi.
- À direita, a prévia do cartaz.

**Horário do balcão:**
- Por dia da semana: fechado, aberto o dia todo, ou das HH:MM às HH:MM (pode virar a noite), no fuso da loja.
- Fora do horário, o cardápio abre com "Balcão fechado agora" e não deixa pedir.
- O horário vale só para o QR do balcão. O QR da mesa segue o caixa aberto.

**"QR das mesas":** bloco novo, abaixo do QR do balcão.
- A lista das mesas cadastradas, cada uma com o seu QR, e os botões `Imprimir os QRs das mesas` (folha A4 com 6 por página, "Mesa N · Aponte a câmera e peça") e `Trocar os QRs`.
- `Trocar os QRs` pede o gerente: gera tokens novos e invalida os impressos.

**"Desempenho do balcão"** ("quem escaneou o cartaz e pediu"):
- Seletor de período: reusa o `SeletorPeriodo` dos Relatórios, com padrão `Últimos 7 dias`.
- Cards:
  - `PEDIDOS` com "N retirados";
  - `FATURAMENTO` com "nos últimos 7 dias" (ou o nome do período);
  - `TICKET MÉDIO` com "por pedido do cartaz".
- Gráfico de barras por dia.
- Rodapé literal: "Quantas pessoas escanearam o cartaz sem pedir ainda não é contado. Pedido com entrega aparece em Pedidos & Delivery › Loja online."
- Conta só os pedidos do QR do balcão. Os das mesas aparecem num card a mais, `PEDIDOS NAS MESAS`, com quantidade e valor.

**"Catálogo do balcão":** bloco novo, no padrão do "Catálogo da loja online" do print.
- Busca "Buscar por nome ou código de barras...", seletor de categoria, `Ativos (N)` e `Mostrar esgotados`.
- Uma linha por produto ativo: foto, nome, categoria, preço e o interruptor "no cardápio".
- O padrão é "no cardápio" ligado.
- Produtos vendidos por peso nunca aparecem no cardápio, e a linha diz "Vendido por peso: só no caixa".

### 2. Loja online (igual ao print, sem ir ao ar)
- **Topo:**
  - "LOJA ONLINE · ORIGEM PORÇÕES" e "Mande este QR e o cliente recebe em casa", com o texto do print;
  - no lugar do QR, um quadro "Disponível quando a loja online entrar no ar".
- **Cartões de configuração do print:**
  - Cadastrar entregadores: abre Equipe;
  - Mostrar esgotados;
  - Pedido mínimo: o modal do print, com o texto literal, `Fechar` · `Salvar`;
  - Taxa e área de entrega: abre a tela abaixo.
- **Desempenho online:** VISITAS, PEDIDOS, FATURAMENTO ONLINE, TICKET MÉDIO, CONVERSÃO e CLIENTES QUE VOLTARAM, todos em 0 ou `—`, com o gráfico vazio e o rodapé literal.
- **"Mais vendidos online", "Vistos, mas não comprados", "De onde vieram" e "Pedidos online":** os vazios literais do print.
- **"Catálogo da loja online":**
  - "N de N produto(s) · espelho do balcão: tire do ar o que não quer mostrar";
  - os filtros do print e `Agrupar unidade e pacote`;
  - `Criar promoção`, que abre Promoções;
  - o interruptor "no ar" de cada produto, gravado separado do balcão.

**Taxa e área de entrega:** tela igual ao print.
- Quanto o cliente paga: `Por faixa de km` (lista de faixas até X km = R$) ou `Fixa + por km`, e "Mostrar as taxas e o mapa na loja online".
- Raio de entrega: barra e número em km.
- Pino da loja: endereço da loja ou mover o pino.
- Mapa:
  - Leaflet com os mapas do OpenStreetMap, mostrando o pino e o círculo do raio;
  - sem internet, mostra "O mapa precisa de internet".
  - O endereço vira pino pelo serviço de CEP que o caixa já usa, mais o Nominatim. Se não achar, o dono move o pino.
- Rodapé fixo "Tudo salvo" / "Alterações não salvas" com `Voltar` · `Salvar`. Salvar pede o gerente.
- O aviso amarelo do topo aparece enquanto a taxa não foi definida.

### 3. Categorias (igual ao print)
- **"Categorias da loja"** com "N categoria(s), as mesmas em todos os módulos.", a busca "Buscar categoria ou o que entra nela", `Apagar as vazias N`, `+ Departamento` e `+ Categoria`.
- **Lista agrupada:**
  - cada categoria aparece em maiúsculas com o número de produtos e abre a lista deles;
  - os departamentos agrupam as categorias;
  - a categoria sem departamento fica em "Outros departamentos".
- **Operações na categoria:**
  - **Renomear:** muda a categoria de todos os produtos dela, pelo mesmo caminho de salvar produto.
  - **Mover de departamento.**
  - **Apagar:** só se estiver vazia.
- **De onde vêm as categorias:** as dos produtos aparecem sozinhas. As criadas vazias ficam guardadas até ganharem produto ou serem apagadas.
- **No cardápio:** a ordem dos departamentos e das categorias é a ordem desta lista (arrastar para ordenar).

### 4. Galeria de imagens
- Grade dos produtos com a foto ou um quadro com a inicial, mais a busca e o filtro "Sem foto".
- `Enviar foto`, `Trocar` e `Remover` (este pede confirmação).
- Formatos JPG, PNG e WEBP, até 5 MB.
- A foto é reduzida para no máximo 800 px no lado maior e salva em JPG no caixa.
- A mesma foto aparece no cardápio, no Catálogo do balcão e no PDV do caixa (só a miniatura, se já houver lugar para ela; se não houver, fica fora).

## O cardápio no celular (`apps/cardapio`)
**Topo:**
- logo do Origem, "Balcão" ou "Mesa N" e o status (aberto/fechado);
- a busca;
- os departamentos e as categorias em pílulas com rolagem.

**Produto:**
- foto, nome, preço, promoção (riscado e preço novo) e o rótulo do Leve N;
- "Esgotado", quando falta estoque, pela mesma regra do PDV;
- com "Mostrar esgotados" desligado, o esgotado some.

**Escolhas:** produto com escolhas (ficha com escolhas, fabrico na hora, combinar sabores, combo) abre a mesma sequência de escolhas do app do garçom, com as mesmas regras do core.

**Sacola:**
- quantidades, observação por item (até 140 letras) e total;
- no balcão, pede o nome (obrigatório, 1 a 40 letras) e o celular (opcional);
- na mesa, não pede nada.

**Enviar:**
- O preço é recalculado no caixa. O preço que o celular mostra nunca é usado.
- Se algum preço mudou, a resposta mostra "O preço de X mudou: confira a sacola" e nada entra.

**Depois de enviar:**
- **Balcão:** "Pedido N recebido", com o status ao vivo (consulta a cada 5 s): `Recebido` → `Em preparo` → `Pronto: retire no balcão` → `Retirado`, ou `Cancelado`.
  - O pedido em andamento fica lembrado no celular (localStorage) por 12 h.
- **Mesa:** "Pedido enviado para a cozinha. Mesa N".

**Recusas (texto na tela):**
- caixa fechado: "O caixa está fechado agora";
- balcão fora do horário: "Balcão fechado agora";
- QR da mesa trocado: "Este QR não vale mais. Chame o garçom";
- mesa desativada.

## O pedido no caixa
- **Comando de sempre:** o pedido entra pelo mesmo `executarComando` (abrir + lançar), idempotente pelo `comandoId` que o celular gera. É um caminho só, com as mesmas regras de preço, promoção, baixa e cozinha.
- **Autor:**
  - `Origem` ganha `'cliente'`;
  - a pessoa é uma pessoa fixa do sistema, "Cliente (QR)", que não aparece em Equipe e não entra no caixa;
  - nos Relatórios › Garçons e no detalhe da venda aparece "Cliente (QR)".
- **Balcão:**
  - abre uma comanda `balcao` com o nome do cliente e o marcador `qr: 'balcao'` no evento `comanda_aberta`;
  - aparece em Pedidos & Delivery como `Balcão · <nome>` com a etiqueta `QR`;
  - o celular do cliente, quando houver, fica na comanda, visível no detalhe.
  - É paga no caixa quando o cliente retira, pelo PDV como qualquer comanda.
- **Mesa:**
  - se a mesa tem comanda aberta, o pedido é lançado nela; se não tem, abre uma comanda na mesa com `qr: 'mesa'`;
  - o lote vai para a cozinha e o garçom vê na comanda como qualquer lançamento, com "Cliente (QR)" como quem lançou;
  - o garçom e o caixa recebem o aviso "Pedido do QR na Mesa N", pelo WebSocket já usado pelo garçom.
- **Retirado:** um pedido do balcão está retirado quando a comanda é fechada. Nesse momento o status do celular vira `Retirado`.

## Segurança (o cliente do Wi-Fi é anônimo)
- **Rotas:** só `GET /api/cliente/cardapio`, `POST /api/cliente/pedido` e `GET /api/cliente/pedido/:id`, que devolve só o status e os itens daquele pedido, pelo id aleatório que o próprio celular gerou.
- **Nada da equipe:** nenhuma outra rota da equipe aceita o cliente. As respostas nunca trazem custos, estoques em número, pessoas, outras comandas nem configurações.
- **Token da mesa:**
  - 16 bytes aleatórios, em base64url;
  - comparado com `timingSafeEqual`;
  - guardado no caixa;
  - `Trocar os QRs` gera novos.
- **Limites:**
  - até 5 pedidos por minuto por IP e 60 consultas por minuto por IP;
  - até 30 unidades e 40 linhas por pedido;
  - corpo até 32 KB;
  - textos aparados e com limite.
- **Desligar:** um interruptor por tipo, "Aceitar pedidos pelo QR do balcão" e "Aceitar pedidos pelo QR das mesas". Desligado, o cardápio só mostra os produtos.
- **Página:** CSP só `'self'` e imagens só do próprio servidor.

## Onde guarda (sem migração)
Tudo em eventos, sem comanda, que sincronizam como os outros. Vale a última definição.
- `minha_loja_configurada { balcao: { horario, cartaz: { titulo, subtitulo }, wifi: { rede, senha } | null, aceitarPedidos }, mesas: { aceitarPedidos }, enderecoImpresso, lojaOnlineLigada, online: { pedidoMinimoCentavos, mostrarEsgotados, entrega: {...} } }`:
  - parcial: o comando junta com a anterior;
  - o Wi-Fi e o horário pedem o gerente;
  - os outros campos pedem operador.
- `tokens_mesas_definidos { tokens: { mesaId, token }[] }`.
- `cardapio_visibilidade { produtoId, balcao?: boolean, online?: boolean }`.
- `categorias_organizadas { departamentos: { nome, categorias: string[] }[], vazias: string[] }`.
- **Fotos:** arquivos em `userData/fotos/<produtoId>.jpg`.
  - Não sincronizam nesta etapa; isso vem com a loja online.
  - A troca grava o evento `foto_produto_trocada { produtoId, removida }`, para os outros aparelhos saberem.
- **SQLite fica na v9.**

## Permissões
- Ver Minha loja: operador.
- Gerente:
  - Wi-Fi e horário;
  - Trocar os QRs;
  - desligar ou ligar os pedidos pelo QR;
  - Taxa e área;
  - apagar categoria.
- O resto pede operador.

## Abordagens consideradas
1. **App novo servido pelo servidor da loja, com API própria do cliente (escolhida).**
   - Reusa o servidor, o core e o caminho de comando do garçom.
   - O cliente fica isolado em rotas próprias.
   - Custa um app a mais no monorepo.
2. **Modo cliente dentro do app do garçom.** Menos código, mas mistura tela e rotas da equipe com um público anônimo. O risco de vazar dados não compensa.
3. **Servidor HTTPS separado, como o leitor no celular.** Só faria sentido com a câmera dentro da página, e aqui a câmera é a do próprio celular. HTTPS autoassinado assustaria o cliente com o aviso do navegador.

## Decisões de quem escreveu (depois da leitura do construtor)
- **Status no celular:**
  - vem só do `mudar_status_pedido` que já existe, mexido pelo quadro de Pedidos & Delivery e pelos leitores, sem passo novo no caixa;
  - `Recebido` = novo, `Em preparo` = em_preparo e `Pronto` = o status depois do preparo;
  - `Retirado` = comanda fechada (o operador recebe e fecha no PDV).
- **Regras do core:**
  - a origem `'cliente'` pode `abrir` (balcão com nome e mesa) e `lancar`, e mais nada;
  - os outros comandos recusam com `Só o caixa pode fazer isso`, com testes no core;
  - o `aparelho` do autor é `cardapio:<ip>`;
  - a pessoa "Cliente (QR)" tem id fixo `cliente-qr`, existe só no código (nunca é gravada em pessoas) e é recusada no login.
- **Caixa fechado:** balcão e mesa exigem sessão de caixa aberta (`O caixa está fechado agora`).
- **Mesa com mais de uma comanda aberta:** o pedido cai na aberta primeiro.
- **Nome repetido no balcão:** a comanda leva o número (`C: 12 João`), igual à comanda por nome, e não recusa.
- **Esgotou entre ver e enviar:** recusa o pedido inteiro com "X acabou: tire da sacola" e nada entra.
- **Escolhas:** a sequência de escolhas do garçom vira um componente compartilhado em `packages/ui`, usado pelo garçom e pelo cardápio. Os testes do garçom têm que continuar passando.
- **Fotos:** só o caixa tem os arquivos, servidos em `/cardapio/fotos/<id>.jpg`. A miniatura no PDV sai desta etapa.
- **Limite por IP:** no Wi-Fi da loja cada celular tem o próprio IP, então 5 pedidos por minuto por IP fica, além de 120 pedidos por minuto no total.
- **Evento `comanda_aberta`:** o campo novo `qr` é opcional. Quem não conhece o campo o ignora, porque só o caixa calcula o estado.

## Fica para quem constrói
- Layout interno do cartaz e da folha de QRs das mesas (dentro da paleta).
- Biblioteca de QR: a que o caixa já usa no leitor no celular.
- Desenho da Galeria (sem print).
- Como a pessoa fixa "Cliente (QR)" é criada, sem aparecer em Equipe nem no login.
- Mensagens de erro que não estão aqui, no mesmo tom.
