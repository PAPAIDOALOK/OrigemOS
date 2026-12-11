# Do catálogo Origem (design, 11/12/2026)

O dono pediu o catálogo em 29/11 e escolheu fazer agora, em 11/12, depois da Loja online.

**Escolhas do dono:**
- **"Dos prints + Open Food Facts":** a lista de produtos sai dos dois prints do catálogo do 360giro: nome, marca, volume, código de barras, categoria e "pacote de N". Ela é completada com produtos brasileiros do Open Food Facts, um banco aberto e gratuito, nas mesmas categorias.
- **"Já vêm no programa":** as fotos vêm do Open Food Facts pelo código de barras, baixadas uma vez e embutidas no programa (uns 30 MB). O catálogo funciona sem internet.

**Fontes:**
- `programa origem cardapio/loja.360giro.com.br_inventory_novo_caminho=catalogo.png`: a grade com setores, categorias e cartões.
- `… catalogo (1).png`: a janela do produto, com Unidade e Pacote de 12, os dois códigos de barras, Marca, Volume, Teor alcoólico e Setor, e o botão "Cadastrar na loja".
- O botão "Do catálogo Origem" já existe em Estoque › Cadastrar / Lançar produto (`CadastrarLancar.tsx`) e hoje abre "Em construção".

**Regra de cópia:** os prints só dão os **fatos** de cada produto (nome, marca, volume, código, categoria, tamanho do pacote), que não têm dono. **Nenhuma foto do 360giro é copiada nem recortada.** As fotos vêm só do Open Food Facts.

## Por quê
Cadastrar cerveja, refrigerante, energético, destilado e cigarro à mão é lento e cheio de erro de código de barras. Com o catálogo, o dono toca no produto e só informa quanto pagou, por quanto vende e quantos entraram. O produto já entra com foto, o que também enche o cardápio do celular e a loja online.

## Objetivos
- **Página "Do catálogo Origem"**, igual ao print:
  - título "Do catálogo Origem" e o texto "Seu catálogo já está pronto. Toque num produto e diga só quanto pagou, por quanto vende e quantos entraram.";
  - busca "Nome, marca ou código de barras";
  - pílulas de **setor** com contagem ("Todos os setores", "Bebidas (N)", "Mercearia (N)"…);
  - pílulas de **categoria** do setor escolhido, também com contagem;
  - a grade de cartões, agrupada pela categoria ("Cervejas 137").
- **Cartão:** etiqueta da categoria, foto (ou a inicial, se não houver foto), selo "PACOTE DE N" quando o produto tem pacote, nome, "marca · volume", código de barras e o botão "+".
  - Se o código de barras já existe na loja, o cartão mostra o selo "Já na loja" e o "+" vira "Ver".
- **Janela do produto**, como no print (`catalogo (1)`):
  - nome, "marca · volume · X% de álcool" e a etiqueta da categoria;
  - duas colunas: **UNIDADE** e **PACOTE DE N**, cada uma com foto, quadro do código de barras e a caixa "Levar a unidade" ou "Levar o pacote";
  - a linha de baixo com Marca, Volume, Teor alcoólico e Setor;
  - o botão **"Cadastrar na loja"** e o texto "Cadastrar leva a ficha para o seu estoque: você diz o preço, quanto pagou e quantos entraram.";
  - a linha "Cadastrada por uma loja… · N lojas têm" do print **sai**, porque não há várias lojas.
- **Cadastrar na loja:** abre o cadastro de produto que já existe (o mesmo do "Cadastro manual") já preenchido com nome, categoria, código de barras, foto e as embalagens. O dono só informa o preço de venda, o custo e quantos entraram.
- **Os dados** ficam num arquivo do programa (`catalogo.json`, mais as fotos em `catalogo/fotos/<codigo>.jpg`), montado uma vez por um roteiro (`scripts/catalogo/`) e conferido no git.
- **Créditos:** a página mostra a linha "Fotos e dados de produtos: Open Food Facts (openfoodfacts.org), licença ODbL e CC BY-SA". O mesmo vai em `docs/ATRIBUICOES.md`.

