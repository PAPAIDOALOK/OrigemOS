import { useState } from 'react';
import type { Conta, EstadoComanda, ItemLancadoEntrada, Mesa, Pessoa, Produto } from '@origem/core';
import { ComandaView, LancarItem, MapaMesas, msgErro, reais } from '@origem/ui';
import { Fechamento } from './Fechamento';
import { ClienteDaComanda } from './clientes/ParaQuemFicaAConta';
import { PedirDados, rotuloComanda, useAtualizar, useComanda, useExecutor, useNomesInsumos, useRegrasLeveN } from './comum';
import './telas.css';

interface Cadastros { mesas: Mesa[]; produtos: Map<string, Produto>; pessoas: Map<string, Pessoa> }
const SEM_CADASTROS: Cadastros = { mesas: [], produtos: new Map(), pessoas: new Map() };

type Painel =
  | { tipo: 'transferir'; destinoId: string | null; juntar: boolean }
  | { tipo: 'trocar_mesa' }
  | { tipo: 'renomear'; nome: string }
  | { tipo: 'cancelar_item'; itemId: string }
  | { tipo: 'remover_desconto'; descontoId: string };

function Detalhe({ comandaId, abertas, cadastros, aoVoltar }: {
  comandaId: string; abertas: EstadoComanda[]; cadastros: Cadastros; aoVoltar: () => void;
}) {
  const { dados, erro: erroLeitura, recarregar } = useComanda(comandaId);
  const ex = useExecutor(recarregar);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const regras = useRegrasLeveN();
  const nomesInsumos = useNomesInsumos();
  const { mesas, produtos, pessoas } = cadastros;

  if (!dados) {
    return (
      <div className="comanda-detalhe">
        <button type="button" onClick={aoVoltar}>Voltar ao mapa</button>
        <p>{erroLeitura ?? 'Carregando comanda…'}</p>
      </div>
    );
  }
  const { estado, conta } = dados;
  const aberta = estado.situacao === 'aberta';
  const nome = rotuloComanda(estado, mesas);
  const destinos = abertas.filter((c) => c.id !== estado.id && !c.balcao);
  const destino = painel?.tipo === 'transferir' ? destinos.find((c) => c.id === painel.destinoId) : undefined;
  const livre = (i: EstadoComanda['itens'][number]) => i.quantidade - i.pagas.reduce((t, p) => t + p.quantidade, 0);
  const transferiveis = estado.itens.filter((i) => !i.cancelado && livre(i) > 0);
  const nomeItem = (produtoId: string) => produtos.get(produtoId)?.nome ?? produtoId;

  const fechar = () => { setPainel(null); setQtds({}); };

  async function lancar(itens: ItemLancadoEntrada[]) {
    await ex.executarOuLancar(`lancar:${itens.map((i) => i.id).join(',')}`, (loteId) => ({ tipo: 'lancar', comandaId, loteId, itens }));
  }

  async function pedirConferencia() {
    try {
      await window.api.pedirConferencia(comandaId);
      setAviso('Conferência enviada para a impressora');
    } catch (e) {
      setAviso(msgErro(e));
    }
  }

  async function transferir() {
    if (!destino) return;
    const itens = transferiveis
      .map((i) => ({ itemId: i.id, quantidade: Number(qtds[i.id] ?? '0') }))
      .filter((i) => i.quantidade > 0)
      .map((i) => ({ ...i, novoItemId: crypto.randomUUID() }));
    if (itens.length === 0) return;
    if (await ex.executar(`transferir:${destino.id}:${itens.map((i) => `${i.itemId}x${i.quantidade}`).join(',')}`,
      () => ({ tipo: 'transferir', comandaId, paraComandaId: destino.id, itens }))) fechar();
  }

  async function juntar() {
    if (!destino) return;
    const novosIds = Object.fromEntries(estado.itens.filter((i) => !i.cancelado && i.quantidade > 0).map((i) => [i.id, crypto.randomUUID()]));
    if (await ex.executar(`juntar:${destino.id}`, () => ({ tipo: 'juntar', comandaId, paraComandaId: destino.id, novosIds }))) {
      fechar();
      aoVoltar();
    }
  }

  const qtdsOk = transferiveis.every((i) => {
    const q = Number(qtds[i.id] ?? '0');
    return Number.isInteger(q) && q >= 0 && q <= livre(i);
  });
  const algumaQtd = transferiveis.some((i) => Number(qtds[i.id] ?? '0') > 0);
  const ocupadas = new Set(abertas.filter((c) => c.id !== estado.id && c.mesaId).map((c) => c.mesaId));

  return (
    <div className="comanda-detalhe">
      <div className="barra">
        <button type="button" onClick={aoVoltar}>Voltar ao mapa</button>
        <h3>{nome}{estado.numeroNome != null && ` (C: ${estado.numeroNome})`}{!aberta && ` (${estado.situacao})`}</h3>
        {aberta && (
          <button type="button" onClick={() => { ex.limparErro(); setPainel({ tipo: 'renomear', nome: estado.nome ?? '' }); }}>Renomear</button>
        )}
      </div>
      {estado.telefone && <p className="comanda-telefone">{`Celular do cliente: ${estado.telefone}`}</p>}
      {painel?.tipo === 'renomear' && (
        <form className="painel form" onSubmit={(e) => {
          e.preventDefault();
          const novo = painel.nome.trim();
          if (!novo) return;
          void ex.executar(`renomear:${novo}`, () => ({ tipo: 'renomear', comandaId, nome: novo })).then((id) => { if (id) fechar(); });
        }}>
          <label>Nome da comanda
            <input value={painel.nome} maxLength={40} autoFocus onChange={(e) => setPainel({ tipo: 'renomear', nome: e.target.value })} />
          </label>
          <div className="acoes">
            <button type="submit" className="primario" disabled={!painel.nome.trim() || ex.ocupado}>Salvar</button>
            <button type="button" onClick={fechar}>Voltar</button>
          </div>
        </form>
      )}
      <ClienteDaComanda estado={estado} recarregar={recarregar} />
      <ComandaView estado={estado} conta={conta} produtos={produtos} pessoas={pessoas} regras={regras} nomesInsumos={nomesInsumos}
        acoes={aberta ? {
          cancelar: (itemId) => { ex.limparErro(); setPainel({ tipo: 'cancelar_item', itemId }); },
          transferir: () => { ex.limparErro(); setPainel({ tipo: 'transferir', destinoId: null, juntar: false }); },
          trocarMesa: () => { ex.limparErro(); setPainel({ tipo: 'trocar_mesa' }); },
          conferencia: () => void pedirConferencia(),
          removerDesconto: (descontoId) => { ex.limparErro(); setPainel({ tipo: 'remover_desconto', descontoId }); },
        } : {}} />
      {aviso && <p className="ok" role="status">{aviso}</p>}

      {painel?.tipo === 'cancelar_item' && (
        <PedirDados titulo="Cancelar item" motivo pin ocupado={ex.ocupado}
          aoVoltar={fechar}
          aoConfirmar={(d) => void ex.executar(`cancelar_item:${painel.itemId}`,
            () => ({ tipo: 'cancelar_item', comandaId, itemId: painel.itemId, motivo: d.motivo }), d.pin).then((id) => { if (id) fechar(); })} />
      )}

      {painel?.tipo === 'remover_desconto' && (
        <PedirDados titulo="Remover desconto" motivo ocupado={ex.ocupado}
          aoVoltar={fechar}
          aoConfirmar={(d) => void ex.executar(`remover_desconto:${painel.descontoId}`,
            () => ({ tipo: 'remover_desconto', comandaId, descontoId: painel.descontoId, motivo: d.motivo })).then((id) => { if (id) fechar(); })} />
      )}

      {painel?.tipo === 'trocar_mesa' && (
        <div className="painel">
          <p><strong>Trocar de mesa</strong></p>
          <div className="acoes">
            {mesas.filter((m) => m.ativo && m.id !== estado.mesaId && !ocupadas.has(m.id)).map((m) => (
              <button key={m.id} type="button" disabled={ex.ocupado}
                onClick={() => void ex.executar(`trocar_mesa:${m.id}`, () => ({ tipo: 'trocar_mesa', comandaId, mesaId: m.id })).then((id) => { if (id) fechar(); })}>
                Para {m.nome ?? `Mesa ${m.numero}`}
              </button>
            ))}
            <button type="button" onClick={fechar}>Voltar</button>
          </div>
        </div>
      )}

      {painel?.tipo === 'transferir' && (
        <div className="painel">
          <p><strong>Transferir para</strong></p>
          <div className="acoes">
            {destinos.map((c) => (
              <button key={c.id} type="button" className={c.id === destino?.id ? 'ativo' : ''}
                onClick={() => { setPainel({ tipo: 'transferir', destinoId: c.id, juntar: false }); setQtds({}); }}>
                Destino: {rotuloComanda(c, mesas)}
              </button>
            ))}
            {destinos.length === 0 && <span>Não há outra comanda aberta.</span>}
            <button type="button" onClick={fechar}>Voltar</button>
          </div>
          {destino && !painel.juntar && (
            <div className="form">
              {transferiveis.map((i) => (
                <label key={i.id}>{nomeItem(i.produtoId)} ({livre(i)})
                  <input type="number" min={0} max={livre(i)} step={1} aria-label={`Quantidade de ${nomeItem(i.produtoId)}`}
                    value={qtds[i.id] ?? '0'} onChange={(e) => setQtds({ ...qtds, [i.id]: e.target.value })} />
                </label>
              ))}
              <div className="acoes">
                <button type="button" className="primario" disabled={!qtdsOk || !algumaQtd || ex.ocupado} onClick={() => void transferir()}>Transferir itens</button>
                <button type="button" disabled={ex.ocupado} onClick={() => setPainel({ tipo: 'transferir', destinoId: destino.id, juntar: true })}>Juntar</button>
              </div>
            </div>
          )}
          {destino && painel.juntar && (
            <div className="form">
              <p>Juntar tudo da {nome} em {rotuloComanda(destino, mesas)}? A {nome} será fechada.</p>
              <div className="acoes">
                <button type="button" className="primario" disabled={ex.ocupado} onClick={() => void juntar()}>Confirmar</button>
                <button type="button" onClick={() => setPainel({ tipo: 'transferir', destinoId: destino.id, juntar: false })}>Voltar</button>
              </div>
            </div>
          )}
        </div>
      )}
      {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}

      {aberta && (
        <section>
          <h3>Lançar itens</h3>
          <LancarItem produtos={[...produtos.values()].filter((p) => p.ativo)} componentes={produtos} aoLancar={lancar} nomesInsumos={nomesInsumos} />
        </section>
      )}
      <Fechamento estado={estado} conta={conta} produtos={produtos} recarregar={recarregar} />
    </div>
  );
}

