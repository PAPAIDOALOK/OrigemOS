import { useEffect, useState, type ComponentType } from 'react';
import type { PeriodoEscolhido, PeriodoRelatorio } from '@origem/core';
import { Abas, EmConstrucaoAba, type AbaRelatorio, type PropsAba } from './Abas';
import { AbaFluxo } from './AbaFluxo';
import { AbaMesas } from './AbaMesas';
import { AbaOperador } from './AbaOperador';
import { AbaPorForma } from './AbaPorForma';
import { AbaPorProduto } from './AbaPorProduto';
import { AbaVendasDetalhadas } from './AbaVendasDetalhadas';
import { textoDoPeriodo } from './exportar';
import { nomeDoPeriodo, SeletorPeriodo } from './SeletorPeriodo';
import '../telas.css';
import './relatorios.css';

/** A tela de cada aba; as que faltam mostram Em construção (as próximas etapas entram aqui). */
const TELAS_DAS_ABAS: Partial<Record<AbaRelatorio, ComponentType<PropsAba>>> = {
  'Vendas detalhadas': AbaVendasDetalhadas,
  'Vendas por produto': AbaPorProduto,
  'Por forma de pagamento': AbaPorForma,
  'Fluxo de caixa': AbaFluxo,
  'Operador de caixa': AbaOperador,
  'Mesas': AbaMesas,
};

/** O período padrão ao abrir a tela. */
export const PERIODO_PADRAO_RELATORIOS: PeriodoEscolhido = 'este_mes';

/**
 * Módulo Relatórios (prints `relatorios .png` e `loja.360giro.com.br_reports.png`, com a paleta do Origem): o título,
 * o seletor de período no canto, as abas em pílula e a aba aberta. O período vale para todas as abas e fica guardado
 * enquanto a tela está aberta; as datas são resolvidas no main, no dia da loja.
 */
export function Relatorios() {
  const [aba, setAba] = useState<AbaRelatorio>('Vendas detalhadas');
  const [escolhido, setEscolhido] = useState<PeriodoEscolhido>(PERIODO_PADRAO_RELATORIOS);
  const [periodo, setPeriodo] = useState<PeriodoRelatorio | null>(null);
  const chave = JSON.stringify(escolhido);
  useEffect(() => {
    let vivo = true;
    setPeriodo(null);
    Promise.resolve().then(() => window.api.relatorioPeriodo(JSON.parse(chave) as PeriodoEscolhido))
      .then((p) => { if (vivo) setPeriodo(p); }, () => {});
    return () => { vivo = false; };
  }, [chave]);

  const Tela = TELAS_DAS_ABAS[aba];
  return (
    <div className="tela relatorios">
      <div className="rel-topo">
        <div>
          <h1 className="rel-titulo">Relatórios</h1>
          <p className="rel-subtitulo">Vendas, produtos e fluxo de caixa.</p>
        </div>
        <SeletorPeriodo escolhido={escolhido} periodo={periodo} aoAplicar={setEscolhido} />
      </div>
      <Abas ativa={aba} aoMudar={setAba} />
      {Tela
        ? <Tela key={aba} aba={aba} escolhido={escolhido} periodo={periodo} textoPeriodo={textoDoPeriodo(nomeDoPeriodo(escolhido), periodo)} />
        : <EmConstrucaoAba aba={aba} />}
    </div>
  );
}
