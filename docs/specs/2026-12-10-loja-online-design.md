# Loja online na internet (design, 10/12/2026)

O dono escolheu fazer a Loja online em 10/12, depois dos Temas. A Minha loja (09/12) deixou a aba **Loja online** pronta só na tela: pedido mínimo, taxa e área de entrega, "no ar" por produto e desempenho zerado. Esta etapa põe a loja na internet de verdade.

**Escolhas do dono:**
- **"Nuvem grátis":** o cardápio fica num site grátis (Cloudflare Pages) e os pedidos ficam num banco na nuvem (Supabase, plano grátis). A loja funciona com o caixa desligado ou sem internet, e o caixa puxa os pedidos quando volta. O dono cria as duas contas, e o programa guia passo a passo.
- **"Na entrega/retirada":** o cliente escolhe Dinheiro (com troco), Cartão na maquininha ou Pix na entrega. Não há gateway nem conta de pagamento. O Pix online fica para depois.

**Fontes:**
- `programa origem cardapio/loja.360giro.com.br_products_aba=online.png` (aba Loja online, que já está construída).
- `loja.360giro.com.br_loja-online_taxa-e-area.png` (já está construída).
- A especificação da Minha loja: `docs/specs/2026-12-09-minha-loja-design.md`.

Não há print da loja do lado do cliente (`catalogo.360giro.com.br`). O site do cliente segue o cardápio do celular que já existe (`apps/cardapio`), com as cores do tema da loja.

## Por quê
O cliente de casa abre um link (WhatsApp, Instagram, QR no folheto), escolhe, diz se vai buscar ou receber, e paga na entrega. O bar ganha:
- pedidos de delivery sem anotar ao telefone;
- endereço e troco certos;
- o pedido indo direto para a cozinha e para o quadro de Pedidos & Delivery.

## Objetivos
- **Site da loja** num endereço público, por exemplo `origem-porcoes.pages.dev`, com:
  - cardápio com fotos, promoções, Leve N e esgotados;
  - sacola;
  - **Retirar na loja** ou **Receber em casa**;
  - endereço pelo CEP, com a taxa calculada pela Taxa e área já configurada;
  - pagamento na entrega com troco;
  - pedido mínimo;
  - acompanhamento do pedido.
- **Banco na nuvem (Supabase):**
  - guarda o cardápio publicado e recebe os pedidos;
  - o público só faz quatro coisas, por funções seguras: ver o cardápio, fazer pedido, ver o status do próprio pedido e contar a visita.
- **Caixa:**
  - **publica** o cardápio quando algo muda;
  - **puxa** os pedidos novos (a cada 10 s com internet);
  - abre cada um como comanda de **Entrega** ou **Retirada**, que vai para a cozinha e para o quadro de Pedidos & Delivery como os outros;
  - devolve o status ao site.
- **Aba Loja online de verdade:**
  - "Ligar loja online", o link e o QR;
  - o desempenho real: visitas, pedidos, faturamento, ticket médio, conversão e clientes que voltaram;
  - "Mais vendidos online", "De onde vieram" e "Pedidos online".
- **Conectar à nuvem:** um assistente na aba Loja online.
  - O dono cria as contas e cola no caixa o endereço e as chaves do Supabase.
  - O caixa aplica a estrutura do banco e prepara a pasta do site para o dono enviar ao Cloudflare Pages.
- **Papel do entregador:** a via do pedido de entrega sai com nome, telefone, endereço, referência, forma de pagamento, troco e total com a taxa.

## Fora desta etapa (anti-objetivos)
- Pagamento online: Pix na hora, cartão no site, gateway.
- Conta ou login do cliente, cupom de desconto e programa de fidelidade.
- Entregador com app, rastreio no mapa e atribuição de entregador ao pedido. Fica só o status "Saiu para entrega".
- Domínio próprio, por exemplo `origemporcoes.com.br`. Fica anotado como passo opcional do dono, depois.
- A prévia do link no WhatsApp com o logo continua "em breve" nos Temas.
- O resto do sync com o Supabase (estoque, comandas e clientes, migrações 0004–0008). A loja online usa só tabelas **novas e próprias**, e funciona sem o sync completo.
- **Falhas que não podem acontecer:**
  - aceitar pedido com a loja fechada ou com o caixa fora do ar há muito tempo;
  - expor endereço ou telefone de um cliente para outro;
  - deixar qualquer pessoa da internet ler ou mudar dados da loja.