function ListaComandas({ titulo, comandas, contas, mesas, aoVer }: {
  titulo: string; comandas: EstadoComanda[]; contas: Map<string, Conta> | null; mesas: Mesa[]; aoVer: (id: string) => void;
}) {
  if (comandas.length === 0) return null;
  return (
    <section className="painel">
      <h3>{titulo}</h3>
      <ul aria-label={titulo}>
        {comandas.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => aoVer(c.id)}>
              {rotuloComanda(c, mesas)} {new Date(c.abertaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              {contas?.get(c.id) && ` · ${reais(contas.get(c.id)!.totalCentavos)}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Mapa de mesas, comandas por nome e cartões; tocar abre ou mostra a comanda com lançar, transferir, conferência e fechamento. */
export function Comandas() {
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [abertas, setAbertas] = useState<EstadoComanda[]>([]);
  const [contas, setContas] = useState<Map<string, Conta>>(new Map());
  const [cadastros, setCadastros] = useState<Cadastros>(SEM_CADASTROS);
  const [agora, setAgora] = useState(Date.now());
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [fechadas, setFechadas] = useState<EstadoComanda[]>([]);
  const [erroLista, setErroLista] = useState<string | null>(null);

  async function carregar() {
    try {
      const [m, a, ps, pe] = await Promise.all([
        window.api.listarMesas(), window.api.comandasAbertas(), window.api.listarProdutos(), window.api.listarPessoas(),
      ]);
      const fe = await window.api.comandasFechadasDaSessao();
      const cs = await Promise.all(a.map(async (c) => [c.id, await window.api.contaDe(c.id)] as const));
      setMesas(m);
      setAbertas(a);
      setFechadas(fe);
      setContas(new Map(cs));
      setCadastros({ mesas: m, produtos: new Map(ps.map((p) => [p.id, p])), pessoas: new Map(pe.map((p) => [p.id, p])) });
      setAgora(Date.now());
      setErroLista(null);
    } catch (e) {
      setErroLista(msgErro(e));
    }
  }
  useAtualizar(carregar, null);
  const ex = useExecutor(carregar);

  async function abrir(chave: string, mesaId: string | null, cartao: number | null, nome?: string) {
    const id = await ex.executar(chave, (comandaId) => ({ tipo: 'abrir', comandaId, mesaId, cartao, ...(nome ? { nome } : {}) }));
    if (id) setSelecionada(id);
  }

  return (
    <div className="tela comandas">
      {erroLista && <p className="erro" role="alert">{erroLista}</p>}
      {selecionada ? (
        <Detalhe comandaId={selecionada} abertas={abertas} cadastros={cadastros} aoVoltar={() => setSelecionada(null)} />
      ) : (
        <>
          <MapaMesas mesas={mesas} abertas={abertas.filter((c) => !c.balcao)} contas={contas} agora={agora}
            aoAbrirMesa={(mesaId) => void abrir(`abrir:mesa:${mesaId}`, mesaId, null)}
            aoAbrirCartao={(n) => void abrir(`abrir:cartao:${n}`, null, n)}
            aoAbrirNome={(nome) => void abrir(`abrir:nome:${nome}`, null, null, nome)}
            aoVerComanda={setSelecionada} />
          {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
          <ListaComandas titulo="Vendas de balcão em aberto" comandas={abertas.filter((c) => c.balcao)} contas={contas} mesas={mesas} aoVer={setSelecionada} />
          <ListaComandas titulo="Fechadas neste caixa" comandas={fechadas} contas={null} mesas={mesas} aoVer={setSelecionada} />
        </>
      )}
    </div>
  );
}
