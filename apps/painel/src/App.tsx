import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { formatarReais, type Pessoa } from '@origem/core';
import { ErroHttp, type Acesso, type Cliente, type FormaPagamento, type ResumoPainel } from './cliente';

export const INTERVALO_MS = 10_000;

const reais = (c: number): string => formatarReais(c).replace(/ /g, ' ');
const hora = (iso: string): string => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const FORMAS: [FormaPagamento, string][] = [
  ['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Débito'], ['credito', 'Crédito'], ['fiado', 'Fiado'],
];

// ---------- marca e tema ----------

function Logo({ className }: { className?: string }) {
  return (
    <svg className={`logo ${className ?? ''}`} viewBox="0 0 220 64" role="img" aria-label="Origem">
      <circle cx="32" cy="32" r="27" className="logo-marca" />
      <circle cx="32" cy="32" r="12" fill="none" stroke="#fff" strokeWidth="6" />
      <text x="68" y="44"><tspan className="logo-escuro">orig</tspan><tspan className="logo-cor">em</tspan></text>
    </svg>
  );
}

function BotaoTema() {
  const [escuro, setEscuro] = useState(() => document.documentElement.dataset['theme'] === 'dark');
  useEffect(() => {
    document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light';
    try { localStorage.setItem('origem.painel.tema', escuro ? 'dark' : 'light'); } catch { /* sem Storage */ }
  }, [escuro]);
  return (
    <button type="button" className="botao-tema" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={() => setEscuro(!escuro)}>
      {escuro
        ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>}
    </button>
  );
}

// ---------- entrada (pedir acesso → aguardar aprovação → PIN de gerente) ----------

function Entrada({ cliente, acesso, aoMudar, aoEntrar }: {
  cliente: Cliente; acesso: Exclude<Acesso, 'logado'>; aoMudar: () => void; aoEntrar: (p: Pessoa) => void;
}) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setOcupado(true);
    try {
      if (acesso === 'sem_aparelho') {
        await cliente.pedirAcesso(texto.trim());
        setTexto('');
        aoMudar();
      } else if (acesso === 'aprovado') {
        aoEntrar(await cliente.entrar(texto));
      }
    } catch (x) {
      setErro(msg(x));
      if (acesso === 'aprovado') setTexto('');
      if (x instanceof ErroHttp && x.status === 403 && acesso === 'aprovado') aoMudar();
    } finally {
      setOcupado(false);
    }
  }

  let corpo: ReactNode;
  if (acesso === 'pendente') {
    corpo = (
      <>
        <h1>Quase lá</h1>
        <p className="lead">Aprove este aparelho no programa do caixa, em <b>Cadastros → Aparelhos</b>.</p>
        <button type="button" className="enviar" onClick={aoMudar}>Já aprovei</button>
      </>
    );
  } else {
    const pin = acesso === 'aprovado';
    corpo = (
      <>
        <h1>{pin ? 'Bem-vindo de volta' : 'Primeiro acesso'}</h1>
        <p className="lead">{pin ? 'Entre com o PIN de gerente' : 'Dê um nome para este aparelho e peça acesso ao caixa'}</p>
        <form className="formulario" onSubmit={enviar} noValidate>
          <label htmlFor="campo">{pin ? 'PIN' : 'Nome do aparelho'}</label>
          <div className="controle">
            <input
              id="campo" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)}
              {...(pin
                ? { type: 'password', inputMode: 'numeric', autoComplete: 'off', placeholder: '••••' }
                : { type: 'text', placeholder: 'PC do escritório', maxLength: 60 })}
            />
          </div>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button type="submit" className="enviar" disabled={ocupado || texto.trim() === ''}>
            {pin ? 'Entrar' : 'Pedir acesso'}
          </button>
        </form>
      </>
    );
  }

  return (
    <div className="entrada">
      <aside className="vitrine">
        <img className="vitrine-arte" src="./vitrine.svg" alt="" />
        <div className="vitrine-veu" aria-hidden="true" />
        <div className="vitrine-corpo">
          <Logo className="vitrine-logo" />
          <div>
            <p className="chamada">Painel do dono</p>
            <span className="chamada-traco" />
            <p className="frase">Caixa, comandas, mesas e estoque da loja em tempo real, de qualquer aparelho no Wi-Fi.</p>
          </div>
          <p className="rodape">© 2026 Origem Porções</p>
        </div>
      </aside>
      <section className="lado-form">
        <div className="coluna">
          <Logo className="logo-compacto" />
          {corpo}
        </div>
      </section>
    </div>
  );
}

// ---------- painel ----------

function Cartao({ titulo, valor, detalhe, alerta }: { titulo: string; valor: string; detalhe?: string; alerta?: boolean }) {
  return (
    <div className={`cartao${alerta ? ' alerta' : ''}`}>
      <p className="cartao-titulo">{titulo}</p>
      <p className="cartao-valor">{valor}</p>
      {detalhe && <p className="cartao-detalhe">{detalhe}</p>}
    </div>
  );
}