## Fora desta etapa (anti-objetivos)
- **Fotos com IA** e "Buscar foto pelo nome" no cadastro manual ficam "em breve", porque dependem de uma chave paga.
- **Copiar ou recortar foto dos prints do 360giro**, em hipótese nenhuma.
- **Atualizar o catálogo pela internet** com o programa já instalado. O catálogo novo vem junto com uma versão nova do programa.
- **Preço sugerido.** O catálogo não traz preço.
- **Produto por peso, de cozinha ou de fabricação própria.** O catálogo é só de produto de revenda com código de barras.
- **Falha a evitar:** produto com código de barras errado, porque o caixa bipa o produto errado. É melhor ficar sem o produto do que ter o código errado.

## Como a lista é montada (roteiro, uma vez, fora do programa)
O roteiro fica em `scripts/catalogo/` e roda em quatro passos. Cada passo grava um arquivo intermediário, e o resultado é conferido no git.

1. **Ler os prints:**
   - os dois PNG são cortados em faixas e os cartões são lidos: categoria, nome, "marca · volume", código de barras e "PACOTE DE N";
   - o resultado vai para `scripts/catalogo/dos-prints.json`, sem duplicados (pelo código);
   - **só os fatos, nunca a imagem**;
   - o setor vem da pílula de categoria: Cervejas, Refrigerantes, Energéticos e Destilados ficam em Bebidas; Cigarros em Tabacaria; Chocolates e Balas em Mercearia.
2. **Conferir no Open Food Facts:**
   - para cada código, busca `https://world.openfoodfacts.org/api/v2/product/<código>.json`, com o User-Agent genérico `OrigemCaixa/1.0`;
   - guarda a foto da frente (`image_front_url`), a marca, a quantidade e o teor alcoólico (`alcohol_100g`, quando houver);
   - o nome e o volume do print **valem mais** que os do Open Food Facts, que costumam vir em maiúsculas e longos.
3. **Completar com o Open Food Facts:** para cada categoria do catálogo, busca os produtos do Brasil (`countries_tags_en=brazil`) daquela categoria. Só entra o produto que:
   - tem código de barras EAN-13 ou EAN-8 com **dígito verificador certo**;
   - tem nome;
   - tem foto.

   O nome é ajustado (primeira letra maiúscula, sem "CERVEJA … LATA" repetido). Teto de 2.000 produtos no total.
4. **Baixar as fotos:**
   - para cada produto com foto, baixa, reduz para no máximo 400 px no lado maior e grava em JPG (qualidade 80), em `apps/caixa/resources/catalogo/fotos/<código>.jpg`;
   - **produto sem foto continua no catálogo**, com a inicial no lugar da foto.

**Regras de qualidade:**
- código com dígito verificador errado nunca entra, nem dos prints;
- dois produtos com o mesmo código: fica o dos prints;
- o roteiro escreve um resumo com quantos produtos vieram de cada fonte, quantos têm foto e quantos foram descartados, e por quê.

## Os dados no programa
O arquivo é `apps/caixa/resources/catalogo/catalogo.json`, com a versão e a data. Cada produto tem:
- `codigo` (EAN da unidade), `nome`, `marca`, `volume` (texto, por exemplo "269 ml"), `teorAlcoolico` (número ou null);
- `setor`, `categoria`;
- `pacote`: `{ quantidade, codigo }` ou null. O `codigo` do pacote só existe quando se sabe; nos prints quase sempre se sabe só o tamanho;
- `foto`: true ou false;
- `fonte`: `'prints'` ou `'off'`.

Quando o pacote não tem código conhecido, a coluna PACOTE DE N mostra "Bipe o código do pacote" num campo, e o dono pode bipar ou digitar. Sem código, o pacote entra só como embalagem de compra, para dar entrada em caixas de N.

O caixa lê o catálogo do disco pelo processo principal (main), e as fotos vão para a tela como `data:` URL, como na Galeria.

