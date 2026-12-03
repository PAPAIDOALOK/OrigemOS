# Balança — vender por peso (design, 02/12/2026)

O dono escolheu em 02/12 o escopo "Tudo, igual ao print".

**Fontes:**
- `novas funcoes 1.12.26/loja.360giro.com.br_inventory_aba=balanca&ver=balancas.png`, com a aba Balança;
- `novas funcoes 1.12.26/loja.360giro.com.br_balanca_novo.png`, com a tela Cadastrar por peso.

Os textos são copiados literalmente dos prints. A paleta é a do Origem.

## Por quê
Hoje o Origem só vende por unidade. O bar quer vender por quilo (porção a granel, carne, mercearia) com qualquer tipo de balança:
- a que imprime etiqueta com o peso;
- a que imprime etiqueta com o preço;
- a que só mostra o peso no visor.

Em todos os casos, o preço e o estoque têm que sair certos.

## Modelo
- **Balança** é uma entidade nova, com tabela própria, sincronizada como os fornecedores. Campos:
  - `id`, `lojaId`, `nome`, `marca`, `modelo`, `ativo`, `atualizadoEm`;
  - `tipo: 'peso' | 'preco' | 'visor'`, que corresponde a "Imprime etiqueta com o peso", "Imprime etiqueta com o preço" e "Só mostra o peso no visor";
  - `prefixo: string`, que é `'2'` ("2 (qualquer)": qualquer código começando com 2) ou de `'20'` a `'29'`;
  - `digitos: 4 | 5 | 6`, os dígitos do código do produto.
  - A migração é **SQLite v8** mais a **Supabase `0007_balancas.sql`**, as duas aditivas. Antes de migrar: backup do banco real, e aplicar a 0007 no Postgres antes de sincronizar.
- **Etiqueta EAN-13:**
  - formato: `prefixo` + código do produto (`digitos`) + valor (os dígitos que sobram: `12 − prefixo − digitos`) + 1 dígito verificador;
  - no tipo `peso`, o valor é em **gramas**; no tipo `preco`, é em **centavos**;
  - o verificador é conferido pelo módulo 10 do EAN-13; se não bater, aparece `Etiqueta com dígito verificador errado`;
  - o texto "Sobram N dígitos para o peso." / "...para o preço." é calculado.
- **Produto por quilo:** `FichaTecnica.porQuilo?: { codigoBalanca: number; balancaId: string | null }`.
  - Fica na ficha, em JSON, como `fabrico` e `combinacao`, então os produtos não precisam de migração.
  - `Produto.precoCentavos` passa a ser o **preço do quilo**.
  - A ficha vale para **1 kg**. O cadastro cria um insumo `g` e põe `fixos = [{ insumo, 1000 }]`.
  - O `codigoBalanca` é único entre os produtos por quilo ativos da loja.
- **Item vendido por peso:**
  - `ItemLancado.pesoGramas?: number`, um inteiro maior que 0;
  - `ItemLancado.valorEtiquetaCentavos?: number`, só quando veio de uma etiqueta de preço;
  - um item por quilo tem sempre `quantidade = 1`.
  - **Preço:**
    - se veio de etiqueta de preço, vale o `valorEtiquetaCentavos`, e o peso é derivado: `round(valor ÷ preço/kg × 1000)`;
    - senão, `round(preço/kg × gramas ÷ 1000)`, com meio centavo arredondando para cima.
    - O preço vai no retrato em `precosBasePorUnidadeCentavos[0]`, o mesmo campo do Combinar.
  - **Promoção:** se o produto tem promoção vigente, o preço do quilo é o da promoção. Isso não vale no modo preço, porque lá manda a etiqueta.
  - **Fora da conta por peso:** atacado (faixas) e Leve N não valem para item por quilo. É **minha decisão**, porque o "a partir de N unidades" não faz sentido com peso.
- **Baixa:** a ficha × gramas ÷ 1000. O insumo `g` sai exatamente o peso vendido.
- **Servidor** (`decidir`): produto por quilo exige `pesoGramas` inteiro maior que 0 e `quantidade` 1. Produto comum com `pesoGramas` é recusado. Mensagem: `Informe quanto pesou`.
- **Texto da linha:** `0,679 kg × R$ 59,90/kg` em todo lugar que hoje mostra "sem X" e "½ A + ½ B": carrinho, comanda, cozinha, conferência, fechamento e impressão.

