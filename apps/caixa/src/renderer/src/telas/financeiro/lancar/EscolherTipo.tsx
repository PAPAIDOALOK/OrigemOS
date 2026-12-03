import { Cabeca, Cartao, TRACOS_LANCAR, VoltarLink, type TipoLancar } from './comum';

const CARTOES: readonly { tipo: TipoLancar; titulo: string; texto: string }[] = [
  { tipo: 'a_receber', titulo: 'A receber', texto: 'Alguém vai me pagar. Ex.: cliente que combinou pagar dia 30.' },
  { tipo: 'a_pagar', titulo: 'A pagar', texto: 'Ainda vou pagar, tem vencimento. Ex.: boleto da luz que vence dia 10.' },
  { tipo: 'pago', titulo: 'Pago', texto: 'Já paguei e quero lançar. Ex.: compras do mercadinho de hoje.' },
  { tipo: 'recorrente', titulo: 'Recorrente (pago todo mês)', texto: 'Vence todo mês no mesmo dia. Ex.: aluguel, internet, água.' },
];

/** "Lançar" (print lancar-custo): os 4 cartões; cada escolha vai para a aba com esse nome. */
export function EscolherTipo({ aoEscolher, aoVoltar }: { aoEscolher: (t: TipoLancar) => void; aoVoltar: () => void }) {
  return (
    <div className="lan">
      <VoltarLink aoVoltar={aoVoltar} />
      <Cabeca titulo="Lançar" texto="O que você está lançando? Cada escolha vai para a aba com esse nome." />
      <div className="lan-cartoes lan-cartoes-2">
        {CARTOES.map((c) => (
          <Cartao key={c.tipo} icone={TRACOS_LANCAR[c.tipo]} titulo={c.titulo} texto={c.texto} aoEscolher={() => aoEscolher(c.tipo)} />
        ))}
      </div>
    </div>
  );
}
