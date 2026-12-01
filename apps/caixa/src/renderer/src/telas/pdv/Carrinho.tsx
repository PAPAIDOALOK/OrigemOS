import { useEffect, useState, type FormEvent } from 'react';
import { ATACADO_PADRAO, atacadoValeEm, type ConfigAtacado, type EscolhaComponente, type EstadoComanda, type Conta, type Produto } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { Icone } from '../../casca/Menu';
import type { FimDaVenda, VendaBalcao } from '../Balcao';
import { ClienteDaComanda } from '../clientes/ParaQuemFicaAConta';
import { PedirDados, useExecutor } from '../comum';

type ItemDaComanda = EstadoComanda['itens'][number];

/** Uma linha do carrinho: os lançamentos iguais (produto, escolhas e observação) somados. */
export interface LinhaCarrinho {
  chave: string; produtoId: string; nome: string; detalhe: string; quantidade: number; totalCentavos: number;
  /** os lançamentos da linha, na ordem em que foram feitos */
  itens: ItemDaComanda[];
}

const chaveDe = (i: ItemDaComanda): string => {
  if (i.escolhasCombo !== null) return `item:${i.id}`; // combo: cada lançamento é uma linha
  const escolhas = Object.keys(i.escolhas).sort().map((g) => [g, [...(i.escolhas[g] ?? [])].sort()]);
  return JSON.stringify([i.produtoId, escolhas, i.observacao]);
};

function detalheDe(p: Produto | undefined, i: ItemDaComanda): string {
  const nomes: string[] = [];
  for (const g of p?.ficha.grupos ?? []) {
    for (const oId of i.escolhas[g.id] ?? []) nomes.push(g.opcoes.find((o) => o.id === oId)?.nome ?? oId);
  }
  if (i.observacao) nomes.push(i.observacao);
  return nomes.join(', ');
}

/** As linhas do carrinho (sem os itens cancelados) e a chave da linha do último lançamento. */
export function linhasDoCarrinho(estado: EstadoComanda, conta: Conta, produtos: Map<string, Produto>): { linhas: LinhaCarrinho[]; ultima: string | null } {
  const contaDoItem = new Map(conta.linhas.map((l) => [l.itemId, l]));
  const porChave = new Map<string, LinhaCarrinho>();
  let ultima: string | null = null;
  for (const i of estado.itens) {
    if (i.cancelado) continue;
    const chave = chaveDe(i);
    const l = contaDoItem.get(i.id);
    const total = l ? l.totalAbertoCentavos + l.totalPagoPorItemCentavos : 0;
    const linha = porChave.get(chave);
    if (linha) {
      linha.quantidade += i.quantidade;
      linha.totalCentavos += total;
      linha.itens.push(i);
    } else {
      const p = produtos.get(i.produtoId);
      porChave.set(chave, {
        chave, produtoId: i.produtoId, nome: p?.nome ?? i.produtoId, detalhe: detalheDe(p, i), quantidade: i.quantidade, totalCentavos: total, itens: [i],
      });
    }
    ultima = chave;
  }
  return { linhas: [...porChave.values()], ultima };
}

/** `17:00` → `17h`, `08:00` → `8h`, `17:30` → `17h30`. */
function hora(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return hhmm;
  return `${Number(m[1])}h${m[2] === '00' ? '' : m[2]}`;
}

/**
 * Selo de atacado do carrinho (print): `Atacado` (sempre), `Atacado até 17h` (dentro do horário) ou
 * `Varejo · atacado volta às 8h` (fora). Sem "atacado para todos", o atacado é só de alguns clientes: sem selo.
 */
export function seloAtacado(cfg: { atacado: ConfigAtacado | null; atacadoParaTodos: boolean } | null, agoraIso: string): { texto: string; vale: boolean } | null {
  if (!cfg || !cfg.atacadoParaTodos) return null;
  const a = cfg.atacado ?? ATACADO_PADRAO;
  if (a.modo !== 'horario' || a.inicio.trim() === a.fim.trim()) return { texto: 'Atacado', vale: true };
  return atacadoValeEm(a, agoraIso)
    ? { texto: `Atacado até ${hora(a.fim)}`, vale: true }
    : { texto: `Varejo · atacado volta às ${hora(a.inicio)}`, vale: false };
}

