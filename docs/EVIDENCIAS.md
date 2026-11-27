# Como funciona a busca do Saipos, InstaDelivery, Brendi e Anota AI

Investigação feita em 27/11/2026 em cardápios públicos reais, pelo navegador:
digitando na busca, observando as requisições de rede e lendo o JavaScript
publicado (minificado) de cada plataforma.

## Resumo

| | Anota AI | Saipos (cardápio próprio) | InstaDelivery | Brendi |
|---|---|---|---|---|
| Onde roda | No navegador | No navegador | No navegador | No navegador |
| Chamada à API ao digitar | Nenhuma | Nenhuma | Nenhuma | Nenhuma |
| Ignora maiúsculas | Sim | Sim | Sim | Sim |
| Ignora acentos (`macarrao` = `Macarrão`) | Sim (NFD) | Sim (NFD) | Sim (`diacritics.remove`) | **Não** |
| Campos pesquisados | nome **ou** descrição | nome; se não bater, descrição | só o nome (cardápio) / nome + código (modo caixa/PDV) | nome **ou** descrição |
| Várias palavras | Frase exata, na ordem | **Todas as palavras, em qualquer ordem** | Frase exata, na ordem | Frase exata, na ordem |
| Tolerância a erro de digitação | Não | Não | Não | Não (tem Fuse.js no bundle, mas não usa) |
| Ordenação por relevância | Não (ordem do cardápio) | Não (ordem do cardápio) | Não (ordem do cardápio) | Não (ordem do cardápio) |
| Resultado | Lista única "Resultados da pesquisa" | Categorias filtradas, as vazias somem | Categorias filtradas, as vazias somem | Categorias filtradas, as vazias somem |

## 1. Anota AI — `pedido.anota.ai/loja/<slug>`

Arquivo: `https://pedido.anota.ai/assets/index-qK5wYzdK.js` (Vue 3)

```js
function Ss(e){return e?e.normalize(`NFD`).replace(/[̀-ͯ]/g,``):``}
function R(e,t){let n=Ss(t.trim()),r=new RegExp(n,`i`);
  return r.test(Ss(e.title))||r.test(Ss(e.description))}
function L(){A.value=JSON.parse(JSON.stringify(o.getMenuMain)); ...
  o.getSearchQuery&&(A.value.forEach(e=>{e.itens=e.itens.filter(e=>R(e,o.getSearchQuery))}),
  A.value=A.value.filter(e=>e.itens.length>0))}
```

Testes na loja `pizzariaduda`:
- `calabreza` (com erro de digitação) → nenhum resultado (não há busca aproximada).
- `calabresa`, `CALABRESA`, `calab` → mesmos resultados (ignora maiúsculas, aceita parte da palavra).
- `macarrao` → encontra "Macarrão na Chapa" (ignora acentos).
- `frango cat` → encontra só "frango catupiry", **não** "frango **com** catupiry" (frase exata).
- `espaguete forno` → nada, apesar de existir "Espaguete ao Forno" (frase exata).
- `c.l.b` → encontra "calabresa": o texto digitado vira uma `RegExp` sem escape, então `.` funciona como coringa. `pizza (` (regex inválida) mostra itens sem relação. **Isso é um bug.**
- Rede: ao digitar, só foram baixadas imagens de produtos, nenhuma chamada de API.

## 2. Saipos — dois cardápios

**a) `pedido.saipos.com`** serve **o mesmo arquivo** do Anota AI
(`/assets/index-qK5wYzdK.js`), ou seja, a busca é a mesma da seção 1.

**b) `cardapio.saipos.com` / `delivery.saipos.com`** (Angular), arquivo `chunk-V4X73BGS.js`:

```js
kg=t=>t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");

filterByDescription(r){
  let s=kg(r).split(" ");                         // quebra em palavras
  return JSON.parse(JSON.stringify(this.bindedCatalog)).filter(c=>(
    c.items=c.items.filter(u=>{
      let x=kg(u.desc_store_item_delivery||u.desc_store_item);  // nome
      return s.every(l=>x.includes(l)) ? !0                    // todas no nome
        : u.detail ? s.every(l=>kg(u.detail||"").includes(l)) // ou todas na descrição
        : !1 }),
    !!c.items.length))                                          // remove categoria vazia
}
```

Chamado em `chunk-B2ON4HNS.js` a cada mudança do campo, sem *debounce* encontrado:
`onSearch(){this.searchHelper.setSearchTerm(this.search)}` →
`this.categories=this.menuHelper.filterByDescription(i), i&&this.metaPixelService.trackEvent("Search")`
(também registra o evento "Search" no Meta Pixel).

Limitação: as palavras precisam estar **todas no nome ou todas na descrição**.
`pizza calabresa` não acha um item chamado "Pizza" com "calabresa" só na descrição.

