import { useEffect, useState } from 'react';
import { reais } from '@origem/ui';
import { useCasca } from '../../casca/contexto';
import { Icone, Logo } from '../../casca/Menu';
import { AbrirCaixa, tempoAberto, useSessaoCaixa } from '../Caixa';
import { ErroTela } from '../comum';
import './pdv.css';

/** `Bom dia` antes das 12h, `Boa tarde` de 12h a 17h59 e `Boa noite` a partir das 18h, com o primeiro nome. */
export function saudacao(hora: number, nome: string | null): string {
  const s = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const primeiro = nome?.trim().split(/\s+/)[0];
  return primeiro ? `${s}, ${primeiro}!` : `${s}!`;
}

/** Página do item Caixa (print `caixa.png`): logo, saudação e o caixa aberto (Acessar caixa) ou fechado (abrir com troco). */
export function PaginaCaixa({ aoAcessar }: { aoAcessar: () => void }) {
  const { operador } = useCasca();
  const { sessao, erroCarga, ex } = useSessaoCaixa();
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <section className="tela pagina-caixa">
      <div className="pagina-caixa-logo"><Logo /></div>
      <h2 className="pagina-caixa-saudacao">{saudacao(new Date(agora).getHours(), operador?.nome ?? null)}</h2>
      <ErroTela erro={erroCarga} />
      <ErroTela erro={ex.erro} />
      {sessao === undefined ? <p>Carregando…</p> : sessao ? (
        <>
          <p className="pagina-caixa-selo aberto">
            <span className="pdv-bolinha" aria-hidden="true" />
            {`Seu caixa está aberto há ${tempoAberto(sessao.abertaEm, agora)} · `}
            <strong>{reais(sessao.esperadoDinheiroCentavos)}</strong>{' na gaveta'}
          </p>
          <button type="button" className="primario pagina-caixa-acessar" onClick={aoAcessar}>
            Acessar caixa<Icone nome="seta" />
          </button>
        </>
      ) : (
        <>
          <p className="pagina-caixa-selo fechado"><span className="pdv-bolinha fechado" aria-hidden="true" />Caixa fechado</p>
          <AbrirCaixa ex={ex} />
        </>
      )}
    </section>
  );
}
