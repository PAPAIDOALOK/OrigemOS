import { useRef, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { ConfigMinhaLoja, ParcialMinhaLoja } from '@origem/core';
import { ErroTela } from '../comum';
import { ComGerente, Dialogo } from '../financeiro/Dialogos';

/**
 * Personalizar o cartaz: título e subtítulo (o operador muda) e o nome e a senha do Wi-Fi (só com o PIN de um gerente).
 * Sem Wi-Fi o cartaz sai só com o QR do cardápio; o campo vazio tira o Wi-Fi.
 */
export function Personalizar({ config, aoSalvar, aoFechar }: { config: ConfigMinhaLoja; aoSalvar: () => void | Promise<void>; aoFechar: () => void }) {
  const { cartaz, wifi } = config.balcao;
  const [titulo, setTitulo] = useState(cartaz.titulo);
  const [subtitulo, setSubtitulo] = useState(cartaz.subtitulo);
  const [rede, setRede] = useState(wifi?.rede ?? '');
  const [senha, setSenha] = useState(wifi?.senha ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [pedindoPin, setPedindoPin] = useState(false);
  const configId = useRef(crypto.randomUUID());

  const mudouWifi = rede.trim() !== (wifi?.rede ?? '') || senha !== (wifi?.senha ?? '');
  const parcial = (): ParcialMinhaLoja => ({
    balcao: {
      cartaz: { titulo, subtitulo },
      ...(mudouWifi ? { wifi: rede.trim() === '' && senha === '' ? null : { rede: rede.trim(), senha } } : {}),
    },
  });

  async function salvar() {
    if (ocupado) return;
    setErro(null);
    if (titulo.trim() === '') { setErro('Informe o título do cartaz'); return; }
    if (mudouWifi && rede.trim() === '' && senha !== '') { setErro('Informe o nome da rede'); return; }
    if (mudouWifi) { setPedindoPin(true); return; }
    setOcupado(true);
    try {
      await window.api.configurarMinhaLoja({ configId: configId.current, parcial: parcial() });
      await aoSalvar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  if (pedindoPin) {
    return (
      <ComGerente titulo="Salvar o Wi-Fi do cartaz?" linha="O nome e a senha do Wi-Fi só mudam com o PIN de um gerente." botao="Salvar" motivo={false}
        fazer={async (_m, pin) => { await window.api.configurarMinhaLoja({ configId: configId.current, parcial: parcial() }, pin); }}
        aoConcluir={aoSalvar} aoFechar={() => setPedindoPin(false)} />
    );
  }
  return (
    <Dialogo titulo="Personalizar" linha="O que aparece no cartaz impresso." aoEnviar={() => void salvar()}>
      <label className="cli-campo">
        <span className="cli-rotulo">Título do cartaz</span>
        <input type="text" autoFocus maxLength={60} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      </label>
      <label className="cli-campo">
        <span className="cli-rotulo">Subtítulo</span>
        <input type="text" maxLength={120} value={subtitulo} onChange={(e) => setSubtitulo(e.target.value)} />
      </label>
      <label className="cli-campo">
        <span className="cli-rotulo">Nome do Wi-Fi</span>
        <input type="text" maxLength={32} autoComplete="off" value={rede} onChange={(e) => setRede(e.target.value)} />
      </label>
      <label className="cli-campo">
        <span className="cli-rotulo">Senha do Wi-Fi</span>
        <input type="text" maxLength={63} autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
      </label>
      <p className="cli-apagado">Com o Wi-Fi, o cartaz traz dois QRs: conectar e pedir. Sem ele, só o do cardápio.</p>
      <ErroTela erro={erro} />
      <div className="cli-botoes">
        <button type="button" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="primario" disabled={ocupado}>Salvar</button>
      </div>
    </Dialogo>
  );
}
