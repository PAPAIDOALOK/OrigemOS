import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalize } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { ItemCatalogoBalcao } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco, TRACOS, useRecarregar } from '../financeiro/pecas';
import { Interruptor } from './pecas';
import { QuadroFoto } from './useFoto';

export const MSG_POR_PESO = 'Vendido por peso: só no caixa';
const TODAS = '';

export const MSG_SEM_PRODUTO_ONLINE = 'Nenhum produto nessa categoria.';
const ICONE_CAIXA = 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8';
const ICONE_PROMOCAO = 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM9 9h.01M15 15h.01M15 9l-6 6';

/** "Batata (1kg)" e "Batata (caixa)" têm a mesma base: "Batata". */
const baseDoNome = (nome: string): string => normalize(nome.replace(/\s*[([].*$/, '').trim());

/**
 * Agrupar unidade e pacote: a ordem do balcão não muda; só os vizinhos com o mesmo nome-base ("Batata (1kg)" e "Batata
 * (caixa)") ficam no mesmo grupo. Devolve, para cada item, se ele é variação de quem vem antes.
 */
export function marcarGrupos(itens: ItemCatalogoBalcao[], agrupar: boolean): { item: ItemCatalogoBalcao; variacao: boolean }[] {
  return itens.map((item, k) => ({ item, variacao: agrupar && k > 0 && baseDoNome(item.nome) !== '' && baseDoNome(item.nome) === baseDoNome(itens[k - 1]!.nome) }));
}

/** O catálogo do balcão: o mesmo da loja online, gravando a visibilidade do balcão. */
export const CatalogoBalcao = ({ mostrarEsgotados = true }: { mostrarEsgotados?: boolean }) => (
  <CatalogoDaLoja modo="balcao" mostrarEsgotados={mostrarEsgotados} />
);

/**
 * O catálogo da loja: os produtos ativos, com a busca (nome ou código de barras) e o filtro de categoria. O interruptor
 * grava a visibilidade do balcão ("no cardápio", padrão ligado, com `Mostrar esgotados`, que é a configuração do cardápio do celular) ou da loja online ("no ar", sem
 * mexer no balcão, com `Agrupar unidade e pacote` e `Criar promoção`). O produto por peso nunca vai ao cardápio. A foto
 * vem da Galeria de imagens (sem foto, a inicial).
 */
export function CatalogoDaLoja({ modo, aoCriarPromocao, mostrarEsgotados = true }: {
  modo: 'balcao' | 'online'; aoCriarPromocao?: () => void; mostrarEsgotados?: boolean;
}) {
  const online = modo === 'online';
  const [agrupar, setAgrupar] = useState(false);
  const [itens, setItens] = useState<ItemCatalogoBalcao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState(TODAS);
  const [esgotados, setEsgotados] = useState(mostrarEsgotados);
  useEffect(() => { setEsgotados(mostrarEsgotados); }, [mostrarEsgotados]);
  const esgotadosId = useRef(crypto.randomUUID());

  async function gravarEsgotados(valor: boolean) {
    setEsgotados(valor);
    try {
      await window.api.configurarMinhaLoja({ configId: esgotadosId.current, parcial: { balcao: { mostrarEsgotados: valor } } });
      setErro(null);
    } catch (e) {
      setEsgotados(!valor);
      setErro(msgErro(e));
    } finally {
      esgotadosId.current = crypto.randomUUID();
    }
  }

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
    const campo = online ? 'noOnline' : 'noBalcao';
    setItens((l) => l && l.map((x) => (x.produtoId === item.produtoId ? { ...x, [campo]: valor } : x)));
    try {
      await window.api.definirVisibilidade({ visId: crypto.randomUUID(), produtoId: item.produtoId, ...(online ? { online: valor } : { balcao: valor }) });
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
      await recarregar();
    }
  }

  const categorias = useMemo(() => [...new Set((itens ?? []).map((i) => i.categoria))], [itens]);
  const noAr = (i: ItemCatalogoBalcao) => (online ? i.noOnline : i.noBalcao) && !i.porPeso;
  const filtrados = (itens ?? []).filter((i) => {
    if (!online && !esgotados && i.esgotado) return false;
    if (categoria !== TODAS && i.categoria !== categoria) return false;
    const q = normalize(busca.trim());
    return q === '' || normalize(i.nome).includes(q) || (i.codigo ?? '').includes(busca.trim());
  });
  // agrupar unidade e pacote: só os vizinhos com o mesmo nome-base entram no mesmo grupo; a ordem do balcão não muda
  const visiveis = filtrados;
  const linhas = marcarGrupos(visiveis, online && agrupar);

  return (
    <section className="mloja-bloco" aria-labelledby="mloja-catalogo-titulo">
      <div className="mloja-bloco-topo">
        <div>
          <h2 id="mloja-catalogo-titulo" className="mloja-bloco-titulo">{online ? 'Catálogo da loja online' : 'Catálogo do balcão'}</h2>
          <p className="mloja-bloco-sub">{itens ? (online
            ? `${itens.filter(noAr).length} de ${itens.length} produto(s) · espelho do balcão: tire do ar o que não quer mostrar`
            : `${itens.filter(noAr).length} de ${itens.length} produto(s) no cardápio · tire do ar o que não quer mostrar`) : ''}</p>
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
        {online ? (
          <>
            <button type="button" role="switch" aria-checked={agrupar} className={`mloja-chip${agrupar ? ' ativa' : ''}`} onClick={() => setAgrupar((v) => !v)}>
              <Traco d={TRACOS.filtro} />Agrupar unidade e pacote
            </button>
            <button type="button" className="primario mloja-criar-promocao" onClick={aoCriarPromocao}><Traco d={ICONE_PROMOCAO} />Criar promoção</button>
          </>
        ) : (
          <button type="button" role="switch" aria-checked={esgotados} className={`mloja-chip${esgotados ? ' ativa' : ''}`} onClick={() => void gravarEsgotados(!esgotados)}>
            <Traco d={TRACOS.filtro} />Mostrar esgotados
          </button>
        )}
      </div>
      <ErroTela erro={erro} />
      {itens === null && !erro && <p className="mloja-apagado">Carregando…</p>}
      {itens !== null && visiveis.length === 0 && (online
        ? <div className="mloja-vazio-caixa"><Traco d={ICONE_CAIXA} /><p>{MSG_SEM_PRODUTO_ONLINE}</p></div>
        : <p className="mloja-apagado">Nenhum produto encontrado.</p>)}
      {visiveis.length > 0 && (
        <ul className="mloja-produtos">
          {linhas.map(({ item: i, variacao }) => (
            <li key={i.produtoId} className={`mloja-produto${variacao ? ' variacao' : ''}`} data-variacao={variacao ? 'sim' : undefined}>
              <QuadroFoto produtoId={i.produtoId} nome={i.nome} quando={i.temFoto} />
              <div className="mloja-produto-nome">
                <strong>{i.nome}</strong>
                <span className="mloja-apagado">{i.categoria}{i.esgotado ? ' · esgotado' : ''}</span>
              </div>
              <span className="mloja-produto-preco">{reais(i.precoCentavos)}</span>
              {i.porPeso
                ? <span className="mloja-apagado mloja-por-peso">{MSG_POR_PESO}</span>
                : (
                  <span className="mloja-produto-no-cardapio">
                    <span className="mloja-apagado">{online ? 'no ar' : 'no cardápio'}</span>
                    <Interruptor ligado={online ? i.noOnline : i.noBalcao} nome={`${online ? 'No ar' : 'No cardápio'}: ${i.nome}`} aoMudar={(v) => void ligar(i, v)} />
                  </span>
                )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
