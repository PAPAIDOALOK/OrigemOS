import { useState } from 'react';
import type { IdModulo } from '../../casca/modulos';
import type { ResultadoFechamento } from '../Caixa';
import { useTelaCheia } from '../../casca/Topo';
import { Balcao } from '../Balcao';
import { Comandas } from '../Comandas';
import { AvisoImpressao, Cozinha } from '../Cozinha';
import { RodapeAtalhos, useAtalhos, type Atalho } from './Atalhos';
import { JanelaCaixa } from './JanelaCaixa';
import { TopoPdv } from './TopoPdv';
import './pdv.css';

/** O que ocupa a coluna da esquerda: a venda, ou (por enquanto) as telas Comandas e Cozinha de hoje. */
type Vista = 'venda' | 'mesas' | 'pedidos';

/**
 * PDV em tela cheia (prints `painel caixa` e `caixa_vender=1`): topo próprio, venda à esquerda, carrinho à direita e os atalhos no rodapé.
 * Por enquanto a venda é a tela Balcão de hoje, e `Pedidos`/`Mesas` mostram Cozinha/Comandas.
 */
export function Pdv({ restaurando, aoSair, aoAbrirModulo, aoCaixaFechado }: {
  restaurando: boolean; aoSair: () => void; aoAbrirModulo: (id: IdModulo) => void;
  /** o caixa foi fechado na janela (com o que se conferiu) ou já estava fechado; sem ele, sai do PDV */
  aoCaixaFechado?: (r?: ResultadoFechamento) => void;
}) {
  const [vista, setVista] = useState<Vista>('venda');
  const [janelaCaixa, setJanelaCaixa] = useState(false);
  const [cheia, trocarTelaCheia] = useTelaCheia();

  const mapa: Partial<Record<Atalho, () => void>> = {
    F10: () => setJanelaCaixa(true),
    F11: trocarTelaCheia,
  };
  if (janelaCaixa) mapa.Esc = () => setJanelaCaixa(false);
  else if (vista !== 'venda') mapa.Esc = () => setVista('venda');
  useAtalhos(mapa);

  const botaoVista = (v: Exclude<Vista, 'venda'>, nome: string) => (
    <button type="button" className={`pdv-barra-botao${vista === v ? ' ativo' : ''}`} aria-pressed={vista === v}
      onClick={() => setVista(vista === v ? 'venda' : v)}>{nome}</button>
  );

  return (
    <div className="pdv">
      <TopoPdv restaurando={restaurando} cheia={cheia} aoTelaCheia={trocarTelaCheia} aoAjustes={() => aoAbrirModulo('administracao')}
        aoCaixa={() => setJanelaCaixa(true)} aoSair={aoSair} />
      <div className="pdv-corpo">
        <section className="pdv-esquerda" aria-label="Venda">
          <div className="pdv-aviso"><AvisoImpressao aoAbrir={() => setVista('pedidos')} /></div>
          <div className="pdv-barra">
            {vista !== 'venda' && <button type="button" className="pdv-barra-botao" onClick={() => setVista('venda')}>‹ Voltar ao caixa</button>}
            <span className="pdv-barra-espaco" />
            {botaoVista('pedidos', 'Pedidos')}
            {botaoVista('mesas', 'Mesas')}
          </div>
          <div className="pdv-area">
            {/* a venda fica montada ao ver Pedidos/Mesas, para não perder o que estava sendo lançado */}
            <div hidden={vista !== 'venda'}><Balcao /></div>
            {vista === 'mesas' && <Comandas />}
            {vista === 'pedidos' && <Cozinha />}
          </div>
        </section>
        <aside className="pdv-carrinho" aria-label="Carrinho">
          <h2 className="pdv-carrinho-titulo">Carrinho</h2>
        </aside>
      </div>
      <RodapeAtalhos mapa={mapa} />
      {janelaCaixa && <JanelaCaixa aoFechar={() => setJanelaCaixa(false)} aoCaixaFechado={aoCaixaFechado ?? aoSair} />}
    </div>
  );
}
