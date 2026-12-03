import { useState } from 'react';
import { EmConstrucao } from '../../../casca/EmConstrucao';
import { usePagina } from '../../../casca/navegacao';
import type { AbaFinanceiro } from '../Financeiro';
import { ABA_DO_TIPO, Cabeca, PilulaTipo, VoltarLink, type TipoLancar } from './comum';
import { ConfiraAPagar } from './ConfiraAPagar';
import { ConfiraRecorrente } from './ConfiraRecorrente';
import { EscolherTipo } from './EscolherTipo';
import { PorFotoOuMao } from './PorFotoOuMao';
import './lancar.css';

type Etapa = { nome: 'tipo' } | { nome: 'foto'; tipo: Exclude<TipoLancar, 'a_receber'> } | { nome: 'confira'; tipo: TipoLancar };

/** O recado depois de lançar (a tela volta para a aba com o nome da escolha). */
export function recadoDoLancado(tipo: TipoLancar, quantos = 1): string {
  const aba = ABA_DO_TIPO[tipo];
  return quantos > 1 ? `${quantos} lançamentos em ${aba}, um por categoria.` : `Lançado em ${aba}.`;
}

/**
 * Subpágina Lançar do Financeiro: os 4 cartões → (A pagar, Pago, Recorrente) "Por foto ou na mão?" → "Confira e
 * lance". A receber vai direto para o formulário dele. O "‹" do topo e o "← Voltar" voltam um passo; a pílula
 * "· trocar" volta para os 4 cartões. Depois de lançar, `aoLancado` leva à aba certa com o recado.
 */
export function Lancar({ aoSair, aoLancado }: { aoSair: () => void; aoLancado: (aba: AbaFinanceiro, recado: string) => void }) {
  const [etapa, setEtapa] = useState<Etapa>({ nome: 'tipo' });
  const trocar = () => setEtapa({ nome: 'tipo' });
  const voltar = () => {
    if (etapa.nome === 'tipo') aoSair();
    else if (etapa.nome === 'confira' && etapa.tipo !== 'a_receber') setEtapa({ nome: 'foto', tipo: etapa.tipo });
    else setEtapa({ nome: 'tipo' });
  };
  usePagina('Lançar', voltar);

  if (etapa.nome === 'tipo') {
    return (
      <EscolherTipo aoVoltar={voltar}
        aoEscolher={(tipo) => setEtapa(tipo === 'a_receber' ? { nome: 'confira', tipo } : { nome: 'foto', tipo })} />
    );
  }
  if (etapa.nome === 'foto') {
    return <PorFotoOuMao tipo={etapa.tipo} aoTrocar={trocar} aoVoltar={voltar} aoDigitar={() => setEtapa({ nome: 'confira', tipo: etapa.tipo })} />;
  }
  const lancado = (quantos?: number) => aoLancado(ABA_DO_TIPO[etapa.tipo], recadoDoLancado(etapa.tipo, quantos));
  if (etapa.tipo === 'recorrente') return <ConfiraRecorrente aoTrocar={trocar} aoVoltar={voltar} aoLancado={() => lancado()} />;
  if (etapa.tipo === 'a_pagar' || etapa.tipo === 'pago') {
    return <ConfiraAPagar key={etapa.tipo} natureza={etapa.tipo} aoTrocar={trocar} aoVoltar={voltar} aoLancado={lancado} />;
  }
  // A receber: o formulário do print (1) entra aqui (Task 4)
  return (
    <div className="lan">
      <VoltarLink aoVoltar={voltar} />
      <Cabeca titulo="Confira e lance" texto="Confira os valores e diga a categoria." />
      <div><PilulaTipo tipo="a_receber" aoTrocar={trocar} /></div>
      <EmConstrucao nome="A receber" icone="financeiro" />
    </div>
  );
}