function SeloAtacado() {
  const [cfg, setCfg] = useState<Parameters<typeof seloAtacado>[0]>(null);
  const [agora, setAgora] = useState(() => new Date().toISOString());
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.lerConfigLoja()).then((c) => { if (vivo) setCfg(c); }, () => {});
    const t = setInterval(() => setAgora(new Date().toISOString()), 30_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  const selo = seloAtacado(cfg, agora);
  if (!selo) return null;
  return (
    <span className={`pdv-selo-atacado${selo.vale ? ' vale' : ''}`}>
      <Icone nome="relogio" />{selo.texto}
    </span>
  );
}

const textoItens = (n: number): string => `${n} ${n === 1 ? 'item' : 'itens'}`;
const textoUnidades = (n: number): string => `${n} ${n === 1 ? 'unidade' : 'unidades'}`;

/** Coluna da direita do PDV: a venda de balcão aberta, com cancelar item e o TOTAL. */
export function Carrinho({ venda, produtos }: { venda: VendaBalcao; produtos: Map<string, Produto> }) {
  const { estado, conta } = venda;
  const ex = useExecutor(venda.recarregar);
  const [cancelando, setCancelando] = useState<LinhaCarrinho | null>(null);
  const { linhas } = estado && conta ? linhasDoCarrinho(estado, conta, produtos) : { linhas: [] };
  const quantidade = linhas.reduce((t, l) => t + l.quantidade, 0);

  // a linha pode sumir (outra tela cancelou ou a venda acabou)
  useEffect(() => { if (!estado) setCancelando(null); }, [estado]);

  async function cancelar(linha: LinhaCarrinho, d: { motivo: string; pin: string | undefined }) {
    for (const i of linha.itens) {
      const id = await ex.executar(`cancelar_item:${i.id}`, () => ({ tipo: 'cancelar_item', comandaId: venda.comandaId, itemId: i.id, motivo: d.motivo }), d.pin);
      if (!id) return;
    }
    setCancelando(null);
  }

  return (
    <aside className="pdv-carrinho" aria-label="Carrinho">
      <div className="pdv-carrinho-topo">
        <h2 className="pdv-carrinho-titulo">Carrinho</h2>
        <p className="pdv-carrinho-conta"><span>{textoItens(quantidade)}</span><SeloAtacado /></p>
        {estado && <ClienteDaComanda estado={estado} recarregar={venda.recarregar} />}
      </div>
      <div className="pdv-carrinho-corpo">
        {cancelando && (
          <PedirDados titulo={`Cancelar item: ${cancelando.quantidade}x ${cancelando.nome}`} motivo pin ocupado={ex.ocupado}
            aoVoltar={() => { setCancelando(null); ex.limparErro(); }} aoConfirmar={(d) => void cancelar(cancelando, d)} />
        )}
        {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
        {linhas.length === 0 ? (
          <div className="pdv-carrinho-vazio">
            {venda.fim && <FimVenda fim={venda.fim} />}
            <p>Selecione produtos para adicionar à venda.</p>
          </div>
        ) : (
          <ul className="pdv-carrinho-itens" aria-label="Itens do carrinho">
            {linhas.map((l) => (
              <li key={l.chave}>
                <span className="pdv-item-qtd">{l.quantidade}x</span>
                <span className="pdv-item-nome">{l.nome}{l.detalhe && <small>{l.detalhe}</small>}</span>
                <span className="pdv-item-preco">{reais(l.totalCentavos)}</span>
                <button type="button" className="pdv-item-cancelar" aria-label={`Cancelar item: ${l.nome}`} title="Cancelar item"
                  onClick={() => { ex.limparErro(); setCancelando(l); }}><Icone nome="lixeira" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="pdv-carrinho-total">
        <span>TOTAL</span>
        <strong>{reais(conta?.totalCentavos ?? 0)}</strong>
      </div>
    </aside>
  );
}

function FimVenda({ fim }: { fim: FimDaVenda }) {
  return fim.situacao === 'fechada'
    ? <p className="ok" role="status">{`Venda concluída · Total ${reais(fim.totalCentavos)}`}</p>
    : <p className="pdv-venda-cancelada" role="status">Venda cancelada</p>;
}

/**
 * Lançamentos a cancelar para tirar `tirar` unidades da linha: os mais recentes primeiro, cada um inteiro
 * (cancelar item cancela o lançamento todo); pagos ficam. null se não somam exatamente.
 */
export function paraCancelar(itens: ItemDaComanda[], tirar: number): ItemDaComanda[] | null {
  const escolhidos: ItemDaComanda[] = [];
  let falta = tirar;
  for (const i of [...itens].reverse()) {
    if (falta === 0) break;
    if (i.pagas.length > 0 || i.quantidade > falta) continue;
    escolhidos.push(i);
    falta -= i.quantidade;
  }
  return falta === 0 ? escolhidos : null;
}

/** As escolhas do combo de mais `n` unidades: o bloco da primeira unidade repetido. */
function maisEscolhasCombo(i: ItemDaComanda, n: number): EscolhaComponente[] | null {
  if (i.escolhasCombo === null) return null;
  const porUnidade = i.escolhasCombo.length / i.quantidade;
  const bloco = i.escolhasCombo.slice(0, porUnidade);
  return Array.from({ length: n }, () => structuredClone(bloco)).flat();
}

/**
 * `*` Mudar quantidade da última linha: para mais, lança as unidades que faltam (iguais à linha);
 * para menos, cancela lançamentos inteiros dela (com motivo e PIN, como cancelar item). Se não dá, diz o motivo.
 */
export function MudarQuantidade({ venda, linha, aoFechar }: { venda: VendaBalcao; linha: LinhaCarrinho; aoFechar: () => void }) {
  const ex = useExecutor(venda.recarregar);
  const [texto, setTexto] = useState(String(linha.quantidade));
  const [erro, setErro] = useState<string | null>(null);
  const [cancelar, setCancelar] = useState<ItemDaComanda[] | null>(null);
  const [lancando, setLancando] = useState(false);

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (lancando) return;
    setErro(null);
    const nova = Number(texto.trim());
    if (texto.trim() === '' || !Number.isInteger(nova) || nova < 0) { setErro('Quantidade inválida'); return; }
    if (nova === linha.quantidade) { aoFechar(); return; }
    if (nova > linha.quantidade) {
      const modelo = linha.itens[linha.itens.length - 1]!;
      const n = nova - linha.quantidade;
      setLancando(true);
      try {
        await venda.lancar([{
          id: crypto.randomUUID(), produtoId: modelo.produtoId, quantidade: n, escolhas: structuredClone(modelo.escolhas),
          observacao: modelo.observacao, escolhasCombo: maisEscolhasCombo(modelo, n),
        }]);
        aoFechar();
      } catch (err) {
        setErro(msgErro(err));
      } finally {
        setLancando(false);
      }
      return;
    }
    const itens = paraCancelar(linha.itens, linha.quantidade - nova);
    if (!itens) {
      setErro(`Não dá para deixar ${nova}: as unidades foram lançadas juntas (ou já pagas) e só saem inteiras. Cancele o item e lance de novo.`);
      return;
    }
    setCancelar(itens);
  }

  async function cancelarUnidades(d: { motivo: string; pin: string | undefined }) {
    for (const i of cancelar ?? []) {
      const id = await ex.executar(`cancelar_item:${i.id}`, () => ({ tipo: 'cancelar_item', comandaId: venda.comandaId, itemId: i.id, motivo: d.motivo }), d.pin);
      if (!id) return;
    }
    aoFechar();
  }

  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="pdv-janela pdv-janela-pequena tela" role="dialog" aria-modal="true" aria-labelledby="janela-qtd-titulo">
        <button type="button" className="pdv-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        <h2 id="janela-qtd-titulo" className="pdv-janela-titulo">Mudar quantidade</h2>
        <p className="pdv-janela-linha"><strong>{linha.nome}</strong>{linha.detalhe && ` (${linha.detalhe})`}</p>
        {cancelar ? (
          <PedirDados titulo={`Cancelar ${textoUnidades(cancelar.reduce((t, i) => t + i.quantidade, 0))}`}
            motivo pin ocupado={ex.ocupado} aoVoltar={() => { setCancelar(null); ex.limparErro(); }} aoConfirmar={(d) => void cancelarUnidades(d)} />
        ) : (
          <form className="form" onSubmit={(e) => void confirmar(e)}>
            <label>Quantidade
              <input type="number" min={0} step={1} inputMode="numeric" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <div className="acoes">
              <button type="submit" className="primario" disabled={lancando}>Confirmar</button>
              <button type="button" onClick={aoFechar}>Voltar</button>
            </div>
          </form>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
      </div>
    </div>
  );
}
