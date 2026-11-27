import { useEffect, useMemo, useState } from 'react';
import type { Aviso, Insumo, Movimento, Produto } from '@origem/core';
import { referenciaVendaDeTeste } from '@origem/core';
import { BuscaProdutos } from './BuscaProdutos';
import { fmtNum, msgErro, num, reais } from './formato';
import { MSG_RESTAURANDO } from '../../../shared/api';
import './telas.css';

type Resultado = { movimentos: Movimento[]; avisos: Aviso[]; custoTeoricoCentavos: number };

/** Uma linha por insumo, na ordem em que aparece; aberturas e vendas da mesma garrafa são unidas. */
export function linhasDeBaixa(movimentos: Movimento[], insumos: Map<string, Insumo>): string[] {
  const porInsumo = new Map<string, { abre: number; ml: number; simples: number }>();
  for (const m of movimentos) {
    const a = porInsumo.get(m.insumoId) ?? { abre: 0, ml: 0, simples: 0 };
    if (m.tipo === 'abertura_garrafa') {
      if (m.parte === 'principal') a.abre += -m.quantidade;
    } else if (m.tipo === 'venda') {
      if (m.parte === 'aberta') a.ml += -m.quantidade;
      else a.simples += -m.quantidade;
    }
    porInsumo.set(m.insumoId, a);
  }
  const linhas: string[] = [];
  for (const [id, a] of porInsumo) {
    const ins = insumos.get(id);
    const nome = ins?.nome ?? id;
    const partes: string[] = [];
    if (a.abre > 0) partes.push(a.abre === 1 ? 'abre 1 garrafa fechada' : `abre ${fmtNum(a.abre)} garrafas fechadas`);
    if (a.ml > 0) partes.push(a.abre > 0 ? `−${fmtNum(a.ml)} ml` : `−${fmtNum(a.ml)} ml da garrafa aberta`);
    if (a.simples > 0) partes.push(`−${fmtNum(a.simples)} ${ins?.unidade ?? 'un'}`);
    if (partes.length > 0) linhas.push(`${nome}: ${partes.join(', ')}`);
  }
  return linhas;
}

export const NOTA_VENDA_TESTE = 'Vendas de teste baixam o estoque de verdade. Para corrigir, faça uma contagem.';

function textoAviso(a: Aviso, insumos: Map<string, Insumo>): string {
  if (a.tipo === 'insumo_inexistente') return 'Item da ficha não encontrado';
  return `Sem estoque de ${insumos.get(a.insumoId)?.nome ?? a.insumoId}`;
}

export function SimularVenda({ restaurando = false }: { restaurando?: boolean }) {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [prod, setProd] = useState<Produto | null>(null);
  const [quantidade, setQuantidade] = useState('1');
  const [escolhas, setEscolhas] = useState<Record<string, string[]>>({});
  const [res, setRes] = useState<Resultado | null>(null);
  const [pendente, setPendente] = useState(false);
  const [rev, setRev] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    window.api.listarProdutos().then((l) => setProdutos(l.filter((p) => p.ativo)), (e: unknown) => setMsg({ ok: false, texto: msgErro(e) }));
    window.api.listarInsumos().then(setInsumos, (e: unknown) => setMsg({ ok: false, texto: msgErro(e) }));
  }, []);

  const mapa = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const qtd = num(quantidade);
  const qtdOk = Number.isInteger(qtd) && qtd > 0;
  const faltando = prod?.ficha.grupos.find((g) => (escolhas[g.id]?.length ?? 0) < g.min) ?? null;
  const pronto = prod !== null && faltando === null && qtdOk;

  useEffect(() => {
    setRes(null);
    if (!prod || !pronto) return;
    let vivo = true;
    window.api.simularVenda({ produtoId: prod.id, quantidade: qtd, escolhas }).then(
      (r) => { if (vivo) setRes(r as Resultado); },
      (e: unknown) => { if (vivo) setMsg({ ok: false, texto: msgErro(e) }); },
    );
    return () => { vivo = false; };
  }, [prod, pronto, qtd, escolhas, rev]);

  function escolher(p: Produto) {
    setProd(p);
    setEscolhas({});
    setQuantidade('1');
    setMsg(null);
  }

  function alternar(gId: string, oId: string, max: number) {
    setMsg(null);
    const atual = escolhas[gId] ?? [];
    if (max === 1) { setEscolhas({ ...escolhas, [gId]: [oId] }); return; }
    if (atual.includes(oId)) setEscolhas({ ...escolhas, [gId]: atual.filter((x) => x !== oId) });
    else if (atual.length < max) setEscolhas({ ...escolhas, [gId]: [...atual, oId] });
  }

  async function registrar() {
    if (!prod || !pronto || pendente || restaurando) return;
    setPendente(true);
    try {
      await window.api.registrarVenda({ id: referenciaVendaDeTeste(crypto.randomUUID()), produtoId: prod.id, quantidade: qtd, escolhas });
      setMsg({ ok: true, texto: 'Venda de teste registrada' });
      setRev((v) => v + 1);
    } catch (e) {
      setMsg({ ok: false, texto: msgErro(e) });
    } finally {
      setPendente(false);
    }
  }

  if (!prod) {
    return (
      <section className="tela simular">
        <BuscaProdutos produtos={produtos} aoEscolher={escolher} />
        {msg && <p className={msg.ok ? 'ok' : 'erro'} role="status">{msg.texto}</p>}
      </section>
    );
  }

  return (
    <section className="tela simular">
      <div className="acoes">
        <button type="button" onClick={() => { setProd(null); setRes(null); }}>Trocar produto</button>
      </div>
      <h3>{prod.nome}</h3>
      <label>Quantidade
        <input type="number" min={1} step={1} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
      </label>
      {prod.ficha.grupos.map((g) => (
        <fieldset key={g.id} className="opcoes">
          <legend>{g.nome} (escolha {g.min === g.max ? g.min : `${g.min} a ${g.max}`})</legend>
          {g.min === 0 && g.max === 1 && (
            <label>
              <input type="radio" name={g.id} checked={(escolhas[g.id] ?? []).length === 0} onChange={() => setEscolhas({ ...escolhas, [g.id]: [] })} />
              Nenhum
            </label>
          )}
          {g.opcoes.map((o) => (
            <label key={o.id}>
              <input
                type={g.max === 1 ? 'radio' : 'checkbox'} name={g.id}
                checked={(escolhas[g.id] ?? []).includes(o.id)} onChange={() => alternar(g.id, o.id, g.max)}
              />
              {o.nome}
            </label>
          ))}
        </fieldset>
      ))}
      {!qtdOk && <p className="erro">Quantidade inválida</p>}
      {faltando && <p className="erro">Escolha {faltando.min} em {faltando.nome}</p>}
      {res && (
        <div>
          <ul className="baixas">
            {linhasDeBaixa(res.movimentos, mapa).map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
          </ul>
          {res.avisos.map((a, i) => <p key={i} className="aviso">{textoAviso(a, mapa)}</p>)}
          <p className="resumo">Custo da venda: {reais(res.custoTeoricoCentavos)}</p>
        </div>
      )}
      <p className="nota">{NOTA_VENDA_TESTE}</p>
      <button type="button" className="primario" disabled={!pronto || pendente || restaurando} onClick={() => void registrar()}>
        {restaurando ? MSG_RESTAURANDO : 'Registrar venda de teste'}
      </button>
      {msg && <p className={msg.ok ? 'ok' : 'erro'} role="status">{msg.texto}</p>}
    </section>
  );
}
