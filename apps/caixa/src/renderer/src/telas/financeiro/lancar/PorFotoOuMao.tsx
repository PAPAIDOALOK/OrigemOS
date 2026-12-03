import { useState } from 'react';
import { EmConstrucao } from '../../../casca/EmConstrucao';
import { Cabeca, Cartao, PilulaTipo, TRACOS_LANCAR, VoltarLink, type TipoLancar } from './comum';

/**
 * "Por foto ou na mão?" (prints 3, 5 e 6): a pílula do tipo com "· trocar" e os 3 cartões. Foto e PDF ficam em
 * construção (a IA lê depois); "Digitar na mão" abre o "Confira e lance".
 */
export function PorFotoOuMao({ tipo, aoTrocar, aoVoltar, aoDigitar }: {
  tipo: Exclude<TipoLancar, 'a_receber'>; aoTrocar: () => void; aoVoltar: () => void; aoDigitar: () => void;
}) {
  const [emConstrucao, setEmConstrucao] = useState<string | null>(null);
  return (
    <div className="lan">
      <VoltarLink aoVoltar={aoVoltar} />
      <Cabeca titulo="Por foto ou na mão?" texto="Tire a foto do papel e a IA lê tudo, ou digite você mesmo." />
      <div><PilulaTipo tipo={tipo} aoTrocar={aoTrocar} /></div>
      <div className="lan-cartoes lan-cartoes-3">
        <Cartao icone={TRACOS_LANCAR.foto} titulo="Tirar foto agora" texto="Cupom, nota, boleto ou recibo. A IA lê e preenche."
          aoEscolher={() => setEmConstrucao('Tirar foto agora')} />
        <Cartao icone={TRACOS_LANCAR.imagem} titulo="Enviar imagem ou PDF" texto="Uma foto da galeria ou o PDF do boleto."
          aoEscolher={() => setEmConstrucao('Enviar imagem ou PDF')} />
        <Cartao icone={TRACOS_LANCAR.mao} titulo="Digitar na mão" texto="Sem papel: você escreve o que foi, o valor e a categoria."
          aoEscolher={aoDigitar} />
      </div>
      {emConstrucao && <EmConstrucao key={emConstrucao} nome={emConstrucao} icone="financeiro" />}
    </div>
  );
}
