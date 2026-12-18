# Novidades

## Próxima versão

2788 testes em 189 arquivos.

### Windows, Mac e Linux
- O caixa roda no **Mac** (Apple Silicon e Intel: `Origem-<versão>-mac-arm64.dmg` e `-mac-x64.dmg`) e no **Linux** (`Origem-<versão>-linux-x86_64.AppImage` e `-amd64.deb`), além do Windows.
- O trabalho **Instalador** do GitHub monta os instaladores dos três sistemas e publica tudo na mesma Release; o trabalho **Testes** roda nos três.
- `pnpm caixa:instalador` monta o instalador do sistema em que roda.
- Impressora "instalada neste computador" (antes "Windows"): no Mac e no Linux o Origem imprime pelo CUPS (`lp -o raw`); sem o CUPS, a mensagem diz o que instalar. As impressoras já cadastradas continuam iguais.
- Atualização: Windows e Linux (AppImage e .deb) continuam se atualizando sozinhos. No Mac, sem o certificado da Apple, a faixa mostra "Versão x disponível" e o botão **Baixar** abre a página de downloads.
- Pasta de dados: `%APPDATA%\caixa` (Windows), `~/Library/Application Support/caixa` (Mac), `~/.config/caixa` (Linux).
- No Mac, o servidor da loja (garçom, painel, cardápio no Wi-Fi) usa a porta **5050**, porque a 5000 é do Receptor AirPlay. Windows e Linux seguem na 5000.

## 0.4 — dezembro de 2026

2758 testes em 189 arquivos.

### Instalador e atualização automática
- `pnpm caixa:instalador` gera o `Origem-Setup-<versão>.exe`: instala com dois cliques, sem pedir administrador, com o atalho **Origem** na área de trabalho e no menu Iniciar.
- `pnpm caixa:publicar` publica a versão no GitHub Releases; recusa a falta do token e versão repetida.
- O caixa procura versão nova ao abrir e a cada 4 horas, baixa sozinho e instala quando fecha. A faixa "Versão x pronta" tem o botão **Instalar agora** (só sem caixa nem comandas abertos).
- A pasta de dados continua `%APPDATA%\caixa`, e desinstalar não apaga ela.
- A versão aparece no pé do menu.

### Publicação automática
- O GitHub monta o instalador sozinho: quando a versão em `apps/caixa/package.json` muda na `main`, o trabalho **Instalador** roda os testes no Windows, gera o `Origem-Setup-<versão>.exe` e publica nas Releases (com a tag `v<versão>`).
- A cada envio para a `main`, o trabalho **Testes** roda o typecheck e os testes.

### Gratuito e de código aberto
- O Origem não tem planos, ativação, bloqueio nem cobrança: abre e vende sem nenhum código.
- Código aberto sob a licença MIT (`LICENSE`).

## 0.3 — dezembro de 2026

2738 testes em 184 arquivos (antes: 2609).

### Do catálogo Origem
- **Página "Do catálogo Origem"** (Estoque › Cadastrar), como a do 360giro:
  - busca por nome, marca ou código de barras;
  - setores e categorias com contagem, na ordem de bar (cervejas primeiro);
  - cartões com foto, "PACOTE DE N" e "Já na loja".
- **Janela do produto**: Unidade e Pacote de N com os códigos, marca, volume, teor alcoólico e setor. **Cadastrar na loja** abre o cadastro já preenchido: você informa o preço de venda, quanto pagou e quantos entraram.
- **1.060 produtos**:
  - 233 lidos dos prints, com o código conferido pelo dígito verificador;
  - 827 do Open Food Facts, só com código brasileiro e nome bom;
  - 995 fotos embutidas (17 MB). Nenhuma foto do 360giro.
- **Cadastro seguro**:
  - tudo numa só gravação;
  - código com dígito errado é recusado;
  - código que já é de outro produto também é recusado ("Esse código já é de …").
