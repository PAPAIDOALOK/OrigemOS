import { useEffect, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { EstadoDaLojaOnline, ResultadoConferir } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Dialogo } from '../financeiro/Dialogos';

/** O que cada resposta de "Conferir" diz, em linguagem simples (a mesma da linha de estado da aba). */
export const MSG_CONFERIR: Record<ResultadoConferir, string> = {
  ok: 'Tudo certo: a nuvem respondeu e o banco está pronto.',
  sem_internet: 'Sem internet: os pedidos esperam na nuvem',
  sem_tabelas: 'Falta preparar o banco (passo 3)',
  chave_invalida: 'Chave inválida: confira o passo 2',
};

export const LINKS_NUVEM = {
  supabaseConta: 'https://supabase.com/dashboard/sign-up',
  supabaseProjeto: 'https://supabase.com/dashboard/new',
  supabaseChaves: 'https://supabase.com/dashboard/project/_/settings/api',
  supabaseSql: 'https://supabase.com/dashboard/project/_/sql/new',
  cloudflareConta: 'https://dash.cloudflare.com/sign-up',
  cloudflarePaginas: 'https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages',
} as const;

const TITULOS = ['Criar a conta e o projeto', 'Colar as chaves', 'Preparar o banco', 'Preparar o site'] as const;
export type Passo = 1 | 2 | 3 | 4;

/** O passo em que o assistente abre: onde o dono parou (sem conexão: o 1; sem tabelas: o 3; conectado: o 4). */
export function passoInicial(e: EstadoDaLojaOnline | null): Passo {
  if (!e?.conectado) return 1;
  return e.erro === 'sem_tabelas' ? 3 : 4;
}

/**
 * "Conectar à nuvem": o assistente de 4 passos (Supabase e Cloudflare Pages). As chaves e o PIN de gerente ficam só neste
 * modal; quem guarda as chaves é o main, criptografado, e a `service_role` nunca volta para a tela.
 */
