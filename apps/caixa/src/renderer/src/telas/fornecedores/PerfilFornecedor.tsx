import { useCallback, useEffect, useState } from 'react';
import { contaVencida, formatarCnpj, type CompraResumo, type ContaAPagar, type Fornecedor } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { PerfilFornecedor as DadosPerfil } from '@origem/db';
import { ErroTela, PedirDados } from '../comum';
import { fmtTelefone } from '../clientes/FormCliente';
import { diaLocal } from '../formato';
import { NOME_FORMA_COMPRA, PagarConta } from './PagarConta';
import { usePagina } from '../../casca/navegacao';
import '../clientes/clientes.css';
import './fornecedores.css';

/** AAAA-MM-DD → dd/mm/aaaa, sem passar por Date (nada de fuso mudando o dia). */
const data = (dia: string): string => dia.split('-').reverse().join('/');

const SITUACAO: Record<CompraResumo['situacao'], string> = { paga: 'Paga', a_prazo: 'A prazo', estornada: 'Estornada' };

/** "NF 1234", "Pedido 55" ou "Compra de dd/mm/aaaa". */
function origem(c: CompraResumo | undefined): string {
  if (!c) return 'Compra';
  if (c.nota) return `NF ${c.nota.numero}`;
  if (c.numeroPedido) return `Pedido ${c.numeroPedido}`;
  return `Compra de ${data(c.dataEntrada)}`;
}

const textoItens = (n: number): string => (n === 1 ? '1 item' : `${n} itens`);