- **Créditos**: Open Food Facts (dados sob ODbL, imagens sob CC BY-SA), em `docs/ATRIBUICOES.md`.

### Caixa
- Código UPC-A de 12 dígitos e a mesma forma com 13 dígitos são reconhecidos como o mesmo produto, só quando os dois são códigos de barras válidos.

## 0.2 — dezembro de 2026

2609 testes em 179 arquivos (antes: 1841).

### Loja online na internet
- **Site do cliente** num endereço grátis do Cloudflare Pages:
  - mostra o cardápio com fotos, promoções, Leve N e esgotados;
  - no topo, "Aberto agora · fecha às HH:MM" ou "Loja fechada agora · abre …".
- **Finalizar pedido:**
  - **Retirar na loja** ou **Receber em casa**;
  - endereço pelo CEP, com pino no mapa;
  - a taxa de entrega sai da faixa de km ou de fixa + por km, dentro do raio;
  - pedido mínimo;
  - pagamento na entrega: Dinheiro com troco, Cartão ou Pix.
- **Acompanhar o pedido** por um link secreto: recebido, em preparo, saiu para entrega ou pronto para retirar, e entregue.
- **Nuvem grátis (Supabase):** a migração `0009_loja_online.sql` cria tabelas que o público não consegue ler. O site só usa 4 funções seguras: ver o cardápio, fazer o pedido, ver o status e contar a visita. Elas aplicam:
  - limites por celular, por loja e por conexão;
  - pedido sem duplicar se a internet cair;
  - limpeza dos dados pessoais depois de 30 dias.
- **No caixa:**
  - publica o cardápio sozinho;
  - puxa os pedidos a cada 10 s, e cada pedido vira uma comanda de **Entrega** ou **Retirada** com a taxa na conta;
  - devolve o status ao site;
  - fecha a loja online junto com o caixa.
- **Via do entregador** na impressora térmica, com endereço, telefone, forma de pagamento e troco.
- **Aba Loja online:**
  - Conectar à nuvem em 4 passos, com as chaves guardadas criptografadas e conferidas para não ficarem trocadas;
  - link, QR e Mandar no WhatsApp;
  - desempenho real: visitas, pedidos, faturamento, ticket, conversão e clientes que voltaram;
  - mais vendidos, de onde vieram e pedidos online;
  - aviso "Atualize o site".
- Guia do dono: `docs/guia-loja-online.md`.

### Minha loja
- **QR:**
  - QR do balcão, com cartaz e QR do Wi-Fi;
  - QR de cada mesa;
  - o cliente pede pelo celular e o pedido cai na cozinha e na conta.
- **Telas:** horário do balcão, desempenho, catálogo do balcão, Categorias, Galeria de fotos, Pedido mínimo e Taxa e área de entrega com mapa.

### Temas e paletas
- **Administração em abas:** Geral, Temas, Auditoria e Segurança.
- **Paletas:**
  - Origem e Bandana Azul;
  - Personalizar com 3 cores, com contraste de leitura garantido;
  - prévia ao vivo.
- **Logos e tela de entrada:**
  - logos claro e escuro;
  - logo em 1 bit no cupom;
  - histórico de logos e tamanho no menu;
  - logo e mensagem na tela de entrada.
- O tema vale no caixa, no garçom (que passou para a paleta), no painel e no cardápio.

### Relatórios
- 13 abas mais DRE, com período por calendário, exportação em CSV e PDF, e taxas da maquininha.

### Pedidos & Delivery e PDV
- Tipos **Entrega** e **Retirada**, com etiqueta Online e caminho de status próprio.
- O PDV já abre com a forma de pagamento prevista do pedido online.

## 0.1

Primeira versão publicada: caixa e PDV, comandas, pedidos e delivery, estoque com ficha técnica, fabricação, balança, promoções, financeiro, clientes e fiado, fornecedores e compras, e o painel do dono.
