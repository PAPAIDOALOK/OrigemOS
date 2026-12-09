import { useCallback, useMemo, useState } from 'react';
import { msgErro, reais } from '@origem/ui';
import type { ItemCatalogoBalcao } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco, TRACOS, useRecarregar } from '../financeiro/pecas';
import { Interruptor } from './pecas';
import { QuadroFoto } from './useFoto';

export const MSG_POR_PESO = 'Vendido por peso: só no caixa';
const TODAS = '';
const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Catálogo do balcão: os produtos ativos, com a busca (nome ou código de barras), o filtro de categoria, `Ativos (N)` e
 * `Mostrar esgotados`. O interruptor "no cardápio" grava a visibilidade do balcão (padrão ligado); o produto por peso
 * nunca vai ao cardápio. A foto vem da Galeria de imagens (sem foto, a inicial).
 */
export function CatalogoBalcao() {
  const [itens, setItens] = useState<ItemCatalogoBalcao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState(TODAS);
  const [esgotados, setEsgotados] = useState(true);

  const carregar = useCallback(async () => {
    try {
      setItens(await window.api.catalogoBalcao());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  const recarregar = useRecarregar(carregar, null);

  async function ligar(item: ItemCatalogoBalcao, valor: boolean) {
    setItens((l) => l && l.map((x) => (x.produtoId === item.produtoId ? { ...x, noBalcao: valor } : x)));
    try {
      await window.api.definirVisibilidade({ visId: crypto.randomUUID(), produtoId: item.produtoId, balcao: valor });
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
      await recarregar();
    }
  }

  const categorias = useMemo(() => [...new Set((itens ?? []).map((i) => i.categoria))], [itens]);
  const visiveis = (itens ?? []).filter((i) => {
    if (!esgotados && i.esgotado) return false;
    if (categoria !== TODAS && i.categoria !== categoria) return false;
    const q = norm(busca.trim());
    return q === '' || norm(i.nome).includes(q) || (i.codigo ?? '').includes(busca.trim());
  });

  return (
    <section className="mloja-bloco" aria-labelledby="mloja-catalogo-titulo">
      <div className="mloja-bloco-topo">
        <div>
          <h2 id="mloja-catalogo-titulo" className="mloja-bloco-titulo">Catálogo do balcão</h2>
          <p className="mloja-bloco-sub">{itens ? `${itens.filter((i) => i.noBalcao && !i.porPeso).length} de ${itens.length} produto(s) no cardápio · tire do ar o que não quer mostrar` : ''}</p>
        </div>
      </div>
      <div className="mloja-filtros">
        <label className="rel-busca">
          <Traco d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" />
          <input type="search" aria-label="Buscar produto" placeholder="Buscar por nome ou código de barras..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value={TODAS}>Todas as categorias</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className="mloja-chip ativa">{`Ativos (${itens?.length ?? 0})`}</span>
        <button type="button" role="switch" aria-checked={esgotados} className={`mloja-chip${esgotados ? ' ativa' : ''}`} onClick={() => setEsgotados((v) => !v)}>
          <Traco d={TRACOS.filtro} />Mostrar esgotados
        </button>
      </div>
      <ErroTela erro={erro} />
      {itens === null && !erro && <p className="mloja-apagado">Carregando…</p>}
      {itens !== null && visiveis.length === 0 && <p className="mloja-apagado">Nenhum produto encontrado.</p>}
      {visiveis.length > 0 && (
        <ul className="mloja-produtos">
          {visiveis.map((i) => (
            <li key={i.produtoId} className="mloja-produto">
              <QuadroFoto produtoId={i.produtoId} nome={i.nome} />
              <div className="mloja-produto-nome">
                <strong>{i.nome}</strong>
                <span className="mloja-apagado">{i.categoria}{i.esgotado ? ' · esgotado' : ''}</span>
              </div>
              <span className="mloja-produto-preco">{reais(i.precoCentavos)}</span>
              {i.porPeso
                ? <span className="mloja-apagado mloja-por-peso">{MSG_POR_PESO}</span>
                : (
                  <span className="mloja-produto-no-cardapio">
                    <span className="mloja-apagado">no cardápio</span>
                    <Interruptor ligado={i.noBalcao} nome={`No cardápio: ${i.nome}`} aoMudar={(v) => void ligar(i, v)} />
                  </span>
                )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