## 3. InstaDelivery — `instadelivery.com.br/<slug>`

O cardápio inteiro chega numa única chamada: `GET app.instadelivery.com.br/api/stores/by-slug/<slug>`.
Filtro em `js/46.92bd677b7a25af9a1832.chunk.js` (Vue 2, mixin):

```js
filterArrayByText:function(e,t,r){ ...
  for(var n=C.remove(r.toString().toLowerCase()), o=[], a=0; a<e.length; a++){
    ... Array.isArray(t)||(t=[t]);
    for(var s=0;s<t.length;s++){ var u=t[s];
      if(C.remove(e[a][u].toString().toLowerCase()).includes(n)){i=!0;break} }
    i&&o.push(e[a]) } return o }
```

Uso em `js/17.92bd677b7a25af9a1832.chunk.js`:
- Cardápio (`filteredGroups`): `filterArrayByText(itens, "name", filterText)`, **só o nome**.
- Complementos/adicionais: campo "Filtrar por nome" aparece quando há ≥ 6 opções.
- **Modo caixa/PDV** (`t.cashier`): campo "Filtrar por nome/id" →
  `filterArrayByText(s, ["name","internal_id"], filterTextCashier)`.

Testes na loja `diskpizzadelivery`: `familia` e `FAMÍLIA` → "Promoção - Família";
`pedaços` → nada (está na descrição, que não é pesquisada); `sabor pequena` → nada (ordem invertida).

## O que a nossa busca aproveita e melhora

- **Aproveita de todos:** busca local no navegador, sem acentos e sem maiúsculas,
  categorias vazias somem.
- **Do Saipos:** várias palavras em qualquer ordem.
- **Do InstaDelivery:** modo PDV que também procura pelo código interno do produto.
- **Corrige:** sem `RegExp` montada a partir do texto digitado (o bug do Anota AI);
  as palavras podem estar espalhadas entre nome, descrição e categoria.
- **Novo:** ordena por relevância (nome que começa com o termo primeiro), destaca o trecho
  encontrado e, quando não acha nada, sugere a palavra mais próxima ("Você quis dizer *calabresa*?").

## 4. Brendi — `pedido.brendi.com.br/<slug>`

Investigado em 27/11/2026 na loja `allo-pizza-delivery-ouro-verde` (Londrina, PR).
App Nuxt 3 (Vue), arquivos em `assets.brendi.com.br/_nuxt/`. O cardápio vem de `GET /api/<slug>/menu`.

Busca (`8KbIOayl.js` chama a função exportada de `CV8pz6Pv.js`):

```js
EB=(e,t)=>{const n=t.toLowerCase().trim();if(!n)return!1;
  const r=e.name?.toLowerCase()||"",s=e.description?.toLowerCase()||"";
  return r.includes(n)||s.includes(n)}
vt=x(()=>{ ... const l=Ie.value.toLowerCase().trim();
  return pt.value.map(f=>({...f,products:Xe(f.id).filter(D=>Fa(D,l))}))
                 .filter(f=>f.products.length>0)})
```

- Roda no navegador, sem chamada de API ao digitar; categorias vazias somem.
- Pesquisa nome **ou** descrição, frase exata, sem ordenação por relevância.
- **Não ignora acentos**: `acucar` não acha "Coca Cola Zero Açúcar"; `açúcar` acha. Pior que os outros três.
- `frango catupiry` → nada, apesar de existir "Calzone de Frango com Catupiry".
- `catupiri` (erro de digitação) → nada, sem sugestão.
- O bundle traz o Fuse.js (busca aproximada), mas ele **não** é usado na busca do cardápio.
- Cada busca é enviada para Meta Pixel, PostHog, GA e analytics próprio (termo e nº de resultados).

Outros recursos vistos no bundle (rotas `/api/<slug>/...` e textos da tela):
- **Mesa e comanda por QR code** ("Comanda aberta", "Fechando a conta", "Esta comanda foi encerrada").
- **App do garçom**: `/garcom/mesas`, `/garcom/conta`, `/garcom/chamados`, pareamento de aparelho; cliente pode "Chamar o garçom" com motivo.
- Taxa de serviço (`serviceFee`), gorjeta, pedido no balcão (`counterOrder`), agendamento.
- Fidelidade: cartão de selos (`loyalty/stamps`), pontos (`points/calculate`) e cashback.
- Cupons (`vouchers/search`, `vouchers/validate`), mais vendidos (`products/best-sellers`), "pedir de novo" (`last-orders`).
- Pagamento online com Pix; QR code para o motoboy.
- Não vimos fiado nem controle de taxas de maquininha no app do cliente (seriam do painel do lojista, não analisado).