/** Perfil do fornecedor, no estilo do perfil do cliente: números, a pagar, histórico de compras e produtos. */
export function PerfilFornecedor({ id, versao, aoEditar, aoVoltar }: {
  id: string; versao: number; aoEditar: (f: Fornecedor) => void; aoVoltar: () => void;
}) {
  const [perfil, setPerfil] = useState<DadosPerfil | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmarArquivar, setConfirmarArquivar] = useState(false);
  const [pagando, setPagando] = useState<ContaAPagar | null>(null);
  const [verPagamentos, setVerPagamentos] = useState(false);
  const [estornar, setEstornar] = useState<string | null>(null);
  const [erroEstorno, setErroEstorno] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // no topo: o nome do fornecedor (enquanto carrega, o do módulo) e o "‹" de volta para a lista
  usePagina(perfil?.fornecedor.nome ?? 'Fornecedores', aoVoltar);

  const carregar = useCallback(async () => {
    try {
      setPerfil(await window.api.perfilFornecedor(id));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar, versao]);

  /** Roda uma ação do perfil mostrando o erro em `mostrar`; devolve se deu certo. */
  async function acao(fazer: () => Promise<void>, mostrar: (e: string | null) => void = setErro): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    mostrar(null);
    try {
      await fazer();
      return true;
    } catch (e) {
      mostrar(msgErro(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }

  if (!perfil) return erro ? <ErroTela erro={erro} /> : <p>Carregando…</p>;
  const { fornecedor: f, numeros: n, contas, compras, produtos } = perfil;
  const hoje = diaLocal();
  const compraPorId = new Map(compras.map((c) => [c.compraId, c]));
  const abertas = contas.filter((c) => c.saldoCentavos > 0);
  const totalAberto = abertas.reduce((t, c) => t + c.saldoCentavos, 0);
  const pagamentos = contas
    .flatMap((c) => c.pagamentos.map((p) => ({ ...p, conta: c })))
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const telefones = [f.telefone, f.celular].filter(Boolean).map(fmtTelefone);
  const contato = [f.cnpj ? formatarCnpj(f.cnpj) : null, ...telefones].filter(Boolean).join(' · ');

  async function arquivar() {
    if (await acao(() => window.api.arquivarFornecedor(id))) aoVoltar();
  }

  async function confirmarEstorno(pagamentoId: string, motivo: string, pin: string | undefined) {
    const ok = await acao(() => window.api.estornarPagamentoConta(pagamentoId, motivo, pin ?? ''), setErroEstorno);
    if (ok) { setEstornar(null); await carregar(); }
  }

  return (
    <div className="cli-perfil">
      <header className="cli-perfil-cabeca">
        <div>
          <h3 className="cli-perfil-nome">{f.nome}</h3>
          <p className="cli-apagado">{contato || 'Sem telefone'}</p>
        </div>
        <div className="cli-perfil-acoes">
          <button type="button" disabled={ocupado || telefones.length === 0}
            onClick={() => void acao(() => window.api.abrirWhatsAppFornecedor(id))}>WhatsApp</button>
          <button type="button" onClick={() => aoEditar(f)}>Editar</button>
          <div className="cli-menu-ancora">
            <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>Mais ações</button>
            {menu && (
              <div className="cli-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenu(false); setConfirmarArquivar(true); }}>Arquivar</button>
              </div>
            )}
          </div>
        </div>
      </header>

      {confirmarArquivar && (
        <div className="cli-confirmacao">
          <p>{`O fornecedor "${f.nome}" será arquivado.`}</p>
          <div className="cli-botoes">
            <button type="button" onClick={() => { setConfirmarArquivar(false); setErro(null); }}>Cancelar</button>
            <button type="button" className="perigo" disabled={ocupado} onClick={() => void arquivar()}>Arquivar</button>
          </div>
        </div>
      )}
      <ErroTela erro={erro} />

      <div className="cli-numeros">
        <div className="cli-numero"><span>Total comprado</span><strong>{reais(n.totalCompradoCentavos)}</strong></div>
        <div className="cli-numero"><span>Compras</span><strong>{n.compras}</strong></div>
        <div className="cli-numero"><span>Última compra</span><strong>{n.ultimaCompra ? data(n.ultimaCompra) : '—'}</strong></div>
      </div>

      <section className={`cli-cartao cli-fiado${totalAberto > 0 ? ' devendo' : ''}`} aria-labelledby="forn-a-pagar">
        <h4 id="forn-a-pagar">A pagar</h4>
        {abertas.length > 0 && (
          <ul className="cli-recebimentos">
            {abertas.map((c) => (
              <li key={`${c.compraId}:${c.parcela}`}>
                <div className="cli-recebimento">
                  <span className="forn-vence">{`Vence ${data(c.vencimento)}`}</span>
                  <span className="cli-compra-onde">{origem(compraPorId.get(c.compraId))}</span>
                  {c.pagoCentavos > 0 && <span className="cli-apagado">{`de ${reais(c.valorCentavos)}`}</span>}
                  {contaVencida(c, hoje) && <span className="cli-selo forn-vencida">Vencida</span>}
                  <strong>{reais(c.saldoCentavos)}</strong>
                  <button type="button" className="primario" onClick={() => setPagando(c)}>Pagar</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="cli-fiado-valores">
          {totalAberto > 0
            ? <p className="cli-em-aberto"><span>Total em aberto</span>{' '}<strong>{reais(totalAberto)}</strong></p>
            : <p className="cli-em-dia"><strong>Nada a pagar</strong></p>}
        </div>
        {pagamentos.length > 0 && (
          <>
            <button type="button" className="forn-recolher" aria-expanded={verPagamentos} onClick={() => setVerPagamentos((v) => !v)}>
              {`Pagamentos · ${pagamentos.length}`}
            </button>
            {verPagamentos && (
              <ul className="cli-recebimentos" aria-label="Pagamentos">
                {pagamentos.map((p) => (
                  <li key={p.pagamentoId} className={p.estornado ? 'estornado' : undefined}>
                    <div className="cli-recebimento">
                      <span className="cli-compra-data">{data(p.pagoEm)}</span>
                      <span>{origem(compraPorId.get(p.conta.compraId))}</span>
                      <span className="cli-apagado">{NOME_FORMA_COMPRA[p.forma]}</span>
                      <strong>{reais(p.valorCentavos)}</strong>
                      {p.estornado
                        ? <span className="cli-selo">Estornado</span>
                        : <button type="button" disabled={ocupado} onClick={() => { setErroEstorno(null); setEstornar(p.pagamentoId); }}>Estornar</button>}
                    </div>
                    {estornar === p.pagamentoId && (
                      <>
                        <PedirDados titulo={`Estornar o pagamento de ${reais(p.valorCentavos)}`} motivo pin pinObrigatorio ocupado={ocupado}
                          aoConfirmar={({ motivo, pin }) => void confirmarEstorno(p.pagamentoId, motivo, pin)}
                          aoVoltar={() => { setEstornar(null); setErroEstorno(null); }} />
                        <ErroTela erro={erroEstorno} />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <div className="cli-perfil-grade">
        <section className="cli-cartao" aria-labelledby="forn-historico">
          <h4 id="forn-historico">Histórico de compras</h4>
          {compras.length === 0 ? <p className="cli-apagado">Nenhuma compra registrada ainda.</p> : (
            <ul className="cli-compras">
              {compras.map((c) => (
                <li key={c.compraId}>
                  <button type="button" className="cli-compra" aria-expanded={aberta === c.compraId}
                    onClick={() => setAberta((a) => (a === c.compraId ? null : c.compraId))}>
                    <span className="cli-compra-data">{data(c.dataEntrada)}</span>
                    <span className="cli-compra-onde">{c.nota ? `NF ${c.nota.numero}` : c.numeroPedido ? `Pedido ${c.numeroPedido}` : '—'}</span>
                    <span className="cli-apagado">{textoItens(c.itens.length)}</span>
                    <span className={`cli-selo forn-situacao-${c.situacao}`}>{SITUACAO[c.situacao]}</span>
                    <strong>{reais(c.totalCentavos)}</strong>
                  </button>
                  {aberta === c.compraId && (
                    <ul className="cli-itens">
                      {c.itens.map((i, k) => (
                        <li key={k} className="forn-item">
                          <span>{`${i.quantidade}× ${i.descricao}`}{i.embalagem && <span className="cli-apagado">{` (${i.embalagem})`}</span>}</span>
                          <span>{reais(i.custoTotalCentavos)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="cli-cartao" aria-labelledby="forn-produtos">
          <h4 id="forn-produtos">Produtos que compra dele</h4>
          {produtos.length === 0 ? <p className="cli-apagado">—</p> : (
            <ul className="cli-top">
              {produtos.map((p) => (
                <li key={p.insumoId}>
                  <span>{p.nome}</span>
                  <span className="forn-produto-custo">
                    <strong>{reais(Math.round(p.custoUnitarioCentavos))}</strong>
                    <span className="cli-apagado">{data(p.em)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {pagando && (
        <PagarConta conta={pagando} descricao={`${f.nome} · ${origem(compraPorId.get(pagando.compraId))}`}
          aoPagar={async () => { setPagando(null); await carregar(); }} aoFechar={() => setPagando(null)} />
      )}
    </div>
  );
}
