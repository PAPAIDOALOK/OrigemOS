# Produtos lidos dos prints do catálogo

Origem: os dois prints `loja.360giro.com.br_inventory_novo_caminho=catalogo.png` (print A) e
`… (1).png` (print B), cada um com cerca de 1.360 × 16.384 px. Os prints não entram no repositório.
Dos cartões saíram só os fatos: etiqueta da categoria, nome, linha "marca · volume", código e o selo
"PACOTE DE N". Nenhuma foto nem recorte foi gravado.

## Como foi lido

- Cada cartão foi achado pelo botão "+" rosa; o selo "PACOTE DE N" pelo retângulo rosa da foto.
- O código (fonte mono) foi lido glifo a glifo, comparando com exemplos já conferidos à mão, e todo
  código passou pelo dígito verificador. Os que não passavam foram relidos ampliados 6×.
- Nome e "marca · volume" saíram do OCR do Windows e depois foram conferidos, todos os 233, contra o
  recorte do cartão.
- A categoria vem do cabeçalho da seção ("Cervejas", "Refrigerantes", "Cigarros"), igual à etiqueta.
- Os dois prints se sobrepõem: 145 produtos aparecem nos dois. Os repetidos foram tirados pelo código.
  Em 6 deles o selo só foi achado num dos prints; ficou o selo lido. Categoria e tamanho do pacote
  nunca divergiram entre as cópias.

## Pílulas do topo do print A

Setores: Todos os setores · Bebidas (601) · Mercearia (193) · Limpeza (1) · Higiene e perfumaria (2) ·
Utilidades e bazar (12) · Tabacaria (143) · "Ou…" (cortada na borda do print).

Categorias: Todos · Cervejas (137) · Refrigerantes (102) · Cigarros (78) · Chocolates (64) ·
Balas, chicles e pirulitos (59) · Destilados (55) · Energéticos (53) · (a seguinte está cortada).

## Total por categoria

| Categoria | Setor | Itens | Com pacote | No print (pílula) |
|---|---|---:|---:|---:|
| Cervejas | Bebidas | 135 | 84 | 137 |
| Refrigerantes | Bebidas | 86 | 26 | 102 |
| Cigarros | Tabacaria | 12 | 1 | 78 |
| **Total** | | **233** | **111** | |

Todas as categorias lidas estão na tabela de setores das restrições; não houve decisão de setor.
A diferença para a pílula é o que os prints não mostram: os prints acabam no começo de "Cigarros", e
alguns cartões ainda não tinham carregado (aparecem escuros, sem nome nem código).

Códigos: 211 EAN-13 e 22 EAN-8.

## Descartados

| Texto lido | Por quê |
|---|---|
| Xeque Mate 362ml · XEQUE MATE · 350 ml · `798190259659` (Cervejas) | 12 dígitos (UPC-A). Não é EAN-8 nem EAN-13. |
| Código do pacote da Amstel, janela do print B: `7896045505311` | Dígito verificador errado: para `789604550531` o certo é 9, que dá o próprio código da unidade. Por isso a Amstel ficou sem `codigoPacote`. |

## Fiel ao print

Os textos ficaram como o print mostra, mesmo quando parecem errados na origem. Exemplos:
"antactica", "Antartica", "Stella Artois Pure Gold sem Glúen", "Imperio Ultra 210ml" com marca
"Halls", "Imperio Ultra 269 ml Lata" com marca "Corona", "Guaraná Mineiro 2L" com volume "2.000 L".
Dois nomes vêm cortados com reticências no print; ficaram sem as reticências:
"Cerveja Eisenbahn Weizenbier Long Neck" e "Cerveja Patagonia Bohemian Pilsener Long".
Quando a linha de baixo traz só o volume, a marca fica vazia; nos cigarros ela traz só a marca, e o
volume fica vazio. "Chesterfield Tb Azul" não tem essa linha.

## Amostra conferida (30 itens, ampliados 2×)

Conferidos nome, volume, código e pacote contra o cartão. Resultado: **30 de 30 certos**.

| # | Print | Código | Nome | Volume | Pacote | Resultado |
|---:|---|---|---|---|---:|---|
| 1 | A | 7896045505319 | Amstel | 269 ml | 12 | ok |
| 2 | A | 78905276 | Antarctica Pilsen | 600 ml | 24 | ok |
| 3 | A | 7891149103010 | Brahma Chopp | 269 ml | 15 | ok |
| 4 | A | 7898367983813 | Cerv Eisenbahn Ipa Long 355ml | 355 ml | — | ok |
| 5 | A | 7897395099367 | Cerv Petra Pm Grf Ret 600ml | 600 ml | — | ok |
| 6 | A | 78934115 | Cerveja Sol Premium Long Neck 330ml | 330 ml | 6 | ok |
| 7 | A | 78936683 | Heinek. Long 330ml | 330 ml | 6 | ok |
| 8 | A | 7898738660244 | Imperio Ultra 210ml | 210 ml | 18 | ok |
| 9 | A | 7897395099329 | Petra Premium 350ml | 350 ml | 12 | ok |
| 10 | A | 7891991297547 | Spaten 600ml | 600 ml | 24 | ok |
| 11 | A | 7891991304870 | Stella Artois Pure Gold sem Glúen | 330 ml | — | ok |
| 12 | A | 78908901 | Coca Cola Pet | 200 ml | — | ok |
| 13 | A | 7894900014211 | Coca-Cola Sabor Original Retornável | 2 L | 9 | ok |
| 14 | A | 7897184000017 | Guaraná Mineiro 2L | 2.000 L | — | ok |
| 15 | A | 78939929 | Black Cravo | — | — | ok |
| 16 | B | 7894900300017 | Agua Tônica Schweppes 350 ml | 350 ml | 6 | ok |
| 17 | B | 7894900027044 | Coca Cola 1L | 1 L | 6 | ok |
| 18 | B | 78933873 | Coca Cola Zero 200ml | 200 ml | — | ok |
| 19 | B | 7896025992009 | Convenção Guaraná | 2 L | — | ok |
| 20 | B | 7891991008655 | Guarana Antarctica 2,5L | 2,5 L | — | ok |
| 21 | B | 7892840812416 | H2o Limão 1,5L | 1,5 L | — | ok |
| 22 | B | 78939745 | Sprite 200ml | 200 ml | — | ok |
| 23 | B | 78900134 | Cig Marlboro Gold Box | — | — | ok |
| 24 | B | 7898230716630 | Baden Baden Witbier 350ml | 350 ml | — | ok |
| 25 | B | 7898915949162 | Cerveja Imperio Long Neck 210 ml | 210 ml | — | ok |
| 26 | B | 7896045506248 | Heineken Lager Puro Malte | 473 ml | 12 | ok |
| 27 | B | 7891991308243 | Skol sem Alcool Ln 330ml | 330 ml | 6 | ok |
| 28 | B | 7896052607044 | Fys Guaraná da Amazônia | 350 ml | — | ok |
| 29 | B | 7898377662425 | Iti Guarana 2L | 2 L | — | ok |
| 30 | B | 78939424 | Chesterfield Original Label | — | — | ok |
