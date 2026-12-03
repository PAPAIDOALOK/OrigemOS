import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Cliente, FormaPagamento } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { PerfilCliente as DadosPerfil } from '../../../../shared/api';
import { ErroTela, EVENTO_OPERADOR, PedirDados, useExecutor } from '../comum';
import { fmtTelefone } from './FormCliente';
import { ReceberFiado } from './ReceberFiado';
import { usePagina } from '../../casca/navegacao';
import './clientes.css';

const data = (iso: string): string => new Date(iso).toLocaleDateString('pt-BR');
const doisDigitos = (n: number): string => String(n).padStart(2, '0');

/** fiado fica de fora: o selo "A prazo" já marca */
const NOME_FORMA: Record<Exclude<FormaPagamento, 'fiado'>, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito' };
const textoFormas = (formas: FormaPagamento[]): string =>
  formas.flatMap((f) => (f === 'fiado' ? [] : [NOME_FORMA[f]])).join(' + ');

function nomeArquivo(nome: string): string {
  const base = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `cliente-${base || 'dados'}.json`;
}

/** Entrega o JSON da exportação como arquivo (no Electron abre o "Salvar como"). */
function baixar(json: string, arquivo: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = arquivo;
  a.click();
  URL.revokeObjectURL(url);
}

/** média de 1 dia (ou menos, compras no mesmo dia) é "todo dia"; o plural só a partir de 2 */
const textoFrequencia = (dias: number): string => (dias <= 1 ? 'Compra todo dia' : `Compra a cada ${dias} dias`);

type Confirmar = 'arquivar' | 'anonimizar' | null;

