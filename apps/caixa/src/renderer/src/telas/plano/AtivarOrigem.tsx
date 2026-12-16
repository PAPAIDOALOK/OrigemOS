import { useState, type FormEvent } from 'react';
import { msgErro } from '@origem/ui';
import { Logo } from '../../casca/Menu';
import './plano.css';

const TAMANHO_CODIGO = 8;

/** Mostra o que foi digitado na máscara `ORIG-XXXX-XXXX` (aceita colar com ou sem o prefixo e os traços). */
export function mascararCodigo(texto: string): string {
  let letras = texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (letras.startsWith('ORIG')) letras = letras.slice(4);
  const resto = letras.slice(0, TAMANHO_CODIGO);
  if (resto === '') return '';
  return resto.length > 4 ? `ORIG-${resto.slice(0, 4)}-${resto.slice(4)}` : `ORIG-${resto}`;
}

/** A tela de ativação: o código que a loja recebeu de quem vendeu o Origem. `aoCancelar` só existe dentro do prazo de ativação. */
export function AtivarOrigem({ aoAtivar, aoCancelar }: { aoAtivar: () => void; aoCancelar?: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const completo = codigo.length === 'ORIG-XXXX-XXXX'.length;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || !completo) return;
    setEnviando(true);
    setErro(null);
    try {
      await window.api.ativarLicenca(codigo);
      aoAtivar();
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="ativar">
      <form className="ativar-cartao" onSubmit={(e) => void enviar(e)}>
        <div className="ativar-logo"><Logo /></div>
        <h1 className="ativar-titulo">Ativar o Origem</h1>
        <label className="ativar-campo">Código de ativação
          <input value={codigo} placeholder="ORIG-XXXX-XXXX" autoComplete="off" autoFocus spellCheck={false}
            onChange={(e) => setCodigo(mascararCodigo(e.target.value))} />
        </label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <div className="acoes">
          <button type="submit" className="primario" disabled={enviando || !completo}>Ativar</button>
          {aoCancelar && <button type="button" onClick={aoCancelar}>Voltar</button>}
        </div>
        <p className="ativar-ajuda">Peça o código para quem te vendeu o Origem</p>
      </form>
    </div>
  );
}
