import type { ReactNode } from 'react';
import { Dialogo } from '../financeiro/Dialogos';

/** O interruptor do print: um botão `switch` (liga e desliga), com o nome para leitores de tela. */
export function Interruptor({ ligado, nome, aoMudar, desabilitado = false }: {
  ligado: boolean; nome: string; aoMudar: (v: boolean) => void; desabilitado?: boolean;
}) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={nome} disabled={desabilitado} className={`mloja-interruptor${ligado ? ' ligado' : ''}`}
      onClick={() => aoMudar(!ligado)}><span className="mloja-interruptor-bola" /></button>
  );
}

/** Um aviso com um botão só (o do WhatsApp e o da loja online). */
export function Aviso({ titulo, children, botao, aoFechar }: { titulo: string; children: ReactNode; botao: string; aoFechar: () => void }) {
  return (
    <Dialogo titulo={titulo} aoEnviar={aoFechar}>
      <p className="cli-apagado">{children}</p>
      <div className="cli-botoes">
        <button type="submit" className="primario" autoFocus>{botao}</button>
      </div>
    </Dialogo>
  );
}

/** "AAAA-MM-DD" → "dd/mm" */
export const diaMes = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