## Como funciona (visão geral)
```
Cliente (site no Cloudflare) ── funções públicas ──> Supabase (cardápio publicado, pedidos)
                                                        ^          |
                                   publica / status     |          | puxa pedidos novos
                                                        |          v
                                                  Caixa (Electron, na loja)
```
- **Publicar:** o caixa monta o cardápio da loja online e o grava no Supabase:
  - os produtos "no ar", com preço, promoção, Leve N, esgotado, combos e sabores;
  - a ordem das categorias, as fotos e o tema;
  - a configuração: pedido mínimo, taxas e área, horário, retirada e entrega ligadas, e o endereço da loja para a retirada.

  Publica ao ligar, a cada mudança (com uma espera de 5 s para juntar várias) e a cada 5 min. As fotos vão para um bucket público do Supabase Storage.
- **Batimento:** o caixa grava "estou no ar e o caixa está aberto" a cada 60 s. O site só aceita pedido quando:
  - o último batimento tem menos de **3 min**;
  - o caixa está aberto;
  - o horário da loja online permite;
  - "Ligar loja online" está ligado.

  Fora disso, o site mostra o cardápio com "Loja fechada agora", com o próximo horário quando houver, e não deixa pedir.
- **Pedido:** a função `fazer_pedido` confere tudo no próprio banco contra o cardápio publicado:
  - itens no ar e não esgotados;
  - limites de 30 unidades por item, 40 itens e observação de 140 letras;
  - preço que bate com o publicado;
  - pedido mínimo;
  - endereço dentro do raio, com a taxa calculada no banco;
  - loja aberta.

  Ela grava o pedido como `novo` e devolve o número curto e um **código secreto** para acompanhar.
- **Caixa puxa:** a cada 10 s, ou quando a conexão volta. Cada pedido `novo` passa pelo mesmo caminho de validação dos pedidos do QR (`receberPedidoCliente`, com o autor `Cliente (online)`):
  - abre a comanda de Entrega ou Retirada e lança os itens;
  - os itens vão para a cozinha;
  - o pedido aparece no quadro e o caixa marca `recebido` na nuvem.

  Se o caixa recusar (por exemplo, o produto esgotou depois da publicação), o pedido vira `recusado` com o motivo, e o site mostra "A loja não conseguiu aceitar: <motivo>".
- **Status de volta:** quando o pedido muda no quadro, o caixa grava o novo status na nuvem. Os status são em preparo, pronto para retirar ou saiu para entrega, finalizado e cancelado. O site do cliente consulta a cada 10 s, com o código secreto.

## O site do cliente (`apps/cardapio` em "modo online")
É o mesmo app do cardápio do celular, com outra fonte de dados: as funções do Supabase, em vez de `/api/cliente/*`. A aparência e o comportamento do cardápio e da sacola não mudam. O que muda:
- **Topo:**
  - logo e nome da loja;
  - "Aberto agora · fecha às HH:MM" ou "Loja fechada agora · abre <dia> às HH:MM";
  - o pedido mínimo, quando houver ("Pedido mínimo R$ X").
- **Finalizar pedido**, em três passos numa tela só:
  1. **Como você quer receber?**
     - **Retirar na loja**: mostra o endereço da loja.
     - **Receber em casa**: aparece só se a entrega estiver configurada ("Taxa e área").
  2. **Seus dados:**
     - Nome e Celular, os dois obrigatórios. O celular segue o padrão brasileiro, com DDD.
     - Na entrega: CEP, que preenche rua, bairro e cidade pelo serviço de CEP; número; complemento; e um ponto de referência opcional.
     - O site acha o ponto no mapa pelo Nominatim. Se não achar, pede "Arraste o pino até a sua casa" num mapa pequeno.
     - Mostra a **taxa** e o "Fora da área de entrega" quando passar do raio.
  3. **Pagamento na entrega/retirada:**
     - Dinheiro, com "Precisa de troco para quanto?" (opcional, maior que o total);
     - Cartão (na maquininha);
     - Pix (na entrega).
