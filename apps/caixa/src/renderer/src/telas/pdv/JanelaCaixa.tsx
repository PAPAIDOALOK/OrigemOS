import { useEffect, useRef, useState } from 'react';
import { reais } from '@origem/ui';
import { useCasca } from '../../casca/contexto';
import { Icone } from '../../casca/Menu';
import { FecharCaixa, MovimentoCaixa, numerosDoCaixa, ResumoCaixa, tempoAberto, useSessaoCaixa, type ResultadoFechamento } from '../Caixa';
import { ErroTela } from '../comum';
import { useFocoNaJanela } from './Janelas';

type Vista = 'inicio' | 'suprimento' | 'sangria' | 'pausar' | 'fechar';

/**
 * Janela "Caixa aberto" do PDV (print `abertura e fechamento caixa`): os números da sessão, reforço, sangria e fechar.
 * O clique fora fecha só no início (com Reforço, Sangria ou Fechar aberto, não).
 * `aoCaixaFechado`: com o resultado depois de fechar aqui; sem ele quando o caixa já estava fechado (Abrir caixa leva à página).
 */
export function JanelaCaixa({ aoFechar, aoCaixaFechado }: { aoFechar: () => void; aoCaixaFechado: (r?: ResultadoFechamento) => void }) {
  const { operador } = useCasca();
  const { sessao, erroCarga, ex } = useSessaoCaixa();
  const [vista, setVista] = useState<Vista>('inicio');
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const voltar = () => { ex.limparErro(); setVista('inicio'); };
  const ref = useRef<HTMLDivElement>(null);
  useFocoNaJanela(ref);
  /** com Reforço, Sangria ou Fechar aberto, o clique fora não fecha (não se perde o que foi digitado) */
  const formAberto = vista === 'suprimento' || vista === 'sangria' || vista === 'fechar';

  const n = sessao ? numerosDoCaixa(sessao) : null;
  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget && !formAberto) aoFechar(); }}>
      <div ref={ref} tabIndex={-1} className="pdv-janela pdv-janela-caixa" role="dialog" aria-modal="true" aria-labelledby="janela-caixa-titulo">
        <button type="button" className="pdv-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        <h2 id="janela-caixa-titulo" className="pdv-janela-titulo">
          <span className={`pdv-bolinha${sessao ? '' : ' fechado'}`} aria-hidden="true" />{sessao === null ? 'Caixa fechado' : 'Caixa aberto'}
        </h2>
        <ErroTela erro={erroCarga} />
        {sessao === undefined && <p>Carregando…</p>}
        {sessao === null && (
          <div className="pdv-janela-fechado">
            <p>O caixa não está aberto.</p>
            <button type="button" className="pdv-barra-botao" onClick={() => aoCaixaFechado()}>Abrir caixa</button>
          </div>
        )}
        {sessao && n && (
          <>
            <p className="pdv-janela-linha"><Icone nome="relogio" />
              {`há ${tempoAberto(sessao.abertaEm, agora)} • ${new Date(sessao.abertaEm).toLocaleDateString('pt-BR')}`}
            </p>
            {operador && <p className="pdv-janela-linha"><Icone nome="pessoa" />Operador: <strong>{operador.nome}</strong></p>}
            <dl className="pdv-numeros">
              <div><dt>VENDAS</dt><dd>{reais(n.vendas)}</dd></div>
              <div><dt>SALDO</dt><dd>{reais(n.saldo)}</dd></div>
              <div><dt>ENTRADAS</dt><dd>{reais(n.entradas)}</dd></div>
              <div><dt>SAÍDAS</dt><dd>{reais(n.saidas)}</dd></div>
            </dl>
            {vista === 'inicio' || vista === 'pausar' ? (
              <>
                <div className="pdv-movimentos">
                  <button type="button" onClick={() => setVista('suprimento')}><Icone nome="entrada" />Reforço</button>
                  <button type="button" onClick={() => setVista('sangria')}><Icone nome="saida" />Sangria</button>
                  <button type="button" onClick={() => setVista('pausar')}><Icone nome="pausar" />Pausar</button>
                </div>
                {vista === 'pausar' && <p className="pdv-em-construcao" role="status">Pausar: Em construção</p>}
                <hr />
                <button type="button" className="pdv-fechar-caixa" onClick={() => { ex.limparErro(); setVista('fechar'); }}>
                  <Icone nome="cadeado" />Fechar o meu caixa
                </button>
              </>
            ) : (
              <div className="tela pdv-janela-corpo">
                <ErroTela erro={ex.erro} />
                {vista === 'fechar' ? (
                  <>
                    <p><strong>Fechar o caixa</strong></p>
                    <ResumoCaixa sessao={sessao} />
                    <FecharCaixa sessao={sessao} ex={ex} aoFechado={aoCaixaFechado} />
                    <div className="acoes"><button type="button" onClick={voltar}>Voltar</button></div>
                  </>
                ) : (
                  <MovimentoCaixa key={vista} tipo={vista} ex={ex} aoVoltar={voltar} aoConcluir={voltar} />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