/** Perfil do cliente (rota customers/:id do 360giro): números, fiado, histórico, top produtos, atacado e LGPD. */
/** `aoAbrirFinanceiro`: abre Financeiro › A receber, onde os A receber do Financeiro são recebidos. */
export function PerfilCliente({ id, aoEditar, aoVoltar, aoAbrirFinanceiro }: {
  id: string; aoEditar: (c: Cliente) => void; aoVoltar: () => void; aoAbrirFinanceiro?: () => void;
}) {
  const [perfil, setPerfil] = useState<DadosPerfil | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmar, setConfirmar] = useState<Confirmar>(null);
  const [pin, setPin] = useState('');
  const [receber, setReceber] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [estornar, setEstornar] = useState<string | null>(null);
  // no topo: o nome do cliente (enquanto carrega, o do módulo) e o "‹" de volta para a lista
  usePagina(perfil?.cliente.nome ?? 'Clientes', aoVoltar);

  const carregar = useCallback(async () => {
    try {
      setPerfil(await window.api.perfilCliente(id));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar]);
  const ex = useExecutor(carregar);

  /** Estorno de recebimento: comando do caixa com motivo e o PIN do gerente (o core confere). */
  async function confirmarEstorno(recebimentoId: string, motivo: string, pinGerente: string | undefined) {
    const ok = await ex.executar(`estornar:${recebimentoId}`, () => ({ tipo: 'estornar_recebimento_fiado', recebimentoId, motivo }), pinGerente);
    if (ok !== null) setEstornar(null);
  }

  /** Roda uma ação do perfil mostrando o erro na tela; devolve se deu certo. */
  async function acao(fazer: () => Promise<void>): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      await fazer();
      return true;
    } catch (e) {
      setErro(msgErro(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }

  if (!perfil) return erro ? <ErroTela erro={erro} /> : <p>Carregando…</p>;
  const { cliente: c, numeros: n, compras, fiado } = perfil;
  const devendo = fiado.devidoCentavos > 0;
  const aniversario = c.aniversarioDia && c.aniversarioMes ? `${doisDigitos(c.aniversarioDia)}/${doisDigitos(c.aniversarioMes)}` : null;
  const porData = [...compras].sort((a, b) => b.em.localeCompare(a.em));
  const recebimentos = [...fiado.recebimentos].reverse();
  // os A receber do Financeiro não se misturam com o fiado: o Receber daqui é só o do fiado
  const doFinanceiro = perfil.aReceber ?? [];
  const saldoFinanceiro = doFinanceiro.reduce((t, l) => t + l.parcelas.reduce((s, p) => s + p.saldoCentavos, 0), 0);

  async function arquivar() {
    if (await acao(() => window.api.arquivarCliente(id))) aoVoltar();
  }

  async function anonimizar(e: FormEvent) {
    e.preventDefault();
    if (pin.trim() === '') return;
    const ok = await acao(async () => {
      const gerente = await window.api.entrarOperador(pin.trim(), { exigirGerente: true });
      window.dispatchEvent(new CustomEvent(EVENTO_OPERADOR, { detail: gerente }));
      await window.api.anonimizarCliente(id);
    });
    setPin('');
    if (ok) { setConfirmar(null); await carregar(); }
  }

  async function exportar() {
    setMenu(false);
    await acao(async () => {
      baixar(await window.api.exportarCliente(id), nomeArquivo(c.nome));
      setAviso('Dados do cliente exportados.');
    });
  }

  async function trocarAtacado(liberado: boolean) {
    if (await acao(() => window.api.salvarCliente({ ...c, atacadoLiberado: liberado, atualizadoEm: new Date().toISOString() }))) await carregar();
  }

  return (
    <div className="cli-perfil">
      <header className="cli-perfil-cabeca">
        <div>
          <h3 className="cli-perfil-nome">{c.nome}</h3>
          <p className="cli-apagado">
            {c.telefone ? fmtTelefone(c.telefone) : 'Sem telefone'}
            {aniversario && <> · Aniversário {aniversario}</>}
          </p>
        </div>
        <div className="cli-perfil-acoes">
          {!c.anonimizado && <button type="button" onClick={() => aoEditar(c)}>Editar</button>}
          <div className="cli-menu-ancora">
            <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>Mais ações</button>
            {menu && (
              <div className="cli-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenu(false); setConfirmar('arquivar'); }}>Arquivar</button>
                <button type="button" role="menuitem" onClick={() => void exportar()}>Exportar dados (LGPD)</button>
                {!c.anonimizado && (
                  <button type="button" role="menuitem" className="perigo" onClick={() => { setMenu(false); setConfirmar('anonimizar'); }}>Anonimizar (LGPD)</button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {confirmar === 'arquivar' && (
        <div className="cli-confirmacao">
          <p>{`O cliente "${c.nome}" será arquivado.`}</p>
          <div className="cli-botoes">
            <button type="button" onClick={() => setConfirmar(null)}>Cancelar</button>
            <button type="button" className="perigo" disabled={ocupado} onClick={() => void arquivar()}>Arquivar</button>
          </div>
        </div>
      )}
      {confirmar === 'anonimizar' && (
        <form className="cli-confirmacao" onSubmit={(e) => void anonimizar(e)}>
          <p>{`Os dados pessoais de "${c.nome}" serão apagados para sempre. Os valores das compras e do fiado ficam.`}</p>
          <label className="cli-campo">
            <span className="cli-rotulo">PIN do gerente</span>
            <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
          </label>
          <div className="cli-botoes">
            <button type="button" onClick={() => { setConfirmar(null); setPin(''); }}>Cancelar</button>
            <button type="submit" className="perigo" disabled={ocupado || pin.trim() === ''}>Anonimizar</button>
          </div>
        </form>
      )}
      <ErroTela erro={erro} />
      {aviso && <p className="ok" role="status">{aviso}</p>}

      <div className="cli-numeros">
        <div className="cli-numero"><span>Total gasto</span><strong>{reais(n.totalGastoCentavos)}</strong></div>
        <div className="cli-numero"><span>Ticket médio</span><strong>{reais(n.ticketMedioCentavos)}</strong></div>
        <div className="cli-numero"><span>Última compra</span><strong>{n.ultimaCompra ? data(n.ultimaCompra) : '—'}</strong></div>
        {n.frequenciaDias !== null && (
          <div className="cli-numero"><span>Frequência</span><strong>{textoFrequencia(n.frequenciaDias)}</strong></div>
        )}
      </div>

      <section className={`cli-cartao cli-fiado${devendo ? ' devendo' : ''}`} aria-label="Fiado">
        <h4>Fiado</h4>
        <div className="cli-fiado-valores">
          {/* o fiado zerado fica "Em dia" mesmo com A receber do Financeiro aberto (ele tem o cartão dele) */}
          {devendo && saldoFinanceiro > 0 ? (
            <p className="cli-em-aberto cli-em-aberto-duplo">
              <span>Em aberto</span>
              <strong>{`Fiado ${reais(fiado.devidoCentavos)}`}</strong>
              <strong>{`A receber (Financeiro) ${reais(saldoFinanceiro)}`}</strong>
            </p>
          ) : devendo
            ? <p className="cli-em-aberto"><span>Em aberto</span> <strong>{reais(fiado.devidoCentavos)}</strong></p>
            : <p className="cli-em-dia"><strong>Em dia</strong></p>}
          <p className="cli-ja-pago"><span>Já pago</span> <strong>{reais(fiado.recebidoCentavos)}</strong></p>
        </div>
        <div className="cli-botoes">
          <button type="button" className="primario" disabled={!devendo} onClick={() => setReceber(true)}>Receber</button>
          <button type="button" disabled={!devendo || ocupado} onClick={() => void acao(() => window.api.abrirWhatsApp(id))}>Cobrar no WhatsApp</button>
          <button type="button" disabled={ocupado}
            onClick={() => void acao(async () => { await window.api.imprimirComprovanteFiado(id); setAviso('Comprovante enviado para a impressora do caixa.'); })}>
            Comprovante da dívida
          </button>
        </div>
        {recebimentos.length > 0 && (
          <>
            <h5 className="cli-subtitulo">Recebimentos</h5>
            <ul className="cli-recebimentos" aria-label="Recebimentos">
              {recebimentos.map((r) => (
                <li key={r.recebimentoId} className={r.estornado ? 'estornado' : undefined}>
                  <div className="cli-recebimento">
                    <span className="cli-compra-data">{data(r.em)}</span>
                    <span>{NOME_FORMA[r.forma]}</span>
                    {r.observacao && <span className="cli-apagado">{r.observacao}</span>}
                    <strong>{reais(r.valorCentavos)}</strong>
                    {r.estornado
                      ? <span className="cli-selo">Estornado</span>
                      : <button type="button" disabled={ex.ocupado} onClick={() => { ex.limparErro(); setEstornar(r.recebimentoId); }}>Estornar</button>}
                  </div>
                  {estornar === r.recebimentoId && (
                    <>
                      <PedirDados titulo={`Estornar o recebimento de ${reais(r.valorCentavos)}`} motivo pin pinObrigatorio ocupado={ex.ocupado}
                        aoConfirmar={({ motivo, pin: p }) => void confirmarEstorno(r.recebimentoId, motivo, p)}
                        aoVoltar={() => { setEstornar(null); ex.limparErro(); }} />
                      <ErroTela erro={ex.erro} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {doFinanceiro.length > 0 && (
        <section className="cli-cartao" aria-label="A receber (Financeiro)">
          <h4>A receber (Financeiro)</h4>
          <p className="cli-ajuda">Lançado no Financeiro e recebido lá, em A receber.</p>
          <ul className="cli-recebimentos">
            {doFinanceiro.flatMap((l) => l.parcelas.map((p) => (
              <li key={`${l.lancamentoId}:${p.numero}`}>
                <div className="cli-recebimento">
                  <span className="cli-compra-data">{p.vencimento.split('-').reverse().join('/')}</span>
                  <span>{l.descricao}</span>
                  {l.parcelas.length > 1 && <span className="cli-apagado">{`${p.numero}/${l.parcelas.length}`}</span>}
                  <strong>{reais(p.valorCentavos)}</strong>
                  {p.saldoCentavos > 0
                    ? <span className="cli-apagado">{`falta ${reais(p.saldoCentavos)}`}</span>
                    : <span className="cli-selo">Recebida</span>}
                </div>
              </li>
            )))}
          </ul>
          {saldoFinanceiro > 0 && aoAbrirFinanceiro && (
            <div className="cli-botoes"><button type="button" onClick={aoAbrirFinanceiro}>Receber no Financeiro</button></div>
          )}
        </section>
      )}

      <div className="cli-perfil-grade">
        <section className="cli-cartao">
          <h4>Histórico de compras</h4>
          {porData.length === 0 ? <p className="cli-apagado">Nenhuma compra registrada ainda.</p> : (
            <>
              <p className="cli-ajuda">Toque na venda para ver os itens e o histórico.</p>
              <ul className="cli-compras">
                {porData.map((v) => (
                  <li key={v.comandaId}>
                    <button type="button" className="cli-compra" aria-expanded={aberta === v.comandaId}
                      onClick={() => setAberta((a) => (a === v.comandaId ? null : v.comandaId))}>
                      <span className="cli-compra-data">{data(v.em)}</span>
                      <span className="cli-compra-onde">{v.onde}</span>
                      {textoFormas(v.formas) && <span className="cli-apagado">{textoFormas(v.formas)}</span>}
                      {v.aPrazo && <span className="cli-selo">A prazo</span>}
                      <strong>{reais(v.totalCentavos)}</strong>
                    </button>
                    {aberta === v.comandaId && (
                      <ul className="cli-itens">
                        {v.itens.map((i) => <li key={i.produtoId}>{`${i.quantidade}× ${i.nome}`}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <div className="cli-coluna">
          <section className="cli-cartao">
            <h4>Top produtos</h4>
            {n.topProdutos.length === 0 ? <p className="cli-apagado">—</p> : (
              <ol className="cli-top">
                {n.topProdutos.map((p) => <li key={p.produtoId}><span>{p.nome}</span><strong>{p.quantidade}</strong></li>)}
              </ol>
            )}
            <p className="cli-favorito"><span>Item favorito</span> <strong>{n.itemFavorito ?? '—'}</strong></p>
          </section>

          <section className="cli-cartao">
            <label className="cli-chave">
              <input type="checkbox" role="switch" checked={c.atacadoLiberado} disabled={ocupado || c.anonimizado}
                onChange={(e) => void trocarAtacado(e.target.checked)} />
              <span>Atacado liberado para este cliente</span>
            </label>
            <p className="cli-ajuda">Vale no caixa quando o cliente é vinculado à venda, no horário do atacado.</p>
          </section>
        </div>
      </div>

      {receber && (
        <ReceberFiado clienteId={id} nome={c.nome} devidoCentavos={fiado.devidoCentavos}
          aoReceber={async () => { setReceber(false); await carregar(); }} aoFechar={() => setReceber(false)} />
      )}
    </div>
  );
}
