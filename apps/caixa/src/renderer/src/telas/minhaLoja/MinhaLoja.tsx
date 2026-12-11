import { useCallback, useEffect, useRef, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { EstadoDaLojaOnline, MinhaLojaDados } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco, useRecarregar } from '../financeiro/pecas';
import { AbaBalcao } from './AbaBalcao';
import { AbaCategorias } from './AbaCategorias';
import { AbaGaleria } from './AbaGaleria';
import { AbaLojaOnline } from './AbaLojaOnline';
import { TaxaEArea } from './TaxaEArea';
import { Interruptor } from './pecas';
import '../telas.css';
import '../relatorios/relatorios.css';
import './minhaLoja.css';

/** o estado da nuvem é relido a cada 10 s (cardápio publicado, último pedido, erro) */
const RELER_NUVEM_MS = 10_000;
export const MSG_LIGAR_SEM_NUVEM = 'Conecte à nuvem (aba Loja online) para poder ligar a loja online';

/** As abas, na ordem do print. */
const ABAS = ['Balcão', 'Loja online', 'Categorias', 'Galeria de imagens'] as const;
type Aba = (typeof ABAS)[number];
const ICONE_ABA: Record<Aba, string> = {
  'Balcão': 'M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8',
  'Loja online': 'M5.5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 17.5 9 9h5l2 4.5M8 6h3',
  'Categorias': 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01',
  'Galeria de imagens': 'M3 3h18v18H3zM3 16l5-5 4 4 3-3 6 6M9 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
};

/**
 * Minha loja (print `Minha Loja.PNG`, na paleta do Origem): as pílulas Balcão · Loja online · Categorias · Galeria de
 * imagens e o interruptor `Ligar loja online` no canto, que só liga depois de conectar à nuvem (o assistente fica na aba
 * Loja online, sempre visível). Taxa e área de entrega abre como página, sem as pílulas.
 */
export function MinhaLoja({ aoAbrirModulo = () => {}, aoAbrirPedido = () => {} }: {
  aoAbrirModulo?: (id: 'equipe' | 'promocoes') => void; aoAbrirPedido?: (comandaId: string) => void;
}) {
  const [aba, setAba] = useState<Aba>('Balcão');
  const [taxa, setTaxa] = useState(false);
  const [dados, setDados] = useState<MinhaLojaDados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nuvem, setNuvem] = useState<EstadoDaLojaOnline | null>(null);
  const configId = useRef(crypto.randomUUID());

  const carregar = useCallback(async () => {
    try {
      setDados(await window.api.minhaLoja());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  const recarregar = useRecarregar(carregar, null);
  const carregarNuvem = useCallback(async () => {
    try {
      setNuvem(await window.api.nuvemEstado());
    } catch {
      // falha passageira: fica o último estado bom (antes da primeira leitura, "não conectada")
    }
  }, []);
  useEffect(() => {
    void carregarNuvem();
    const t = setInterval(() => { if (!document.hidden) void carregarNuvem(); }, RELER_NUVEM_MS);
    return () => clearInterval(t);
  }, [carregarNuvem]);

  const ligada = dados?.config.lojaOnlineLigada ?? false;
  async function gravarLigada(valor: boolean) {
    try {
      await window.api.configurarMinhaLoja({ configId: configId.current, parcial: { lojaOnlineLigada: valor } });
      configId.current = crypto.randomUUID();
      await recarregar();
    } catch (e) {
      setErro(msgErro(e));
    }
  }
  const conectada = nuvem?.conectado ?? false;

  // Taxa e área de entrega é uma página inteira (sem as pílulas), como no print; o "‹" do topo e o Voltar saem dela
  if (taxa && dados) {
    return (
      <div className="tela relatorios minha-loja">
        <TaxaEArea config={dados.config} aoVoltar={() => setTaxa(false)} aoSalvar={recarregar} />
      </div>
    );
  }

  return (
    <div className="tela relatorios minha-loja">
      <div className="mloja-topo">
        <div className="rel-abas" role="tablist" aria-label="Minha loja">
          {ABAS.map((a) => (
            <button key={a} type="button" role="tab" aria-selected={a === aba} className={`rel-aba${a === aba ? ' ativa' : ''}`} onClick={() => setAba(a)}>
              <Traco d={ICONE_ABA[a]} />{a}
            </button>
          ))}
        </div>
        <label className={`mloja-ativar${ligada ? ' ligada' : ''}`} title={conectada ? undefined : MSG_LIGAR_SEM_NUVEM}>
          <Traco d={ICONE_ABA['Loja online']} />
          <span>{ligada ? 'Loja online ligada' : 'Ligar loja online'}</span>
          <Interruptor ligado={ligada} nome="Ligar loja online" desabilitado={dados === null || (!conectada && !ligada)}
            aoMudar={(v) => void gravarLigada(v)} />
        </label>
      </div>
      <ErroTela erro={erro} />
      {dados === null ? (!erro && <p className="rel-apagado">Carregando…</p>)
        : aba === 'Balcão' ? <AbaBalcao dados={dados} recarregar={recarregar} />
        : aba === 'Categorias' ? <AbaCategorias />
        : aba === 'Galeria de imagens' ? <AbaGaleria />
        : <AbaLojaOnline dados={dados} recarregar={recarregar} aoAbrirTaxa={() => setTaxa(true)} aoAbrirModulo={aoAbrirModulo}
          aoAbrirPedido={aoAbrirPedido} nuvem={nuvem} recarregarNuvem={carregarNuvem} />}
    </div>
  );
}