function Painel({ resumo }: { resumo: ResumoPainel }) {
  const { caixa, comandas, estoqueBaixo, mesas } = resumo;
  return (
    <>
      <div className="cartoes">
        <Cartao
          titulo="Recebido no caixa" valor={caixa.aberto ? reais(caixa.recebidoCentavos) : 'Caixa fechado'}
          detalhe={caixa.aberto ? `Aberto às ${hora(caixa.abertaEm)} por ${caixa.operador}` : 'Abra o caixa no programa'}
        />
        <Cartao titulo="Em aberto nas comandas" valor={reais(resumo.abertoCentavos)} detalhe={`${comandas.length} comanda(s) aberta(s)`} />
        <Cartao titulo="Mesas ocupadas" valor={`${mesas.ocupadas} de ${mesas.total}`} />
        <Cartao
          titulo="Estoque baixo" valor={String(estoqueBaixo.length)} alerta={estoqueBaixo.length > 0}
          detalhe={estoqueBaixo.length > 0 ? 'insumo(s) abaixo do mínimo' : 'Tudo acima do mínimo'}
        />
      </div>

      <div className="blocos">
        <section className="bloco">
          <h2>Comandas abertas</h2>
          {comandas.length === 0 ? <p className="vazio">Nenhuma comanda aberta.</p> : (
            <table>
              <thead><tr><th>Comanda</th><th>Aberta</th><th className="num">Itens</th><th className="num">Total</th><th className="num">Falta</th></tr></thead>
              <tbody>
                {comandas.map((c) => (
                  <tr key={c.id}>
                    <td>{c.nome}</td><td>{hora(c.abertaEm)}</td><td className="num">{c.itens}</td>
                    <td className="num">{reais(c.totalCentavos)}</td><td className="num">{reais(c.restanteCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="bloco">
          <h2>Caixa</h2>
          {!caixa.aberto ? <p className="vazio">O caixa está fechado.</p> : (
            <table>
              <tbody>
                {FORMAS.map(([f, nome]) => (
                  <tr key={f}><td>{nome}</td><td className="num">{reais(caixa.porForma[f] ?? 0)}</td></tr>
                ))}
                <tr className="separa"><td>Troco inicial</td><td className="num">{reais(caixa.trocoCentavos)}</td></tr>
                <tr><td>Suprimentos</td><td className="num">{reais(caixa.suprimentosCentavos)}</td></tr>
                <tr><td>Sangrias</td><td className="num">{reais(caixa.sangriasCentavos)}</td></tr>
                <tr className="forte"><td>Dinheiro esperado na gaveta</td><td className="num">{reais(caixa.esperadoDinheiroCentavos)}</td></tr>
              </tbody>
            </table>
          )}
        </section>

        <section className="bloco">
          <h2>Estoque abaixo do mínimo</h2>
          {estoqueBaixo.length === 0 ? <p className="vazio">Nada para repor agora.</p> : (
            <table>
              <thead><tr><th>Insumo</th><th className="num">Tem</th><th className="num">Mínimo</th></tr></thead>
              <tbody>
                {estoqueBaixo.map((i) => (
                  <tr key={i.id}>
                    <td>{i.nome}</td>
                    <td className="num">{i.saldo.toLocaleString('pt-BR')} {i.unidade}</td>
                    <td className="num">{i.minimo.toLocaleString('pt-BR')} {i.unidade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}

export function App({ cliente }: { cliente: Cliente }) {
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [resumo, setResumo] = useState<ResumoPainel | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const conferir = useCallback(() => {
    setErro(null);
    cliente.acesso().then(setAcesso, (e: unknown) => setErro(msg(e)));
  }, [cliente]);
  useEffect(conferir, [conferir]);

  useEffect(() => {
    if (acesso !== 'logado') return;
    let vivo = true;
    const carregar = () => cliente.resumo().then(
      (r) => { if (vivo) { setResumo(r); setErro(null); } },
      (e: unknown) => {
        if (!vivo) return;
        if (e instanceof ErroHttp && (e.status === 401 || e.status === 403)) conferir();
        else setErro(msg(e));
      },
    );
    void carregar();
    const t = setInterval(carregar, INTERVALO_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [acesso, cliente, conferir]);

  if (acesso === null) {
    return (
      <div className="carregando">
        <BotaoTema />
        {erro ? <><p role="alert">{erro}</p><button type="button" className="enviar" onClick={conferir}>Tentar de novo</button></> : <p>Carregando…</p>}
      </div>
    );
  }
  if (acesso !== 'logado') {
    return (
      <>
        <div className="tema-fixo"><BotaoTema /></div>
        <Entrada cliente={cliente} acesso={acesso} aoMudar={conferir} aoEntrar={() => setAcesso('logado')} />
      </>
    );
  }
  const pessoa = cliente.pessoa();
  return (
    <div className="app">
      <header className="topo">
        <Logo className="logo-topo" />
        <div className="topo-acoes">
          {resumo && <span className="atualizado">Atualizado às {hora(resumo.geradoEm)}</span>}
          {pessoa && <span className="quem">{pessoa.nome}</span>}
          <BotaoTema />
          <button type="button" className="sair" onClick={() => { cliente.sair(); setResumo(null); setAcesso('aprovado'); }}>Sair</button>
        </div>
      </header>
      <main className="conteudo">
        {erro && <p className="erro" role="alert">{erro}</p>}
        {resumo ? <Painel resumo={resumo} /> : <p className="vazio">Carregando…</p>}
      </main>
    </div>
  );
}