## Telas
1. **Estoque › Balança** (deixa de estar em construção). O topo tem `Voltar para itens` e `Cadastrar por peso`. A página tem, nesta ordem:
   1. **O guia "Já tem balança na loja? São quatro passos."** Pode ser recolhido (`recolher`). Tem:
      - o desenho `2 000109 00679 6` com PREFIXO, O PRODUTO, 679 G e CONFERE;
      - os 4 passos;
      - o card **Recomendamos configurar a sua balança no modo PESO**, com os dois modos lado a lado, as duas notas e a linha final;
      - o aviso **A sua balança só mostra o peso no visor?**
   2. **Minhas balanças:** a lista, com nome, tipo, marca/modelo, o formato e `Editar` / `Arquivar`. Quando não há nenhuma, aparece o texto do print.
   3. **Adicionar balança:**
      - os 3 cartões de tipo;
      - Nome, Marca e Modelo, com os placeholders `Açougue`, `Toledo` e `Prix 4 Uno`;
      - Prefixo e Dígitos do código do produto;
      - `Sobram N dígitos...`;
      - a prévia **COM ESTA CONFIGURAÇÃO, A ETIQUETA SAI ASSIM**;
      - o botão `Cadastrar balança`.
      - No tipo `visor`, o prefixo, os dígitos e a prévia ficam escondidos.
   4. **Enviar a tabela para a balança:**
      - `Baixar tabela para a balança` gera um CSV `codigo;descricao;preco_kg`, com o código preenchido de zeros até os dígitos e o preço com vírgula;
      - `Subir a tabela da balança` lê um CSV no mesmo formato e casa cada código com um produto por quilo (pelo código e, se não achar, pelo nome).
        - Antes de gravar, mostra o que vai mudar: "preço muda de X para Y", "código novo para Z" e a lista dos "Não encontrados".
        - `Aplicar` grava o código e o preço nos produtos casados.
        - **Minha decisão:** os não encontrados não viram produto, só aparecem na lista.
   5. **Testar uma etiqueta:** um campo que usa o **mesmo leitor do caixa** e mostra produto, peso ou valor, e preço, ou o erro.
2. **Cadastrar por peso** (subpágina; o "‹" do topo volta):
   - **Informações do item:** Nome do produto e Marca. A Marca reaproveita a lista de marcas, se houver; senão é texto livre.
   - A chave **Já tenho aqui**, com o texto do print.
   - **POR QUILO:**
     - `Código do produto na balança`, com `Sugerir o próximo livre`;
     - `Comprei` `A granel` | `Em unidades`; "Em unidades" fica em construção (**minha decisão**);
     - `Custo por quilo`;
     - a quantidade `quantos?` com `g` / `kg` e os botões − e +;
     - o link `Ainda não chegou? Cadastrar sem estoque`;
     - o `Balcão (kg)` obrigatório; `Loja online` e `Atacado` aparecem desligados, em construção.
   - **Estoque:**
     - a categoria;
     - o fornecedor, da lista de Fornecedores;
     - o `Estoque mínimo` em kg ("kg ou menos, me avise").
   - **A balança:**
     - `A balança deste item`: o select das balanças cadastradas;
     - quando não há nenhuma, `Nenhuma balança cadastrada. Cadastrar em Minhas balanças`.
   - **A compra:** em construção até existir o Financeiro. A entrada no estoque é gravada com o custo de qualquer jeito.
   - As prévias **Assim aparece no catálogo** (selo `Por quilo`) e **Assim aparece no perfil do produto**.
   - **Rodapé:** `Falta ...` (o que falta), `Cancelar` e `Cadastrar e dar entrada`. Salvar:
     - cria o insumo `g` e o produto;
     - registra a entrada com o custo (kg × custo/kg);
     - pede o PIN do gerente;
     - fica bloqueado enquanto `restaurando`.
   - **Editar:** os produtos por quilo abrem esta tela, sem dar entrada de novo.
3. **Vender:**
   - **PDV:**
     - bipar uma etiqueta de balança (prefixo e tamanho batem com uma balança cadastrada) lança direto o produto com peso e preço;
     - etiqueta desconhecida mostra `Produto não encontrado` com o motivo;
     - clicar ou buscar um produto por quilo abre **Quanto pesou?** (gramas ou kg, com o valor calculado na hora);
     - o `*` (Mudar quantidade) num item por quilo muda o peso.
   - **Garçom e Mesas:** um produto por quilo abre "Quanto pesou?".
4. **Precisa de atenção › Balança:** lista os produtos por quilo cujo insumo está abaixo do mínimo, na mesma regra dos insumos.

## Fora desta etapa
- leitura direta da balança pela porta serial ou USB;
- "Em unidades";
- a seção "A compra" (Financeiro);
- loja online;
- atacado e Leve N por peso;
- foto;
- criar produtos a partir dos não encontrados da tabela.
