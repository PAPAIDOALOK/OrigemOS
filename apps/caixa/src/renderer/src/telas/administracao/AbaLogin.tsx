import { Logo } from '../../casca/Menu';
import { useCasca } from '../../casca/contexto';
import { usePrevia } from './Temas';
import type { CSSProperties } from 'react';

const MAXIMO_MENSAGEM = 60;

/** Sub-aba Login: o logo e a mensagem de boas-vindas da tela de PIN, com a prévia dela. */
export function AbaLogin() {
  const { rascunho, mudar, variaveis } = usePrevia();
  const { tema, escuro } = useCasca();
  const { mostrarLogo, mensagem } = rascunho.login;
  const modo = escuro ? 'escuro' : 'claro';
  // a imagem do logo do modo atual: o rascunho (já enviado) ou o salvo; sem logo, a marca Origem
  const id = rascunho.logos[modo];
  const imagem = id === null ? null
    : tema?.historico.find((h) => h.id === id)?.imagem ?? (id === tema?.escolha.logos[modo] ? tema.logos[modo] : null);

  return (
    <div className="login">
      <section className="logos-bloco" aria-label="Tela de entrada">
        <h3 className="temas-secao">Tela de entrada</h3>
        <p className="logos-texto">O que aparece na tela em que cada pessoa digita o PIN.</p>
        <label className="login-interruptor">
          <input type="checkbox" role="switch" aria-checked={mostrarLogo} checked={mostrarLogo}
            onChange={(e) => mudar({ login: { mostrarLogo: e.target.checked } })} />
          <span>Logo na entrada</span>
        </label>
        <div className="login-mensagem">
          <label>Mensagem de boas-vindas
            <input type="text" value={mensagem} maxLength={MAXIMO_MENSAGEM} placeholder="Ex.: Bem-vindo ao Bar do Zé"
              onChange={(e) => mudar({ login: { mensagem: e.target.value } })} />
          </label>
          <span className="logos-texto" aria-live="polite">{mensagem.length}/{MAXIMO_MENSAGEM}</span>
        </div>
      </section>

      <section className="logos-bloco" aria-label="Prévia da tela de PIN">
        <h3 className="temas-secao">Prévia</h3>
        <div className="login-previa" style={variaveis?.[modo] as CSSProperties | undefined}>
          <div className="tela form">
            {mostrarLogo && <div className="entrar-logo"><Logo imagem={imagem} /></div>}
            {mensagem.trim() !== '' && <p className="entrar-mensagem">{mensagem}</p>}
            <p><strong>Entre com seu PIN</strong></p>
            <label>PIN
              <input type="password" disabled tabIndex={-1} />
            </label>
            <div className="acoes"><button type="button" className="primario" disabled tabIndex={-1}>Entrar</button></div>
          </div>
        </div>
      </section>
    </div>
  );
}
