import { useState } from 'react';
import { msgErro } from '@origem/ui';
import { useAlgoAberto } from './useAlgoAberto';
import { useAtualizacao } from './useAtualizacao';

/**
 * A faixa calma da versão nova já baixada: ela entra sozinha quando o Origem fecha. "Instalar agora" fecha o programa
 * na hora, então só fica liberado sem caixa nem comandas abertos (o main confere de novo antes de instalar).
 */
export function FaixaAtualizacao() {
  const estado = useAtualizacao();
  const pronta = estado.tipo === 'pronta';
  const aberto = useAlgoAberto(pronta);
  const [instalando, setInstalando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (estado.tipo === 'disponivel') return <FaixaBaixar versao={estado.versao} />;
  if (!pronta) return null;

  async function instalarAgora() {
    setInstalando(true);
    setErro(null);
    try {
      await window.api.instalarAtualizacaoAgora();
    } catch (e) {
      setErro(msgErro(e));
      setInstalando(false);
    }
  }

  return (
    <section className="faixa-atualizacao" role="region" aria-label="Versão nova do Origem">
      <span className="faixa-atualizacao-texto">Versão {estado.versao} pronta. Ela entra quando o Origem fechar.</span>
      {aberto && <span className="faixa-atualizacao-dica">Feche o caixa e as comandas para instalar agora</span>}
      {erro && <span className="faixa-atualizacao-erro" role="alert">{erro}</span>}
      <button type="button" disabled={aberto !== false || instalando} onClick={() => void instalarAgora()}>Instalar agora</button>
    </section>
  );
}

/** No Mac (sem a assinatura da Apple) a versão nova não entra sozinha: o botão abre a página de downloads. */
function FaixaBaixar({ versao }: { versao: string }) {
  const [erro, setErro] = useState<string | null>(null);
  async function baixar() {
    setErro(null);
    try {
      await window.api.baixarAtualizacao();
    } catch (e) {
      setErro(msgErro(e));
    }
  }
  return (
    <section className="faixa-atualizacao" role="region" aria-label="Versão nova do Origem">
      <span className="faixa-atualizacao-texto">Versão {versao} disponível. Baixe e instale por cima desta; os dados da loja ficam.</span>
      {erro && <span className="faixa-atualizacao-erro" role="alert">{erro}</span>}
      <button type="button" onClick={() => void baixar()}>Baixar</button>
    </section>
  );
}