- **Resumo e botão:** subtotal, taxa de entrega e total, e o botão "Fazer pedido".
  - Se o preço mudou, faz como o celular do QR já faz: busca o cardápio de novo, ajusta e avisa.
- **Acompanhar:**
  - "Pedido N recebido", depois "Em preparo", depois "Pronto: retire na loja" ou "Saiu para entrega", e por fim "Entregue".
  - Mostra o resumo e "Pagamento: Dinheiro (troco para R$ 100)".
  - O link de acompanhamento leva o código secreto no `#`, para o cliente poder voltar.
- **Origem da visita:** o link aceita `?de=whatsapp|instagram|qr|...` para o "De onde vieram". Sem o parâmetro, conta como "direto".
- **Contagem de visitas:** uma por aparelho por dia, com um id aleatório guardado no navegador. Não guarda IP nem nada pessoal.

## A aba Loja online (o que muda)
- **Ligar loja online:** o interruptor que já existe (`lojaOnlineLigada`). Só liga depois de "Conectar à nuvem". Desligado, o site mostra "Loja fechada agora".
- **Topo:**
  - o QR e o link de verdade, no lugar de "Disponível quando a loja online entrar no ar";
  - "Copiar link", "Baixar QR" e "Mandar no WhatsApp", este último abrindo `wa.me` com o link, sem número.
- **Conectar à nuvem**, um assistente em 4 passos, cada um com o texto e o link:
  1. Criar a conta grátis no Supabase e um projeto.
  2. Colar no caixa a "Project URL", a "anon key" e a "service_role key". Elas ficam guardadas só neste computador, criptografadas pelo Windows (`safeStorage`).
  3. "Preparar o banco": o caixa aplica a migração `0009_loja_online.sql` pela conexão direta do Postgres. Se o dono preferir, ela pode ser colada no SQL Editor do Supabase, e o programa mostra o texto pronto para copiar.
  4. "Preparar o site": o caixa gera a pasta do site já apontando para o projeto, e o dono arrasta a pasta no Cloudflare Pages ("Upload assets").
     - Depois o dono cola no caixa o endereço que o Cloudflare deu, que vira o link e o QR.
     - Depois de toda atualização do programa que mude o site, aparece "Atualize o site", com o mesmo passo.
- **Estado da conexão:** "Conectado · cardápio publicado às HH:MM · último pedido às HH:MM", ou o erro em linguagem simples ("Sem internet: os pedidos esperam na nuvem").
- **Desempenho online**, com dados reais:
  - VISITAS, PEDIDOS, FATURAMENTO ONLINE, TICKET MÉDIO, CONVERSÃO (pedidos ÷ visitas) e CLIENTES QUE VOLTARAM (celulares com mais de um pedido no período);
  - o gráfico por dia e os períodos que a tela já tem.
- **Mais vendidos online** e **De onde vieram**: listas reais.
- **Vistos, mas não comprados:** continua com o vazio do print, "em breve".
- **Pedidos online:** os últimos pedidos, com número, hora, cliente, Entrega ou Retirada, total e status. Clicar abre o pedido em Pedidos & Delivery.

## No caixa: Entrega e Retirada
- **Dois tipos de venda novos** em Pedidos & Delivery: **Entrega** e **Retirada**.
  - Rótulos: `Entrega · <nome>` e `Retirada · <nome>`, com a etiqueta `Online`.
  - O caminho de status de cada tipo entra no `Configurar` que já existe. Padrão: os dois com preparo e entrega (na Retirada, o passo de entrega aparece como "Pronto: retire na loja").
- **A comanda online:**
  - leva o nome, o celular, o endereço (na entrega), a forma de pagamento prevista, o troco e a taxa de entrega;
  - a taxa entra como um item "Taxa de entrega", sem estoque, que não vai para a cozinha.
