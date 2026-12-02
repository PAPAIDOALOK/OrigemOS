# 360giro - Fabricação própria (transcrição das telas e fluxos)

Fonte: prints em `Desktop\programa origem cardapio\novas funcoes 1.12.26\` + `estoque fabricacao propria.PNG`.
Tema escuro, destaque rosa/magenta. Idioma pt-BR. Esta é a fonte de spec para clonar as telas.

## 0. Casca comum (todas as telas)

**Sidebar esquerda** (cada item é um card; título em negrito + subtítulo pequeno quando existe):
- Logo "360giro" (círculo vermelho + "360" branco + "giro" rosa)
- Dashboard / "os números de hoje"
- Caixa / "aberto desde 11:00"
- Chat
- Pedidos & Delivery
- Minha loja / "0 no balcão"
- Estoque / "tudo acima do mínimo" (ativo, fundo rosa)
- Promoções
- Clientes
- Fornecedores
- Equipe
- Financeiro
- Cupom/Nota fiscal
- Relatórios
- (rodapé) Administração
- (rodapé) Ajuda e tutorial
- (rodapé) Suporte ao vivo / "fale com a equipe"
- Botão "<" de recolher a sidebar na borda direita (altura de Ajuda e tutorial).

**Barra superior**: seta "<" (voltar) + título da tela em negrito. À direita: pílula "Plano trial" com badge laranja "5 dias" (no print antigo "7 dias"), ícone expandir/tela cheia, ícone sol (tema), ícone sino, avatar "MC" rosa + "Michael Couto".

**Cabeçalho de página** (nas telas de fabricar): ícone de chapéu de chef rosa + título grande (ex.: "Fabricar produto") e linha de subtítulo abaixo. Conteúdo em coluna centralizada de ~1110px; cards com borda fina e cantos arredondados.

**Stepper** (telas de fabricar): linha horizontal com passos; passo atual = pílula com borda rosa, círculo rosa com número e texto rosa; passos concluídos = círculo com check e texto normal; passos futuros = círculo cinza com número e texto cinza; linhas conectando os passos.

**Rodapé de ação** (linha divisória acima): à esquerda texto de dica/validação (cinza); à direita botões: secundário escuro (Cancelar no passo 1, Voltar nos demais) + primário rosa (Avançar com seta "→", ou Fabricar / Publicar na vitrine no último passo).

---

## 1. Tela "Fabricar produto" - escolha do modo
Arquivo: `loja.360giro.com.br_fabricacao_novo-produto.png`
Top bar: **Fabricar produto**.

- Título: **Fabricar produto**
- Subtítulo: **Como este produto é vendido?**
- Layout: 2 cards lado a lado (clicáveis), cada um com ícone num quadrado rosa-escuro, título, parágrafo, "Estoque:" e caixa de exemplo.

**Card 1 - ícone chapéu de chef - "Produto pronto"**
- Texto: "Produzi em lote. O que fabriquei entra no estoque pronto para vender."
- "**Estoque:** Os insumos da receita saem AGORA, na fabricação. As unidades prontas entram no estoque, com validade, e cada venda tira 1."
- Caixa de exemplo: "**Ex.:** Fiz 20 unidades: os insumos saem hoje, entram 20 no estoque, e cada venda tira 1."

**Card 2 - ícone de balcão/loja - "Fabrico na hora da venda"**
- Texto: "Monto quando o cliente pede. Ele escolhe o que vem antes de entrar no carrinho: o tamanho, o que tira, o que acrescenta."
- "**Estoque:** Nada sai agora. A cada venda desconta a receita do tamanho escolhido, mais o que ele acrescentou, menos o que tirou. Em ml, a unidade abre na primeira venda."
- Caixa de exemplo: "**Ex.:** Produto em 3 tamanhos com um adicional opcional: o cliente escolheu o maior com o adicional; saiu a receita desse tamanho e o adicional. A vitrine mostra quantos dá para montar."

---

## 2. Fluxo A - "Produto pronto" (4 passos)
Subtítulo da página (passos 1-4): **Vai para a vitrine assim que for criado.**
Stepper: **1 O produto - 2 Tamanho e embalagem - 3 A receita - 4 Produção**

### Passo 1 - O produto (`novo-produto (1).png`)
Card **Informações do produto** / subtítulo "O que você está fabricando."
- Campo **Nome** - placeholder "Ex.: Produto pronto"
- Campo **Categoria** (select, texto "Selecionar", chevron) + link rosa "+ novo" no canto direito do label
- Campo **Fabricante** (readonly/desabilitado, preenchido): "Origem 61.756.242/0001-02" (nome da empresa + CNPJ)
- Layout: card de ~545px de largura (metade esquerda); Nome e Categoria lado a lado; Fabricante abaixo da coluna do Nome.
- Rodapé: dica "Dê um nome ao produto"; botões **Cancelar**, **Avançar →**

### Passo 2 - Tamanho e embalagem (`novo-produto (2).png`)
Card **Tamanhos**
- Ajuda: "Quanto tem uma unidade: é a referência da receita e o primeiro tamanho à venda. Os outros saem dela. A embalagem mora aqui; os preços, na última etapa."
- Mini-card: select de unidade (valor "ml", chevron) + label **Quanto tem uma unidade** (campo numérico vazio ao lado, rótulo sobre ele)
- Ajuda abaixo: "O número abre a embalagem e os outros tamanhos."  (ao digitar o número, aparecem os campos de embalagem e de outros tamanhos)
- Rodapé: dica "Dê um nome ao produto"; **Voltar**, **Avançar →**

### Passo 3 - A receita (`novo-produto (3).png`)
Card (esmaecido/desabilitado enquanto não há tamanho): **O que foi usado para fabricar** (ícone chef)
- Pílula rosa de aviso sobre o estado vazio: "Informe o tamanho de uma unidade para começar a receita" (sobrepõe o texto "Nenhum insumo ainda..." cortado: "Nenhu[m insumo ainda...]ar aqui.")
- Botão tracejado rosa: "+ Adicionar ingrediente · clique para escolher"
Card **Tarjas do produto** / "O que a receita garante. Marcada fica verde e aparece no card."
- 3 checkboxes com selo (ícone folha): **ZERO AÇÚCAR**, **ZERO GLÚTEN**, **ZERO LACTOSE**  (3 colunas iguais)
- Rodapé: dica "Dê um nome ao produto"; **Voltar**, **Avançar →**

### Passo 4 - Produção (`novo-produto (4).png`; a imagem é mais alta e mostra um card cortado no fim)
Layout em 2 colunas: coluna esquerda vazia; coluna direita (x~933-1480) com cards.

Card **Produção** / "Quanto saiu e até quando vale."
- Label **Esta quantidade**; 2 opções-cartão lado a lado (radio):
  - **Produzi agora** / "Baixa os insumos" (selecionada, borda rosa, fundo rosado)
  - **Já tinha pronto** / "Não baixa nada"
- **Quantidade produzida**: input numérico "0" alinhado à direita + select de unidade ("un")
- **Data de fabricação**: campo "Hoje, 01/12/2026" (readonly/data)
- (Validade: o subtítulo "até quando vale" indica campo de validade; no print só aparece a data de fabricação - ver Regras inferidas)

Card **Preço de venda** / "Uma linha por tamanho: o custo, o balcão, a loja online e o atacado."
- Cabeçalho de tabela: **TAMANHO | CUSTO | BALCÃO | LOJA ONLINE** (nesta variante sem coluna ATACADO visível)
- Ajuda: "Balcão é o caixa. A loja online em branco vale o balcão; um valor diferente é o preço de lá. O atacado liga na própria linha: a partir de tantas unidades, outro preço."

Seção **Assim o seu cliente vê** (caixa tracejada):
- Card de prévia do produto: miniatura cinza com selo "Unidade" no canto, ícone de imagem + "Escolher foto" (rosa); abaixo "**Sem nome ainda**" e "● Fora do ar" (bolinha laranja).
- Botões: **Buscar na internet** (ícone imagem+lupa), **Criar com IA** (ícone varinha)
- Texto: "Dê um nome ao produto e os dois caminhos abrem."

Card (cortado no fim do print, provavelmente **Aviso de reposição**): campo numérico "0" + "un ou menos"; ajuda "Deixe vazio para não ser avisado deste produto." (equivalente ao bloco "O aviso de reposição / Me avise quando restarem" do insumo)
- Rodapé: dica "Informe o preço de balcão"; **Voltar**, **Fabricar** (primário rosa com brilho)

---

## 3. Fluxo B - "Fabrico na hora da venda" (4 passos)
Subtítulo da página: **Montado na hora. O cliente escolhe o que vem, e o insumo sai a cada venda.**
Stepper: **1 O produto - 2 Tamanho e embalagem - 3 A receita - 4 Preço de venda**
(Diferença: sem passo "Produção"; o último é "Preço de venda".)

### Passo 1 - O produto (`novo-produto (5).png`)
Igual ao do Fluxo A, mas o card ocupa toda a largura (~1110px): Nome (esq., largo) e Categoria (dir., "Selecionar" + "+ novo"); Fabricante "Origem 61.756.242/0001-02" abaixo. Placeholder Nome "Ex.: Produto pronto". Dica "Dê um nome ao produto"; **Cancelar**, **Avançar →**.

### Passo 2 - Tamanho e embalagem (`novo-produto (6).png`)
Card **Tamanhos** largura total. Ajuda: "Quanto tem uma unidade: é a referência da receita e o primeiro tamanho à venda. Os outros saem dela. A embalagem mora aqui; os preços, na última etapa." Select "ml" + **Quanto tem uma unidade**; ajuda "O número abre a embalagem e os outros tamanhos." Dica "Dê um nome ao produto"; **Voltar**, **Avançar →**.

### Passo 3 - A receita (`novo-produto (7).png`)
Card esmaecido: **O que sai do estoque a cada venda**; pílula "Informe o tamanho de uma unidade para começar a receita"; botão tracejado "+ Adicionar ingrediente · clique para escolher".
Card **Tarjas do produto** / "O que a receita garante. Marcada fica verde e aparece no card." com ZERO AÇÚCAR / ZERO GLÚTEN / ZERO LACTOSE (nota: aqui está grafado "ZERO GLUTEN" sem acento no selo do print 7; no print 3 é "GLÚTEN").
Dica rodapé: "Escolha o que sai do estoque a cada venda"; **Voltar**, **Avançar →**.
(O texto de abertura da tela 1 cita "o tamanho, o que tira, o que acrescenta": tamanhos, itens removíveis e adicionais são configurados a partir da receita após informar o tamanho; não aparecem nos prints porque o passo está bloqueado.)

### Passo 4 - Preço de venda (`novo-produto (8).png`)
Card **Preço de venda** / "Uma linha por tamanho: o custo, o balcão, a loja online e o atacado."
- Cabeçalho: **TAMANHO | CUSTO | BALCÃO | LOJA ONLINE | ATACADO**
- Ajuda: "Balcão é o caixa. A loja online em branco vale o balcão; um valor diferente é o preço de lá. O atacado liga na própria linha: a partir de tantas unidades, outro preço."
Seção **Assim o seu cliente vê** (igual ao Fluxo A: card "Unidade", "Escolher foto", "Sem nome ainda", "● Fora do ar", **Buscar na internet**, **Criar com IA**, "Dê um nome ao produto e os dois caminhos abrem.")
Card **Antes de publicar** (título; corpo vazio no print - checklist de pendências, ex. nome/preço de balcão).
Rodapé: dica "Informe o preço de balcão"; **Voltar**, **Publicar na vitrine**.

---

## 4. Tela "Fabricar insumo" (2 passos)
Subtítulo: **Etapa da produção. Não vai para a vitrine.**
Stepper: **1 O insumo e a receita - 2 Produção**
Layout largo (~1230px, tela em outra escala).

### Passo 1 - O insumo e a receita (`novo-insumo.png`)
Card **Informações do insumo** / "O que você está fabricando."
- **Nome** - placeholder "Ex.: Massa base"
- **Categoria** - "Selecionar" + "+ novo"
Card seguinte:
- **Quanto esta produção rende** - input "0" + select unidade "kg"; texto à direita: "É este número que divide o custo dos ingredientes e dá o custo de cada unidade."
- Subseção **O que foi usado para fabricar** (ícone chef): texto central "Nenhum insumo ainda. O custo do produto sai da soma do que você usar aqui."; botão tracejado rosa **+ Adicionar ingrediente · clique para escolher**
Card **Tarjas do insumo** / "O que a receita garante. Marcada fica verde." - checkboxes ZERO AÇÚCAR, ZERO GLÚTEN, ZERO LACTOSE
Rodapé: dica "Dê um nome ao insumo"; **Cancelar**, **Avançar →**
(Obs.: o insumo não tem Fabricante nem passo de tamanho; o rendimento+unidade substituem.)

### Passo 2 - Produção (`novo-insumo (1).png`)
Card **O que saiu desta vez** / "Quanto saiu e até quando vale."
- **Esta quantidade**: opções **Produzi agora** / "Baixa os insumos" (selecionada) e **Já tinha pronto** / "Não baixa nada" (cada uma metade da largura)
- **Data de fabricação**: "Hoje, 01/12/2026"
- **Imagem do insumo**: caixa tracejada com quadrado "sem imagem" (ícone), botões **Buscar na internet**, **Criar com IA**; texto "É assim que ele aparece no card do estoque."
Card **O aviso de reposição** / "Quando o sino deve avisar."
- Ícone sino + **Me avise quando restarem**; input "0" + "kg ou menos"; ajuda "Deixe vazio para não ser avisado deste produto."
Rodapé: dica "Dê um nome ao insumo"; **Voltar**, **Fabricar**.

---

## 5. Tela "Nova combinação" (Combinar)
Arquivo: `fabricacao_combinar_novo.png`. Top bar: **Nova combinação**. Página única rolável com 6 seções numeradas (círculo rosa com número) e botões no fim.

**Banner no topo** (borda vermelha-escura): título **Cadastre como um produto novo** + "A embalagem e os opcionais são os desta tela. A única coisa que vem dos sabores escolhidos na hora é a receita, e vem só ela: a embalagem e os opcionais cadastrados naquele produto ficam de fora."

**1 Informações** - "o que o cliente vê no card"
- **Nome** - valor/placeholder "Dois sabores"
- **Uma linha de explicação** - "Metade de um, metade de outro"
- **Imagem do card**: quadrado "sem imagem", botões **Buscar na internet**, **Criar com IA**; "É assim que ela aparece no caixa e na vitrine."

**2 As partes** - "de onde o cliente escolhe"
- **Categorias dos sabores**: nuvem de chips multi-seleção (a lista é das categorias do catálogo do lojista): Absorventes, Acessórios automotivos, Acessórios de cabelo, Acessórios de fumo, Achocolatados em pó, Açúcar, Açúcares e adoçantes, Adoçantes, Água de coco, Águas, Amaciantes, Amendoim e castanhas, Aperitivos e vermutes, Arroz, Atum e sardinha, Aves, Azeites, Bacalhau e peixe salgado, Balas, chicles e pirulitos, Barras de cereal, Batata e vegetais congelados, Batata, cebola e alho, Bebidas, Bebidas e xaropes, Biscoitos e bolachas, Bolos e tortas, Buffet por quilo, Cachaças, Café, Cafeteria, Carne bovina, Carne suína, Carnes e frios, Carvão, Cereais e granola, Cervejas, Charque e defumados, Charutos, Chás e infusões, Chás prontos, Chocolates, Chocolates e confeitaria, Churrasco, Cigarros, Combos e kits, Confeitaria e coberturas, Creme dental, Cremes e loções, Descartáveis, Desinfetantes e cloro, Desodorantes, Destilados, Detergentes, Doces e sobremesas, Drinks e coquetéis, Embalagens, Embalagens e sacolas, Energéticos, Enlatados e conservas, Escovas e fio dental, Espetinhos e churrasco, Espumantes, Farináceos e secos, Farinhas, Feijão, Fermentos e amidos, Fórmulas e papinhas, Fraldas, Frios e embutidos, Frutas, Frutas, polpas e vegetais, Frutos do mar, Gás de cozinha, Gás e utilidades, Gelatinas e pós para sobremesa, Geleias e doces de fruta, Gelo, Grãos e lentilhas, Guardanapos, Hambúrgueres e empanados, Ice e drinks prontos, Inseticidas e repelentes, Iogurtes, Isotônicos, Lâminas e barbear, Lâmpadas, Lanches e sanduíches, Laticínios e ovos, Legumes, Leite condensado e creme de leite, Leite em pó, Leites, Lenços de papel, Lenços umedecidos, Licores, Limpadores multiuso, Limpeza automotiva, Limpeza e higiene, Linguiças e salsichas, Maionese, ketchup e mostarda, Mamadeiras e chupetas, Manteiga, Maquiagem, Margarina, Massas, Massas da casa, Massas frescas e congeladas, Mel, Milho de pipoca, Miúdos, Molhos de tomate, Narguilé e essências, Odorizadores e aromatizantes, Óleos, Óleos e fluidos automotivos, Óleos e gorduras, Ovos, Pães, Pão de queijo congelado, Papel alumínio e filme, Papel higiênico, Papel toalha, Peixes, Perfumes, Petiscos e higiene pet, Pilhas, Pizzas, Pizzas congeladas, Polpas de fruta, Porções, Porções e petiscos, Pratos, Pratos e refeições, Pratos prontos congelados, Preservativos, Primeiros socorros, Protetor solar e repelente, Queijos, Rações, Refrigerantes, Requeijão e cremes, Sabão em pó e líquido, Sabonetes, Sacos de lixo, Sal, Salgadinhos e chips, Salgados, Sobremesas, Sopas e caldos, Sorvetes e açaí, Sucos e néctares, Sucos e vitaminas, Suplementos, Temperos e condimentos, Temperos frescos, Tinturas de cabelo, Torradas e pães de forma, Utensílios de limpeza, Utensílios domésticos, Velas e fósforos, Verduras e folhas, Vinagres, Vinhos, Whiskies, Xampus e condicionadores, Xaropes e preparados.
- Ajuda: "Pode marcar mais de uma. Entram os produtos ativos dessas categorias."
- **Em quantas partes** - segmentado: **2 partes** (selecionado, rosa) | **3 partes** | **4 partes**
- Texto dinâmico (para 2): "**Duas metades:** cada uma traz metade da receita do seu sabor." (em negrito a 1ª frase) + "Cada parte é um sabor diferente: o que o cliente escolher sai da lista da parte seguinte. Para a unidade inteira de um sabor só, ele compra o produto dele."

**3 O preço** - "quando as partes custam diferente"
- Radio-cartões: **A parte mais cara** / "nunca sai no prejuízo" (selecionado) | **A média das partes** / "o meio do caminho"
- Ajuda: "Vale nos dois canais, cada um pelo preço dele: no caixa manda o preço de balcão do sabor, e na loja online o de vitrine. Sabor sem preço próprio na vitrine usa o do balcão. Os opcionais são cobrados por fora, e quem faz a conta da venda é o servidor."

**4 Embalagem** - "1 por unidade, não divide"
- "Puxada dos sabores que você marcou, sem repetir: duas pizzas numa caixa só. Tire o que não usar."
- "Nenhuma ainda. A caixa, o suporte, o saco: o que vai junto em toda unidade, qualquer que seja a dupla de sabores."
- Botão tracejado **+ Adicionar embalagem**

**5 Opcionais**
- "Cada categoria ("Gelo", "Energético") é uma escolha separada para o cliente, com as opções dentro dela. O que ele levar sai do estoque."
- Botão tracejado **+ Adicionar opcional**
- "Os opcionais dos sabores marcados entram aqui sozinhos, juntados por nome. O opcional vale para a unidade inteira, não para a metade: a borda é uma borda, e meia mais meia é uma pizza."

**6 Utensílios** - "o que vai junto e não se cobra"
- "Nenhum. O garfo, o guardanapo, a mesinha: o que acompanha e não entra na conta do cliente."
- Botão tracejado **+ Adicionar utensílio**
- "Vêm dos sabores marcados, sem repetir. Um por unidade, qualquer que seja a dupla."

Rodapé (fim da página, à direita): **Cancelar**, **Criar combinação** (rosa).

---

## 6. Aba "Fabricação própria" - modo Combinar
Arquivo: `inventory_aba=fabricacao&ver=combinar.png`. Top bar: **Fabricação própria**.

**Abas (pílulas) do Estoque**: Produtos | Insumos | **Fabricação própria** (ativa, rosa) | Balança | Precisa de atenção | Trocas e devoluções | Métricas | Histórico.
À direita, 2 botões rosa: **Voltar para fabricados** (ícone seta curva) e **Fabricar produto** (ícone prancheta/gráfico).

**Banner "O que é Combinar"** (borda rosa-escura, ícone de círculo meio escuro/meio claro à esquerda):
- Título **O que é Combinar**
- "Cadastrar um produto novo feito de produtos que você já tem: as duas metades da pizza, as bolas do sorvete, os acompanhamentos da marmita. Você monta a embalagem e os opcionais como em qualquer cadastro; a receita é a única coisa que vem dos sabores escolhidos na hora da venda."
- Botão rosa à direita: **+ Nova combinação**

**Estado vazio** (caixa tracejada): **Nenhuma combinação ainda** / "Crie a primeira e ela aparece no caixa e na loja online como um card, na categoria que você escolher." / botão **Criar a primeira combinação**.

## 7. Aba "Fabricação própria" - lista de fabricados (print antigo)
Arquivo: `estoque fabricacao propria.PNG` (URL `loja.360giro.com.br/inventory?aba=fabricacao`, screenshot do Chrome; trial "7 dias").
- Top bar: **Fabricação própria**
- Abas iguais às acima. Botões à direita: **Combinar** (outline, ícone de grade) e **Fabricar produto** (rosa).
- Busca: campo largo com lupa, placeholder "Nome, código da unidade ou do pacote".
- Filtro: pílula **CATEGORIA / Todas** (select); link "Etiquetas de preço" (ícone tag); ícone engrenagem.
- Contador: "0 de 0 fabricados"
- Alternância de visualização à direita: **Cartões** (ativo, rosa, ícone grade) | **Lista**.
- Estado vazio (caixa tracejada): "Nenhum item em fabricação própria ainda."
- Observação: neste layout antigo o botão é **Combinar** (leva à vista Combinar); no novo print o par é "Voltar para fabricados" + "Fabricar produto" (estando dentro da vista combinar). "Fabricar produto" abre a tela da seção 1; há também "Fabricar insumo" (seção 4), acessível pela aba Insumos (não aparece nos prints).

---

## 8. Regras inferidas
1. **Dois modos de estoque.** Produto pronto = lote: ao fabricar, os insumos da receita são baixados agora (se "Produzi agora"), e entram N unidades prontas no estoque do produto, com data de fabricação/validade; cada venda baixa 1 unidade do produto. Fabrico na hora = sem estoque de produto acabado: a cada venda desconta a receita do tamanho escolhido + receita dos adicionais - receita do que o cliente tirou.
2. **"Já tinha pronto" vs "Produzi agora".** Produzi agora baixa os insumos e registra a produção; Já tinha pronto só lança as unidades no estoque (nada baixa), útil para carga inicial/estoque existente. Vale também para insumo fabricado.
3. **Custo.** Custo do produto = soma dos ingredientes da receita. Para insumo, custo unitário = custo total dos ingredientes / rendimento ("Quanto esta produção rende" + unidade). A tabela de preço mostra CUSTO por tamanho.
4. **Tamanhos.** "Quanto tem uma unidade" (número + unidade, ex.: ml, kg) é a referência da receita e o primeiro tamanho à venda; os demais tamanhos são derivados (proporção) dela. A embalagem fica nesse passo; os preços na última etapa. Em unidade ml/volume a "unidade abre na primeira venda" (frasco/pacote aberto: a 1ª venda abre uma unidade e as seguintes consomem do aberto).
5. **Receita bloqueada sem tamanho.** O passo A receita só libera "Adicionar ingrediente" depois que a unidade/tamanho for informada.
6. **Tarjas** (ZERO AÇÚCAR/GLÚTEN/LACTOSE): atributos declarados manualmente; marcadas ficam verdes e aparecem no card do produto (do insumo: só marcadas ficam verdes).
7. **Preços por canal.** Uma linha por tamanho: Custo (calculado), Balcão (= caixa, obrigatório: "Informe o preço de balcão" bloqueia Fabricar/Publicar), Loja online (vazio = igual ao balcão; valor diferente = preço de lá), Atacado (a partir de N unidades, outro preço; na própria linha).
8. **Vitrine.** Produto vai para a vitrine assim que criado ("Vai para a vitrine assim que for criado"); preview mostra "Sem nome ainda" e "Fora do ar" até ter nome/preço; "Publicar na vitrine" no modo na hora. Foto: escolher arquivo, Buscar na internet, Criar com IA (habilitados ao dar nome). Insumo não vai para a vitrine, só aparece como card do estoque.
9. **"Dá para fazer".** No modo na hora: "A vitrine mostra quantos dá para montar" = quantas unidades da receita (por tamanho, considerando adicionais) cabem no estoque atual dos insumos, ou seja, mínimo sobre os ingredientes de floor(estoque do insumo / quantidade na receita).
10. **Aviso de reposição.** "Me avise quando restarem X un/kg ou menos": limiar por produto/insumo; vazio = sem aviso; alimenta o sino e a aba "Precisa de atenção"/subtítulo "tudo acima do mínimo".
11. **Fabricante** vem do cadastro da empresa (nome + CNPJ), não editável no fluxo.
12. **Validade** ("até quando vale") definida na produção do lote; cada lote tem data de fabricação (default hoje).
13. **Combinar.** Cria um produto novo a partir de produtos existentes: escolhe categorias de sabores (multi), nº de partes (2, 3 ou 4); o cliente escolhe um sabor por parte (cada parte lista os produtos ativos das categorias marcadas; o escolhido numa parte sai da lista da seguinte, sem repetir). Cada parte consome a fração da receita do sabor (2 partes = metade de cada; 3 = um terço; 4 = um quarto). Receita = única coisa herdada dos sabores; embalagem (1 por unidade, não divide) e opcionais são os cadastrados na combinação, não os dos sabores, exceto opcionais dos sabores marcados que entram sozinhos, juntados por nome, e valem para a unidade inteira; utensílios (não cobrados) vêm dos sabores, sem repetir, 1 por unidade. Comprar um sabor inteiro = comprar o produto dele.
14. **Preço da combinação.** "A parte mais cara" (nunca no prejuízo) ou "A média das partes". Aplica por canal: caixa usa preço de balcão do sabor; loja online usa preço de vitrine (se vazio, usa o do balcão). Opcionais cobrados por fora (somados); o servidor calcula a conta final.
15. **Estoque da combinação.** Não tem estoque próprio: baixa a receita das partes escolhidas, a embalagem e os opcionais levados.
