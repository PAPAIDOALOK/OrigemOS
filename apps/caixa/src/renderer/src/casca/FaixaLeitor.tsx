import { desativarLeitor, reativarLeitor } from '../telas/pedidos/leitorKanban';
import { ATRIBUTO_FAIXA, useLeitorKanban } from '../telas/pedidos/useLeitorKanban';

/**
 * Faixa verde do leitor Kanban no topo da casca (só com o leitor ativo neste computador): `Leitor ativo` enquanto
 * escuta, `Leitor pausado — clique para reativar` depois de uma ação manual. O × desativa o leitor neste computador.
 * Monta a escuta do leitor, então ele vale em qualquer tela; o aviso de cada leitura aparece aqui embaixo.
 */
export function FaixaLeitor() {
  const { ativo, escutando, aviso } = useLeitorKanban();
  const props = { [ATRIBUTO_FAIXA]: '' };
  return (
    <>
      {ativo && (
        <section className={`faixa-leitor${escutando ? '' : ' pausado'}`} role="region" aria-label="Leitor de pedidos" {...props}>
          {escutando
            ? <span className="faixa-leitor-texto">Leitor ativo</span>
            : <button type="button" className="faixa-leitor-texto" onClick={reativarLeitor}>Leitor pausado — clique para reativar</button>}
          <button type="button" className="faixa-leitor-x" aria-label="Desativar leitor" title="Desativar leitor" onClick={desativarLeitor}>×</button>
        </section>
      )}
      {aviso && (
        <div key={aviso.vez} className={`aviso-leitura${aviso.erro ? ' erro' : ''}`} role={aviso.erro ? 'alert' : 'status'}>{aviso.texto}</div>
      )}
    </>
  );
}
