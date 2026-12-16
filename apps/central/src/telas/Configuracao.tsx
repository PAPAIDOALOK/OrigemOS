import { useState } from 'react';
import type { Central } from '../central';
import { msg } from '../formato';
import { useCarga } from '../useCarga';

function Formulario({ central, inicial }: { central: Central; inicial: string }) {
  const [zap, setZap] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function salvar() {
    setErro(null);
    setAviso(null);
    const digitos = zap.replace(/\D/g, '');
    try {
      await central.salvarWhatsapp(digitos);
      setZap(digitos);
      setAviso('Salvo');
    } catch (x) {
      setErro(msg(x));
    }
  }

  return (
    <section className="bloco estreito formulario">
      <label htmlFor="zap">WhatsApp de vendas</label>
      <div className="controle"><input id="zap" inputMode="tel" placeholder="5511999999999" value={zap} onChange={(e) => setZap(e.target.value)} /></div>
      <p className="apagado">Com o código do país e o DDD, só números. É para onde vai o "Assinar" do caixa.</p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {aviso && <p className="aviso" role="status">{aviso}</p>}
      <button type="button" className="botao primario" onClick={() => void salvar()}>Salvar</button>
    </section>
  );
}

export function Configuracao({ central }: { central: Central }) {
  const c = useCarga(() => central.config(), central);
  return (
    <>
      <div className="barra-titulo"><h1>Configuração</h1></div>
      {c.erro && <p className="erro" role="alert">{c.erro}</p>}
      {c.dados && <Formulario central={central} inicial={c.dados.whatsappVendas} />}
    </>
  );
}