**Ao cadastrar:**
- a foto é copiada para a pasta de fotos dos produtos (`fotos/<produtoId>.jpg`) e aparece no PDV, no cardápio do celular e na loja online;
- o código da unidade vira o código de barras do produto;
- "Levar o pacote" cria a embalagem "Pacote de N", com o código do pacote quando houver.

## Abordagens consideradas
1. **Catálogo embutido, montado por roteiro (a escolhida).** Funciona sem internet e o cadastro é instantâneo. O roteiro deixa a lista revisável no git. Custo: o programa fica uns 30 MB maior, e o catálogo só muda com uma versão nova.
2. **Buscar no Open Food Facts na hora de cadastrar.** O programa fica menor, mas precisa de internet e é lento a cada produto. O dono escolheu a primeira.
3. **Só os prints.** Seria mais rápido, mas os prints são cortados (16.384 px) e trazem só parte do catálogo. O dono escolheu completar com o Open Food Facts.

## Decisões de quem escreveu (depois da leitura do construtor)
- **Produto que veio só do Open Food Facts:** o banco é colaborativo, então o código pode não ser daquele produto.
  - O cartão e a janela mostram "Confira o código com a embalagem".
  - No cadastro, o campo do código vem preenchido, mas marcado em amarelo com o mesmo aviso, para o dono bipar a embalagem e conferir.
  - Teto de **1.500** produtos vindos do Open Food Facts.
  - Os produtos dos prints não levam esse aviso, porque já foram conferidos pelo dígito e por amostra.
- **Categoria:** o cadastro recebe o nome da categoria do catálogo.
  - Se a loja já tem uma categoria com o mesmo nome (sem diferenciar acento nem maiúscula), usa a da loja.
  - Se não tem, a categoria nova é criada com o nome do catálogo.
  - O dono pode trocar antes de salvar.
- **"Já na loja":**
  - Compara o código da unidade e o do pacote com o código dos produtos **ativos** e com os códigos de embalagem já cadastrados.
  - O "Ver" abre o produto no editor.
- **Unidade e pacote:**
  - São duas caixas, e pelo menos uma precisa estar marcada.
  - O produto é sempre **a unidade**, e é ela que o PDV vende. O código da unidade é o código do produto.
  - "Levar o pacote" cria a embalagem de compra "Pacote de N". Ela leva o código do pacote quando se sabe, ou fica sem código.
  - Só o pacote marcado: o produto ainda é a unidade, e o código da unidade fica gravado mesmo assim.
- **Onde ficam os arquivos:**
  - Em `apps/caixa/resources/catalogo/`. O main lê de lá pelo caminho do app, `app.getAppPath()/resources/catalogo`, passado como opção, do mesmo jeito que a pasta das fotos.
  - Hoje o programa ainda não tem instalador. Quando tiver, a pasta entra como recurso extra. Fica anotado no DECISOES.
- **Os prints:**
  - O roteiro lê os PNG do caminho passado como argumento, e eles **não** vão para o repositório.
  - O arquivo conferido `scripts/catalogo/dos-prints.json` é a fonte de verdade. Ele não é refeito automaticamente.
- **Setores e categorias:**
  - **Bebidas:** Cervejas, Refrigerantes, Energéticos, Destilados, Águas, Sucos e Vinhos.
  - **Tabacaria:** Cigarros e acessórios.
  - **Mercearia:** Chocolates, Balas, chicletes e pirulitos, Salgadinhos e Biscoitos.
  - **Limpeza, Higiene e perfumaria, Utilidades e bazar:** só o que vier dos prints.
  - O Open Food Facts completa só as categorias de comida e bebida.
  - A lista final de categorias sai das pílulas dos próprios prints. Categoria que não está na lista acima entra no setor mais próximo, com a decisão registrada no resumo.

## Fica para quem constrói
- Como ler os prints: a leitura das imagens pode ser feita em partes por agentes, desde que o resultado seja conferido pelo dígito verificador e por uma amostra checada à mão.
- O formato exato do arquivo e das funções.
- Como o cadastro existente recebe os dados preenchidos, desde que o dono continue vendo e podendo mudar tudo antes de salvar.
