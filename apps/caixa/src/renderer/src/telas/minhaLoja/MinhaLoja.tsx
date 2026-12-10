import { useCallback, useRef, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { MinhaLojaDados } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco, useRecarregar } from '../financeiro/pecas';
import { AbaBalcao } from './AbaBalcao';
import { AbaCategorias } from './AbaCategorias';
import { AbaGaleria } from './AbaGaleria';
import { AbaLojaOnline } from './AbaLojaOnline';
import { TaxaEArea } from './TaxaEArea';
import { Aviso, Interruptor } from './pecas';
import '../telas.css';
import '../relatorios/relatorios.css';
import './minhaLoja.css';

export const MSG_LOJA_ONLINE = 'A loja online precisa do Origem na internet. Deixe tudo pronto aqui; ela entra no ar na próxima etapa.';

/** As abas, na ordem do print; a Loja online só aparece com o interruptor ligado. */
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
 * imagens e o interruptor `Ativar loja online` no canto. O interruptor abre o aviso e a escolha fica gravada; a aba Loja
 * online só aparece ligado (e ainda não vai ao ar). Taxa e área de entrega abre como página, sem as pílulas.
 */
export function MinhaLoja({ aoAbrirModulo = () => {} }: { aoAbrirModulo?: (id: 'equipe' | 'promocoes') => void }) {
  const [aba, setAba] = useState<Aba>('Balcão');
  const [taxa, setTaxa] = useState(false);
  const [dados, setDados] = useState<MinhaLojaDados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [avisando, setAvisando] = useState(false);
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

  const ligada = dados?.config.lojaOnlineLigada ?? false;
  async function gravarLigada(valor: boolean) {
    try {
      await window.api.configurarMinhaLoja({ configId: configId.current, parcial: { lojaOnlineLigada: valor } });
      configId.current = crypto.randomUUID();
      if (!valor && aba === 'Loja online') { setAba('Balcão'); setTaxa(false); }
      await recarregar();
    } catch (e) {
      setErro(msgErro(e));
    }
  }
  const abas = ABAS.filter((a) => a !== 'Loja online' || ligada);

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
          {abas.map((a) => (
            <button key={a} type="button" role="tab" aria-selected={a === aba} className={`rel-aba${a === aba ? ' ativa' : ''}`} onClick={() => setAba(a)}>
              <Traco d={ICONE_ABA[a]} />{a}
            </button>
          ))}
        </div>
        <label className={`mloja-ativar${ligada ? ' ligada' : ''}`}>
          <Traco d={ICONE_ABA['Loja online']} />
          <span>Ativar loja online</span>
          <Interruptor ligado={ligada} nome="Ativar loja online" desabilitado={dados === null}
            aoMudar={(v) => { if (v) setAvisando(true); else void gravarLigada(false); }} />
        </label>
      </div>
      <ErroTela erro={erro} />
      {dados === null ? (!erro && <p className="rel-apagado">Carregando…</p>)
        : aba === 'Balcão' ? <AbaBalcao dados={dados} recarregar={recarregar} />
        : aba === 'Categorias' ? <AbaCategorias />
        : aba === 'Galeria de imagens' ? <AbaGaleria />
        : <AbaLojaOnline dados={dados} recarregar={recarregar} aoAbrirTaxa={() => setTaxa(true)} aoAbrirModulo={aoAbrirModulo} />}
      {avisando && (
        <Aviso titulo="Ativar loja online" botao="Entendi" aoFechar={() => { setAvisando(false); void gravarLigada(true); }}>{MSG_LOJA_ONLINE}</Aviso>
      )}
    </div>
  );
}
