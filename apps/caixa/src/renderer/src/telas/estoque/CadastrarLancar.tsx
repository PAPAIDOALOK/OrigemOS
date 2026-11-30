/** O que cada opção da página abre (o Estoque transforma em subpágina). */
export type OpcaoCadastrar = 'nota' | 'importar' | 'catalogo' | 'produto-novo' | 'compra-sem-nota';

const ICONES = {
  nota: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  enviar: 'M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  livro: 'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z',
  caixa: 'M21 10V8l-9-5-9 5v8l9 5 2-1.1M3.3 7 12 12l8.7-5M12 22V12M18 15v6M15 18h6',
  cupom: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
} as const;

interface Opcao { id: OpcaoCadastrar; icone: keyof typeof ICONES; titulo: string; texto: string; rodape: string }
interface Grupo { n: number; tom: 'nota' | 'um' | 'sem'; titulo: string; texto: string; opcoes: Opcao[] }

// textos copiados do print inventory_novo, com "360giro" trocado por "Origem"
const GRUPOS: readonly Grupo[] = [
  {
    n: 1, tom: 'nota', titulo: 'Tenho a nota ou a lista', texto: 'Vários produtos de uma vez: cadastra o que é novo e já dá entrada no estoque.',
    opcoes: [
      {
        id: 'nota', icone: 'nota', titulo: 'Lançar nota fiscal',
        texto: 'XML, PDF ou foto da nota do fornecedor, ou as notas emitidas para o seu CNPJ. Os produtos novos da nota são cadastrados e tudo já entra no estoque.',
        rodape: 'Cadastra e dá entrada de uma vez',
      },
      {
        id: 'importar', icone: 'enviar', titulo: 'Importar lista de outro sistema',
        texto: 'Mande a lista de produtos como ela sai do sistema que você usa hoje. A gente lê, organiza nas prateleiras e mostra o que precisa da sua decisão.',
        rodape: 'CSV, Excel ou PDF · a loja inteira de uma vez',
      },
    ],
  },
  {
    n: 2, tom: 'um', titulo: 'Um produto por vez', texto: 'Sem documento: você escolhe no catálogo ou preenche na mão.',
    opcoes: [
      {
        id: 'catalogo', icone: 'livro', titulo: 'Do catálogo Origem',
        texto: 'Produtos que o Origem já conhece, com nome, volume, foto e código de barras. Você só diz quanto pagou, por quanto vende e quantos entraram.',
        rodape: 'Cerveja, refrigerante, energético, destilados',
      },
      {
        id: 'produto-novo', icone: 'caixa', titulo: 'Cadastro manual',
        texto: 'Você preenche tudo, e o sistema busca a foto do produto pelo nome e volume.',
        rodape: 'Qualquer produto, inclusive os que o catálogo não tem',
      },
    ],
  },
  {
    n: 3, tom: 'sem', titulo: 'Comprei sem nota', texto: 'Repor o estoque com cupom ou pedido do fornecedor.',
    opcoes: [
      {
        id: 'compra-sem-nota', icone: 'cupom', titulo: 'Lançar compra sem nota',
        texto: 'Cupom ou pedido do fornecedor sem nota fiscal. Bipe ou pesquise os produtos, ou envie a foto do cupom. Produto que faltar, você cadastra ali mesmo.',
        rodape: 'Pedido, cupom, romaneio',
      },
    ],
  },
];

/** Página "Cadastrar / Lançar produto" (print inventory_novo): três cartões numerados, cada um com as suas opções. */
export function CadastrarLancar({ aoEscolher }: { aoEscolher: (o: OpcaoCadastrar) => void }) {
  return (
    <div className="cad-pagina">
      <header className="cad-cabeca">
        <h3>Cadastrar ou lançar produto</h3>
        <p>O que você tem na mão?</p>
      </header>
      {GRUPOS.map((g) => (
        <section key={g.n} className={`cad-grupo cad-${g.tom}`} aria-labelledby={`cad-grupo-${g.n}`}>
          <div className="cad-grupo-topo">
            <span className="cad-numero" aria-hidden="true">{g.n}</span>
            <div>
              <h4 id={`cad-grupo-${g.n}`}>{g.titulo}</h4>
              <p>{g.texto}</p>
            </div>
          </div>
          <div className="cad-opcoes">
            {g.opcoes.map((o) => (
              <button key={o.id} type="button" className="cad-opcao" aria-label={o.titulo} onClick={() => aoEscolher(o.id)}>
                <span className="cad-opcao-icone" aria-hidden="true">
                  <svg className="icone" viewBox="0 0 24 24"><path d={ICONES[o.icone]} /></svg>
                </span>
                <span className="cad-opcao-titulo">{o.titulo}</span>
                <span className="cad-opcao-texto">{o.texto}</span>
                <span className="cad-opcao-rodape">{o.rodape}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