- **Cobrança:**
  - a comanda é paga no PDV como qualquer comanda, quando o entregador volta ou o cliente retira;
  - o PDV já sugere a forma prevista;
  - Cancelar segue as regras de hoje, e o site mostra "Cancelado".
- **Papel do entregador:**
  - na entrega, além do pedido da cozinha, sai uma via no papel do caixa, com o logo do cupom se houver;
  - ela tem `ENTREGA · Pedido N`, nome, celular, endereço completo, referência, os itens, a taxa, o total, a forma e "Levar troco para R$ X (troco R$ Y)", com o código de barras do pedido;
  - a via sai quando o pedido é aceito, com "Reimprimir via" no detalhe do pedido.
- **Aviso:** o toast e o sino, como o pedido do QR: "Pedido online N · Entrega · <bairro>".
- **Relatórios:**
  - "Porta: Loja online" passa a somar esses pedidos;
  - "Taxa de entrega" aparece como receita própria;
  - quem lançou aparece como "Cliente (online)".

## Segurança e dados pessoais
- **O que o público alcança:** o site usa só a chave pública (anon). O RLS das tabelas novas **nega tudo** ao público, e ele só chama 4 funções `security definer`:
  - `cardapio_online(loja)`: só o que está publicado;
  - `fazer_pedido(...)`: valida tudo;
  - `status_pedido(codigo)`: devolve só o status, o resumo e o tipo, sem o endereço;
  - `contar_visita(...)`.
- **Limites dentro de `fazer_pedido`:** no máximo 5 pedidos por celular por hora e 60 por hora na loja. Cada texto tem tamanho máximo.
- **O caixa** usa a `service_role` só no processo principal e nunca a manda ao renderer, ao garçom ou ao site.
- **Código de acompanhamento:** 16 bytes aleatórios. O número curto do pedido sozinho não dá acesso a nada.
- **Dados pessoais (LGPD):**
  - nome, celular e endereço ficam na nuvem só enquanto precisa;
  - 30 dias depois de finalizado ou cancelado, o caixa apaga esses campos na nuvem e deixa só os números do pedido, para o desempenho;
  - no caixa ficam na comanda, como já acontece hoje com os pedidos do QR;
  - o site mostra uma linha: "Usamos seus dados só para entregar este pedido".

## Onde guarda
- **Supabase, migração nova `0009_loja_online.sql`** (só acrescenta, independente da 0004–0008):
  - tabelas `loja_online` (configuração e batimento por loja), `cardapio_publicado` (um jsonb por loja, com a versão), `pedidos_online`, `visitas_online`;
  - o bucket `fotos-loja`;
  - as 4 funções.
- **Caixa (SQLite):** sem migração.
  - A ligação com a nuvem: endereço e chaves criptografadas num arquivo do userData (`nuvem.json`).
  - O endereço do site, o último publicado e o último pedido puxado ficam em eventos de configuração, como na Minha loja.
  - Cada pedido online puxado vira uma comanda com eventos, e o id do pedido na nuvem garante que ele não seja aberto duas vezes (`jaExecutado`).

## Abordagens consideradas
1. **Supabase + site estático no Cloudflare Pages (a escolhida).** Funciona com o caixa desligado e é grátis no volume de um bar. A segurança fica nas funções do banco. Custo: o dono cria duas contas e faz o envio do site pelo navegador.
2. **O caixa aberto para a internet por um túnel.** Não precisa de banco, mas a loja cai junto com o computador ou com a internet do bar. Descartada pelo dono.
3. **O site como página servida pelo próprio Supabase (Edge Functions).** Não precisa de Cloudflare, mas o plano grátis tem limites piores para servir páginas, e o deploy precisaria da linha de comando do Supabase com o login do dono. Descartada.

