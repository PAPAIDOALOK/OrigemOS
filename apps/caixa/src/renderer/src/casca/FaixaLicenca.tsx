import { useState } from 'react';
import { msgErro } from '@origem/ui';
import type { EstadoDaLicenca } from '../../../shared/api';
import { dataCurta } from './useLicenca';

interface Props { estado: EstadoDaLicenca | null; aoAbrirPlano: () => void; aoAtivar: () => void; aoConferir: () => void }

/** A faixa do topo: amarela dentro do prazo de ativação; vermelha com a licença vencida, bloqueada ou sem conferência. */
export function FaixaLicenca({ estado, aoAbrirPlano, aoAtivar, aoConferir }: Props) {
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (!estado || estado.tipo === 'liberado') return null;

  async function tentarDeNovo() {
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

  if (estado.tipo === 'prazo-ativacao') {
    return (
      <section className="faixa-licenca aviso" role="region" aria-label="Aviso da licença">
        <span className="faixa-licenca-texto">Ative o Origem até {dataCurta(estado.ate)}</span>
        <button type="button" onClick={aoAtivar}>Ativar agora</button>
      </section>
    );
  }
  if (estado.motivo === 'sem-ativacao') return null; // a tela de ativação já cobre tudo
  const validaAte = estado.licenca?.validaAte ?? null;
  const texto = estado.motivo === 'vencida'
    ? `Plano vencido${validaAte ? ` em ${dataCurta(validaAte)}` : ''}. Vender está bloqueado; seus dados estão guardados.`
    : estado.motivo === 'bloqueada' ? 'Sua licença foi bloqueada. Fale com o suporte.'
    : 'Conecte à internet para conferir a licença';
  return (
    <section className="faixa-licenca perigo" role="region" aria-label="Aviso da licença">
      <span className="faixa-licenca-texto">{texto}</span>
      {erro && <span className="faixa-licenca-erro" role="alert">{erro}</span>}
      {estado.motivo === 'sem-conferencia'
        ? <button type="button" disabled={conferindo} onClick={() => void tentarDeNovo()}>Tentar de novo</button>
        : <button type="button" onClick={aoAbrirPlano}>Meu plano</button>}
    </section>
  );
}
