# Resumo do catálogo Origem

Gerado por `pnpm catalogo:montar` em 2026-12-11. Fonte dos dados e das fotos: Open Food Facts (openfoodfacts.org), licença ODbL e CC BY-SA.

## Produtos

- Total: 1060
- Dos prints: 233 (168 com foto do OFF, 65 sem foto)
- Só do Open Food Facts: 827 (todos com foto)
- Do OFF sem marca: 45; sem volume: 115
- Com foto: 995
- Pasta de fotos: 16.9 MB em 995 arquivos (limite 40 MB)
- Dos 233 códigos dos prints, 179 existem no Open Food Facts.

## Por setor e categoria

| Setor | Categoria | Prints | OFF |
| --- | --- | ---: | ---: |
| Bebidas | Águas | 0 | 29 |
| Bebidas | Cervejas | 135 | 33 |
| Bebidas | Destilados | 0 | 2 |
| Bebidas | Energéticos | 0 | 43 |
| Bebidas | Refrigerantes | 86 | 69 |
| Bebidas | Sucos | 0 | 16 |
| Bebidas | Vinhos | 0 | 2 |
| Mercearia | Balas, chicletes e pirulitos | 0 | 57 |
| Mercearia | Biscoitos | 0 | 339 |
| Mercearia | Chocolates | 0 | 134 |
| Mercearia | Salgadinhos | 0 | 103 |
| Tabacaria | Cigarros | 12 | 0 |

## Descartados do Open Food Facts

Filtros de qualidade, só para itens vindos apenas do OFF (os dos prints nunca são filtrados): código que não começa com 789 ou 790 (menos importados da lista, como Red Bull, Monster e Heineken); sem foto; nome vazio, genérico (agua, chocolate…), só número, de uma palavra sem marca e volume, igual à marca sem volume ou em espanhol; marca obrigatória quando o nome tem menos de 3 palavras. Um mesmo código achado em duas buscas conta como repetido.

- código de outro país: 370
- sem foto: 159
- código repetido: 108
- sem nome: 84
- nome curto: 15
- sem marca: 11
- código inválido: 10
- nome genérico: 10
- nome em espanhol: 4
- nome só número: 1

Itens dos prints nunca foram descartados: todos os códigos já tinham passado pelo dígito verificador na leitura dos prints.

## Buscas por categoria

A busca clássica (`/api/v2/search`) exige conta; foi usado o serviço de busca do próprio Open Food Facts (`search.openfoodfacts.org`), com `categories:"en:<etiqueta>" AND countries:"en:brazil"`.

| Categoria | Etiqueta do OFF | Produtos no Brasil | Recebidos |
| --- | --- | ---: | ---: |
| Cervejas | beers | 90 | 90 |
| Refrigerantes | sodas | 137 | 137 |
| Energéticos | energy-drinks | 67 | 67 |
| Destilados | spirits | 0 | 0 |
| Destilados | hard-liquors | 5 | 5 |
| Destilados | gins | 2 | 2 |
| Destilados | liqueurs | 1 | 1 |
| Águas | waters | 68 | 68 |
| Sucos | fruit-juices | 37 | 37 |
| Vinhos | wines | 23 | 23 |
| Chocolates | chocolates | 333 | 333 |
| Balas, chicletes e pirulitos | candies | 55 | 55 |
| Balas, chicletes e pirulitos | hard-candies | 5 | 5 |
| Balas, chicletes e pirulitos | bonbons | 43 | 43 |
| Balas, chicletes e pirulitos | chewing-gums | 18 | 18 |
| Balas, chicletes e pirulitos | chewing-gum | 1 | 1 |
| Balas, chicletes e pirulitos | lollipops | 0 | 0 |
| Salgadinhos | chips-and-fries | 151 | 151 |
| Salgadinhos | crisps | 130 | 130 |
| Biscoitos | biscuits | 511 | 511 |

Sem nenhum produto no Brasil: spirits, lollipops.
