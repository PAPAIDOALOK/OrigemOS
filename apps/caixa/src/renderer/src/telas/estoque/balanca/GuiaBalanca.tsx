import { useState } from 'react';
import { DesenhoEtiqueta, IconeBal, type ParteEtiqueta } from './Etiqueta';

/** Onde fica guardado se o guia está recolhido (só deste computador; sem armazenamento, o guia abre aberto). */
export const CHAVE_GUIA = 'origem:balanca:guia-recolhido';

function lerRecolhido(): boolean {
  try { return localStorage.getItem(CHAVE_GUIA) === '1'; } catch { return false; }
}
function guardarRecolhido(v: boolean): void {
  try { if (v) localStorage.setItem(CHAVE_GUIA, '1'); else localStorage.removeItem(CHAVE_GUIA); } catch { /* sem armazenamento */ }
}

const EXEMPLO: readonly ParteEtiqueta[] = [
  { digitos: '2', rotulo: 'PREFIXO', tom: 'apagado' },
  { digitos: '000109', rotulo: 'O PRODUTO', tom: 'produto' },
  { digitos: '00679', rotulo: '679 G', tom: 'valor' },
  { digitos: '6', rotulo: 'CONFERE', tom: 'apagado' },
];

const TITULO = 'Já tem balança na loja? São quatro passos.';

/**
 * O guia do topo da aba (print `inventory_aba=balanca`): o desenho da etiqueta, os 4 passos, o card do modo PESO com os
 * dois modos, as duas notas e a linha final, e o aviso do visor. `recolher` deixa só o título (fica guardado).
 */
export function GuiaBalanca() {
  const [recolhido, setRecolhido] = useState(lerRecolhido);
  const alternar = () => setRecolhido((r) => { guardarRecolhido(!r); return !r; });

  return (
    <section className="bal-cartao bal-guia" aria-labelledby="bal-guia-titulo">
      <div className="bal-guia-topo">
        <h3 id="bal-guia-titulo">{TITULO}</h3>
        <button type="button" className="bal-recolher" aria-expanded={!recolhido} onClick={alternar}>
          {recolhido ? 'mostrar' : 'recolher'}<span className={recolhido ? 'bal-seta virada' : 'bal-seta'}><IconeBal nome="seta" /></span>
        </button>
      </div>
      {!recolhido && (
        <>
          <DesenhoEtiqueta partes={EXEMPLO} rotulo="Etiqueta 2 000109 00679 6" />
          <ol className="bal-passos">
            <li>
              <strong>Diga o prefixo dela</strong>
              <span>Aqui embaixo, uma vez só. Está no manual da balança ou no programa do fabricante, e quase sempre é o <b>2</b>.</span>
            </li>
            <li>
              <strong>Diga quantos dígitos ela usa</strong>
              <span>Quantas casas a balança reserva para o código do produto. No exemplo acima, <b>seis</b>. Confira no desenho abaixo se bate com a sua etiqueta.</span>
            </li>
            <li>
              <strong>Cadastre cada produto com o código que ela já tem</strong>
              <span>A sua balança já tem um número para a picanha, outro para o tomate. Use o mesmo número ao cadastrar o item aqui.</span>
            </li>
            <li>
              <strong>Informe o preço do quilo</strong>
              <span>É dele que sai o valor da etiqueta e o que o caixa cobra quando bipar.</span>
            </li>
          </ol>

          <div className="bal-recomenda">
            <h4><IconeBal nome="joinha" />Recomendamos configurar a sua balança no modo PESO</h4>
            <p>Os dois modos funcionam aqui e cobram o valor certo. A diferença aparece no dia em que você <b>muda o preço</b> de um produto.</p>
            <div className="bal-modos">
              <div className="bal-modo recomendado">
                <span className="bal-modo-nome">MODO PESO · RECOMENDADO</span>
                <p>O código de barras carrega <b>quanto pesou</b>. O caixa multiplica pelo preço que está aqui no sistema.</p>
                <p>Esqueceu de atualizar a balança? <b>O caixa cobra o preço novo assim mesmo.</b> Só o texto impresso na etiqueta fica desatualizado. O dinheiro e o estoque entram certos.</p>
              </div>
              <div className="bal-modo">
                <span className="bal-modo-nome">MODO PREÇO</span>
                <p>O código de barras carrega <b>o total em reais</b>, já calculado pela balança. O caixa cobra exatamente aquilo.</p>
                <p>Esqueceu de atualizar a balança? <b>O caixa cobra o preço velho</b>, e as etiquetas que já estão na gôndola também. Ninguém percebe até conferir o caixa.</p>
              </div>
            </div>
            <p className="bal-nota">
              <b>Nos dois modos a balança sabe o preço</b>, porque é com ele que ela imprime o &quot;PREÇO/kg&quot; e o &quot;TOTAL&quot; que o cliente lê na etiqueta. O que o modo decide é outra coisa: qual número vai dentro do <b>código de barras</b>, que é o único que o caixa enxerga ao bipar.
            </p>
            <p className="bal-nota">
              <b>Quer o preço num lugar só?</b> Dá para configurar a balança para imprimir <b>sem o preço</b>: só nome, peso e validade. Aí ela nunca contradiz o caixa, e você de fato não volta mais nela. A troca é que o cliente só vê o valor no caixa, o que incomoda em self-service e incomoda menos em açougue.
            </p>
            <p className="bal-final">Não é questão de balança velha ou nova: as duas opções estão no menu da mesma máquina, e você troca sem comprar nada. E se a sua já está no modo preço, pode deixar: o sistema lê os dois do mesmo jeito.</p>
          </div>

          <p className="bal-visor">
            <IconeBal nome="olho" />
            <span><b>A sua balança só mostra o peso no visor?</b> Cadastre como &quot;Só mostra o peso&quot;. No caixa, tocar no item pergunta quanto pesou, e o valor entra na hora. Cada produto ganha um código gerado pelo sistema: se um dia você comprar uma balança que imprime etiqueta, é só exportar a tabela.</span>
          </p>
        </>
      )}
    </section>
  );
}
