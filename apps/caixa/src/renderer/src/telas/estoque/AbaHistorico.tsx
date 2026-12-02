import { useEffect, useMemo, useState } from 'react';
import type { Insumo, Movimento, TipoMovimento } from '@origem/core';
import { ehVendaDeTeste, normalize } from '@origem/core';
import { fmtDif, msgErro } from '../formato';
import { IconeEst } from './BarraEstoque';
import { ESTE_MES, intervaloDoPeriodo, SeletorPeriodo, type PeriodoEscolhido } from './Periodo';

const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: 'entrada', rotulo: 'Entrada' },
  { valor: 'venda', rotulo: 'Venda' },
  { valor: 'perda', rotulo: 'Perda' },
  { valor: 'ajuste_contagem', rotulo: 'Ajuste de contagem' },
  { valor: 'abertura_garrafa', rotulo: 'Abertura de garrafa' },
  { valor: 'producao', rotulo: 'Produção' },
];
const rotuloTipo = (t: TipoMovimento) => TIPOS.find((x) => x.valor === t)?.rotulo ?? t;
/** vendas do "Simular venda" (referência teste:<uuid>) aparecem como tais */
function rotuloMovimento(m: Movimento): string {
  if (!ehVendaDeTeste(m.referencia)) return rotuloTipo(m.tipo);
  return m.tipo === 'venda' ? 'Venda de teste' : `${rotuloTipo(m.tipo)} (venda de teste)`;
}

export const POR_PAGINA = 200;

function textoMovimento(m: Movimento, i: Insumo | undefined): string {
  const unidade = i?.tipo === 'garrafa' ? (m.parte === 'aberta' ? 'ml' : 'un') : (i?.unidade ?? '');
  return `${fmtDif(m.quantidade)} ${unidade}`.trim();
}

/**
 * Aba Histórico: uma linha por movimento de estoque no período (padrão `Este mês`: do dia 1 até agora, sem limite superior).
 * O módulo é Insumos: os movimentos de venda guardam o insumo gasto e a venda (não o produto), então não há
 * como listar por produto sem mudar a regra de negócio.
 */
export function AbaHistorico() {
  const [todos, setTodos] = useState<Insumo[]>([]);
  const [movimentos, setMovimentos] = useState<Movimento[] | null>(null);
  const [periodo, setPeriodo] = useState<PeriodoEscolhido>(ESTE_MES);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Este mês e Últimos 90 dias não têm limite superior (o que for lançado com a aba aberta aparece); o `ate` do servidor
  // é inclusivo, então o fim exclusivo recua 1 ms. Datas incompletas ou invertidas não consultam.
  const intervalo = useMemo(() => {
    const i = intervaloDoPeriodo(periodo, new Date(), true);
    if (!i) return null;
    return i.ate === undefined ? { de: i.de } : { de: i.de, ate: new Date(new Date(i.ate).getTime() - 1).toISOString() };
  }, [periodo]);

  // busca que acha um insumo só: o servidor já traz só os movimentos dele (não depende da página carregada)
  const termo = normalize(busca.trim());
  const insumoUnico = useMemo(() => {
    if (termo === '') return undefined;
    const achados = todos.filter((i) => normalize(i.nome).includes(termo));
    return achados.length === 1 ? achados[0]!.id : undefined;
  }, [todos, termo]);

  const filtro = useMemo(() => {
    if (!intervalo) return null;
    const f: { tipo?: TipoMovimento; insumoId?: string; de: string; ate?: string } = { ...intervalo };
    if (tipo) f.tipo = tipo as TipoMovimento;
    if (insumoUnico) f.insumoId = insumoUnico;
    return f;
  }, [intervalo, tipo, insumoUnico]);

  useEffect(() => {
    window.api.listarInsumos().then(setTodos, (e: unknown) => setErro(msgErro(e)));
  }, []);

  // primeira página a cada mudança de filtro (mais recentes primeiro)
  useEffect(() => {
    if (!filtro) return;
    setErro(null);
    let vivo = true;
    window.api.listarMovimentos({ ...filtro, limite: POR_PAGINA, offset: 0 }).then(
      (l) => { if (vivo) { setMovimentos(l); setTemMais(l.length === POR_PAGINA); } },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, [filtro]);

  async function carregarMais() {
    if (carregando || movimentos === null || !filtro) return;
    setCarregando(true);
    try {
      const l = await window.api.listarMovimentos({ ...filtro, limite: POR_PAGINA, offset: movimentos.length });
      setMovimentos((atual) => [...(atual ?? []), ...l]);
      setTemMais(l.length === POR_PAGINA);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setCarregando(false);
    }
  }

  const porId = new Map(todos.map((i) => [i.id, i]));
  const nomeDe = (m: Movimento) => porId.get(m.insumoId)?.nome ?? m.insumoId;
  const visiveis = (movimentos ?? []).filter((m) => termo === '' || normalize(nomeDe(m)).includes(termo));

  return (
    <div className="est-historico">
      <div className="est-barra">
        <label className="est-busca">
          <IconeEst nome="busca" />
          <input type="search" aria-label="Buscar" placeholder="Buscar pelo nome do produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <label className="est-chip">
          <span className="est-chip-rotulo">Módulo</span>
          <select aria-label="Módulo" defaultValue="insumos">
            <option value="insumos">Insumos</option>
          </select>
        </label>
        <label className="est-chip">
          <span className="est-chip-rotulo">Tipo</span>
          <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos</option>
            {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
          </select>
        </label>
      </div>
      <SeletorPeriodo valor={periodo} aoMudar={setPeriodo} />
      {erro && <p className="erro" role="alert">{erro}</p>}
      {movimentos === null ? null : visiveis.length === 0 ? (
        <div className="est-vazio">Nenhuma movimentação com estes filtros. Amplie o período ou troque o módulo.</div>
      ) : (
        <table className="tabela est-tabela">
          <thead><tr><th>Data</th><th>Insumo</th><th>Tipo</th><th>Quantidade</th><th>Motivo</th></tr></thead>
          <tbody>
            {visiveis.map((m) => (
              <tr key={m.id}>
                <td>{new Date(m.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td>{nomeDe(m)}</td>
                <td>{rotuloMovimento(m)}</td>
                <td>{textoMovimento(m, porId.get(m.insumoId))}</td>
                <td>{m.tipo === 'perda' && m.referencia ? m.referencia.replace(/^perda:/, '') : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {temMais && <button type="button" disabled={carregando} onClick={() => void carregarMais()}>Carregar mais</button>}
    </div>
  );
}
