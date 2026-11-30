import { useState } from 'react';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { IconeEst, SubAbas } from './BarraEstoque';

const SUBABAS = ['Cliente', 'Fornecedor'] as const;
type SubAba = (typeof SUBABAS)[number];

/**
 * Aba Trocas e devoluções: a troca de verdade fica para depois (os botões avisam "em construção"); a perda
 * (saída que não é venda) mora aqui no botão Registrar perda, que abre a subpágina.
 */
export function AbaTrocas({ aoRegistrarPerda, aoEmConstrucao }: { aoRegistrarPerda: () => void; aoEmConstrucao: (nome: string) => void }) {
  const [subaba, setSubaba] = useState<SubAba>('Cliente');
  return (
    <div className="est-trocas">
      <div className="est-trocas-topo">
        <SubAbas rotulo="Trocas" opcoes={SUBABAS} valor={subaba} aoMudar={setSubaba} />
        <div className="est-botoes">
          <button type="button" className="est-secundario" onClick={() => aoEmConstrucao('Buscar venda')}><IconeEst nome="busca" />Buscar venda</button>
          <button type="button" className="est-secundario" onClick={aoRegistrarPerda}><IconeEst nome="perda" />Registrar perda</button>
          <button type="button" className="primario" onClick={() => aoEmConstrucao('Devolver ao fornecedor')}><IconeEst nome="devolver" />Devolver ao fornecedor</button>
        </div>
      </div>
      {subaba === 'Cliente' ? (
        <>
          <h3 className="est-secao">AGUARDANDO DECISÃO</h3>
          <div className="est-vazio">Nada esperando decisão. Tudo que voltou do balcão já foi resolvido.</div>
          <h3 className="est-secao">HISTÓRICO DO BALCÃO</h3>
          <div className="est-vazio">Nenhuma troca ou devolução registrada no balcão ainda.</div>
        </>
      ) : <EmConstrucao nome="Devolução a fornecedor" icone="estoque" />}
    </div>
  );
}