export function ConectarNuvem({ estado, aoMudar, aoFechar, abrirEm }: {
  estado: EstadoDaLojaOnline | null; aoMudar: () => Promise<void>; aoFechar: () => void;
  /** abre direto neste passo (o "Atualize o site" abre no 4) */
  abrirEm?: Passo;
}) {
  const [passo, setPasso] = useState<Passo>(() => abrirEm ?? passoInicial(estado));
  const [url, setUrl] = useState('');
  const [anon, setAnon] = useState('');
  const [servico, setServico] = useState('');
  const [pin, setPin] = useState('');
  const [site, setSite] = useState(estado?.site ?? '');
  const [pasta, setPasta] = useState<string | null>(null);
  const [sql, setSql] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoConferir | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (passo !== 3 || sql !== null) return;
    let vivo = true;
    Promise.resolve().then(() => window.api.sqlDaLojaOnline()).then((t) => { if (vivo) setSql(t); }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [passo, sql]);

  const ir = (p: Passo) => { setPasso(p); setErro(null); setAviso(null); };
  /** roda uma ação do passo: trava o duplo clique e mostra o erro da API como ela veio */
  async function rodar(acao: () => Promise<void>) {
    if (ocupado) return;
    setErro(null);
    setAviso(null);
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }
  const abrirLink = (l: string) => void rodar(() => window.api.abrirLinkExterno(l));

  const salvarChaves = () => rodar(async () => {
    const r = await window.api.conectarNuvem({ url: url.trim(), anon: anon.trim(), servico: servico.trim() }, pin.trim());
    setPin('');
    setServico(''); // a chamada não lançou: as chaves foram salvas (qualquer que seja o resultado da conferência)
    await aoMudar();
    setResultado(r);
    if (r === 'chave_invalida' || r === 'sem_internet') { setErro(MSG_CONFERIR[r]); return; }
    ir(3);
  });
  const conferir = () => rodar(async () => {
    const r = await window.api.conferirNuvem();
    setResultado(r);
    await aoMudar();
  });
  const copiarSql = () => rodar(async () => {
    if (sql === null) return;
    await navigator.clipboard.writeText(sql);
    setAviso('SQL copiado. Cole no SQL Editor do Supabase e clique em Run.');
  });
  const prepararSite = () => rodar(async () => {
    const pastaDoSite = await window.api.prepararSite(pin.trim());
    setPin('');
    if (pastaDoSite === null) { setAviso('Nenhuma pasta escolhida.'); return; }
    setPasta(pastaDoSite);
    // a versão do site preparado mudou: o "Atualize o site" da aba some
    await aoMudar();
  });
  const salvarEndereco = () => rodar(async () => {
    await window.api.definirEnderecoSite(site.trim(), pin.trim());
    setPin('');
    await aoMudar();
    aoFechar();
  });

  const preparado = pasta !== null || !!estado?.site;
  /** Enter no formulário faz o que o botão principal do passo faz */
  const enviar = () => {
    if (passo === 1) ir(2);
    else if (passo === 2) void salvarChaves();
    else if (passo === 3) void conferir();
    else if (!preparado) void prepararSite();
    else void salvarEndereco();
  };

  const campoPin = (
    <label className="cli-campo">
      <span className="cli-rotulo">PIN do gerente</span>
      <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
    </label>
  );
  const link = (rotulo: string, endereco: string) => (
    <button type="button" className="mloja-link" onClick={() => abrirLink(endereco)}>{rotulo} ›</button>
  );

  return (
    <Dialogo titulo="Conectar à nuvem" linha={`Passo ${passo} de 4 · ${TITULOS[passo - 1]}`} aoEnviar={enviar}>
      <button type="button" className="mloja-x" aria-label="Fechar janela" onClick={aoFechar}>×</button>

      {passo === 1 && (
        <div className="mloja-nuvem-passo">
          <p>Criar a conta grátis no Supabase e um projeto.</p>
          <p className="cli-apagado">É nele que ficam o cardápio publicado e os pedidos da loja online. Escolha um nome (por exemplo, origem-porcoes), uma senha para o banco e a região mais perto de você.</p>
          <div className="mloja-nuvem-links">
            {link('Criar a conta no Supabase', LINKS_NUVEM.supabaseConta)}
            {link('Criar um projeto', LINKS_NUVEM.supabaseProjeto)}
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="mloja-nuvem-passo">
          <p>Colar no caixa a &quot;Project URL&quot;, a &quot;anon key&quot; e a &quot;service_role key&quot;. Elas ficam guardadas só neste computador, criptografadas pelo próprio sistema (Windows, Mac ou Linux).</p>
          <div className="mloja-nuvem-links">{link('Onde achar as chaves (Project Settings › API)', LINKS_NUVEM.supabaseChaves)}</div>
          <label className="cli-campo">
            <span className="cli-rotulo">Project URL</span>
            <input type="text" autoComplete="off" placeholder="https://xxxx.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          <label className="cli-campo">
            <span className="cli-rotulo">anon key</span>
            <input type="text" autoComplete="off" value={anon} onChange={(e) => setAnon(e.target.value)} />
          </label>
          <label className="cli-campo">
            <span className="cli-rotulo">service_role key</span>
            <input type="password" autoComplete="off" value={servico} onChange={(e) => setServico(e.target.value)} />
          </label>
          {campoPin}
          <p className="cli-apagado">Salvar pede o PIN de um gerente.</p>
        </div>
      )}

      {passo === 3 && (
        <div className="mloja-nuvem-passo">
          <p>Preparar o banco: copie o SQL, cole no SQL Editor do Supabase, clique em Run e volte para conferir.</p>
          <div className="mloja-nuvem-links">{link('Abrir o SQL Editor do Supabase', LINKS_NUVEM.supabaseSql)}</div>
          <textarea className="mloja-nuvem-sql" readOnly aria-label="SQL do banco da loja online" rows={8} value={sql ?? 'Carregando…'} />
          <div className="mloja-botoes">
            <button type="button" disabled={sql === null || ocupado} onClick={() => void copiarSql()}>Copiar o SQL</button>
            <button type="button" className="primario" disabled={ocupado} onClick={() => void conferir()}>Conferir</button>
          </div>
          {resultado !== null && (
            <p className={resultado === 'ok' ? 'ok' : 'erro'} role={resultado === 'ok' ? 'status' : 'alert'}>{MSG_CONFERIR[resultado]}</p>
          )}
        </div>
      )}

      {passo === 4 && (
        <div className="mloja-nuvem-passo">
          <p>Preparar o site: o caixa copia o site da loja, já apontando para o seu projeto, para uma pasta que você escolher.</p>
          {campoPin}
          <div className="mloja-botoes">
            <button type="button" className={preparado ? '' : 'primario'} disabled={ocupado} onClick={() => void prepararSite()}>Escolher pasta e preparar o site</button>
          </div>
          {pasta !== null && <p className="ok" role="status">Site preparado em {pasta}</p>}
          {preparado && (
            <>
              <ol className="mloja-nuvem-lista">
                <li>No Cloudflare, abra Workers e Pages, clique em Criar e escolha Pages › Upload assets.</li>
                <li>Dê um nome ao projeto (por exemplo, origem-porcoes) e arraste a pasta site-loja-online.</li>
                <li>Quando o Cloudflare terminar, cole abaixo o endereço que ele deu.</li>
              </ol>
              <div className="mloja-nuvem-links">
                {link('Criar a conta no Cloudflare', LINKS_NUVEM.cloudflareConta)}
                {link('Abrir o Cloudflare Pages', LINKS_NUVEM.cloudflarePaginas)}
              </div>
              <label className="cli-campo">
                <span className="cli-rotulo">Endereço do site</span>
                <input type="text" autoComplete="off" placeholder="https://origem-porcoes.pages.dev" value={site} onChange={(e) => setSite(e.target.value)} />
              </label>
              <p className="cli-apagado">Pode ser um https://….pages.dev ou qualquer https://. Salvar pede o PIN de um gerente.</p>
            </>
          )}
        </div>
      )}

      <ErroTela erro={erro} />
      {aviso && <p className="ok" role="status">{aviso}</p>}
      <div className="cli-botoes">
        <button type="button" onClick={passo === 1 ? aoFechar : () => ir((passo - 1) as Passo)}>{passo === 1 ? 'Fechar' : 'Voltar'}</button>
        {passo === 1 && <button type="submit" className="primario">Próximo</button>}
        {passo === 2 && <button type="submit" className="primario" disabled={ocupado}>Salvar chaves</button>}
        {/* só com o banco conferido: o passo 4 põe a chave anon num site público */}
        {passo === 3 && <button type="button" disabled={resultado !== 'ok'} onClick={() => ir(4)}>Próximo</button>}
        {passo === 4 && <button type="button" className="primario" disabled={ocupado || !preparado || site.trim() === ''} onClick={() => void salvarEndereco()}>Salvar endereço</button>}
      </div>
    </Dialogo>
  );
}
