import { useState } from 'react';
import { msgErro } from '@origem/ui';
import type { EstadoDaLicenca } from '../../../shared/api';
import { dataCurta } from './useLicenca';

interface Props { estado: EstadoDaLicenca | null; aoAbrirPlano: () => void; aoAtivar: () => void; aoConferir: () => void }

/**
 * A faixa do topo: amarela dentro do prazo de ativação; vermelha com a licença vencida, bloqueada, sem conferência ou sem
 * ativação (esta só aparece com o caixa ou comandas abertos: sem nada aberto, a tela de ativação toma tudo). Token que este
 * computador não lê (ou licença sem token): pede ativar de novo, porque a conferência não tem como acontecer.
 */
export function FaixaLicenca({ estado, aoAbrirPlano, aoAtivar, aoConferir }: Props) {
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (!estado) return null;

  async function conferirAgora() {
    setConferindo(true);
    setErro(null);
    try {
      await window.api.conferirLicencaAgora();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setConferindo(false);
      aoConferir();
    }
  }

  if (estado.tipo !== 'prazo-ativacao' && estado.licenca && estado.tokenIlegivel) {
    return (
      <section className={`faixa-licenca ${estado.tipo === 'bloqueado' ? 'perigo' : 'aviso'}`} role="region" aria-label="Aviso da licença">
        <span className="faixa-licenca-texto">Este computador precisa ser ativado de novo.</span>
        <button type="button" onClick={aoAtivar}>Ativar de novo</button>
      </section>
    );
  }
  if (estado.tipo === 'liberado') return null;
  if (estado.tipo === 'prazo-ativacao') {
    return (
      <section className="faixa-licenca aviso" role="region" aria-label="Aviso da licença">
        <span className="faixa-licenca-texto">Ative o Origem até {dataCurta(estado.ate)}</span>
        <button type="button" onClick={aoAtivar}>Ativar agora</button>
      </section>
    );
  }
  if (estado.motivo === 'sem-ativacao') {
    return (
      <section className="faixa-licenca perigo" role="region" aria-label="Aviso da licença">
        <span className="faixa-licenca-texto">Ative o Origem para voltar a vender.</span>
        <button type="button" onClick={aoAtivar}>Ativar</button>
      </section>
    );
  }
  const validaAte = estado.licenca?.validaAte ?? null;
  const texto = estado.motivo === 'vencida'
    ? `Plano vencido${validaAte ? ` em ${dataCurta(validaAte)}` : ''}. Vender está bloqueado; seus dados estão guardados.`
    : estado.motivo === 'bloqueada' ? 'Sua licença foi bloqueada. Fale com o suporte.'
    // a central assinou "no futuro" para este relógio: internet não resolve, acertar o relógio sim
    : estado.relogioAtrasado ? 'Acerte o relógio do computador'
    : 'Conecte à internet para conferir a licença';
  return (
    <section className="faixa-licenca perigo" role="region" aria-label="Aviso da licença">
      <span className="faixa-licenca-texto">{texto}</span>
      {erro && <span className="faixa-licenca-erro" role="alert">{erro}</span>}
      {estado.motivo === 'sem-conferencia'
        ? <button type="button" disabled={conferindo} onClick={() => void conferirAgora()}>Tentar de novo</button>
        : (
          <>
            {/* quem acabou de pagar não espera as 6 h da próxima conferência */}
            <button type="button" disabled={conferindo} onClick={() => void conferirAgora()}>Conferir agora</button>
            <button type="button" onClick={aoAbrirPlano}>Meu plano</button>
          </>
        )}
    </section>
  );
}