## Decisões de quem escreveu (a conferir)
- **Horário da loja online:** é o mesmo do balcão (Minha loja › Balcão), somado ao "Ligar loja online". Um horário separado fica para depois.
- **Pedido sem caixa aberto:** a loja online fecha. O pedido não fica esperando.
- **Taxa de entrega:**
  - calculada pela distância em linha reta do pino da loja até o endereço, usando a faixa de km ou o fixo + por km já configurados;
  - fora do raio, não aceita;
  - a distância pelas ruas fica para depois.
- **Entregadores:** "Cadastrar entregadores" continua abrindo a Equipe. Nesta etapa não se escolhe entregador no pedido.
- **Nome da loja no site:** "Origem Porções". O cadastro da loja ainda não existe, e o nome fica numa constante, como no cardápio.

## Decisões depois da leitura do construtor
- **Aberto ou fechado na nuvem:** a cada batimento, o caixa calcula `aceita_ate`. Vale o que vier primeiro: agora + 3 min, ou o fim do horário de hoje. Fechado, desligado ou caixa fechado gravam `aceita_ate = null`. O banco só compara `now() < aceita_ate`, sem fuso nem horário em SQL.
- **Fechar o caixa:** antes de fechar, o caixa puxa os pedidos pendentes e grava `aceita_ate = null`. Um pedido que ainda apareça com o caixa fechado vira `recusado`, com "A loja fechou antes de aceitar o pedido".
- **Endereço do cliente:**
  - o ponto no mapa vem do navegador do cliente (CEP + Nominatim, ou o pino arrastado), e o banco confia nele só para calcular a taxa e o raio (haversine em SQL, com o pino, as faixas e o raio publicados);
  - o pior caso é uma taxa errada num pedido, e o entregador vê o endereço escrito de verdade.
- **Preço na nuvem:**
  - o cardápio publicado leva o preço unitário de cada produto antes de quantidade, já com a promoção;
  - o banco confere que cada item existe, está no ar, não está esgotado e que o `precoVisto` bate com o publicado, e confere o pedido mínimo pela soma desses preços;
  - quem calcula o preço final é sempre o caixa, ao puxar, com a mesma regra do QR: recalcula e só recusa se ficou mais caro;
  - o total que o cliente vê no site é calculado pelo mesmo `core` do cardápio, com Leve N e atacado.
- **Estrutura do banco:** nesta etapa, só "Copiar o SQL" e colar no SQL Editor do Supabase. O programa não tem driver de Postgres, e a conexão direta do plano grátis é só IPv6. O bucket de fotos e as políticas dele também vão no SQL da 0009.
- **Pasta do site:**
  - o app do cardápio em modo online é montado junto com o instalador (recursos do Electron);
  - "Preparar o site" copia essa pasta para onde o dono escolher e escreve o `config.json` com o endereço do projeto e a chave anon, que é pública por natureza.
- **Limpeza dos dados pessoais:**
  - o caixa limpa ao ligar e uma vez por dia;
  - se ficar semanas desligado, limpa quando voltar;
  - antes de apagar o celular, guarda um resumo dele (sha256 com um sal da loja) para "Clientes que voltaram" continuar contando.
- **Limites:** além dos 5 por celular por hora e 60 por hora na loja, 10 por hora por IP, lido do cabeçalho que o Supabase repassa. Se o cabeçalho não vier, vale só o resto.
- **Status:**
  - Entrega usa `novo → em_preparo → em_entrega ("Saiu para entrega") → finalizado`.
  - Retirada usa `novo → em_preparo → em_entrega → finalizado`, mas o passo `em_entrega` aparece como "Pronto: retire na loja" no quadro e no site. As duas vêm com preparo e entrega ligados.
  - Cancelado continua derivado, como hoje.
  - `recebido` e `recusado` só existem na nuvem.

## Fica para quem constrói
- Os nomes exatos das tabelas, colunas e funções, desde que sigam a lista acima.
- Como o caixa aplica a migração (conexão Postgres direta com a senha do banco digitada pelo dono, ou só "copiar o SQL"). Em qualquer caso, a senha não é guardada.
- O formato do jsonb do cardápio publicado, desde que reaproveite o `CardapioPublico` do cardápio.
- Como gerar a pasta do site com o endereço do projeto: um `config.json` ao lado do `index.html`.
