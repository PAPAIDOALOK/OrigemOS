import { useState } from 'react';
import type { AReceber, ParcelaAReceber } from '@origem/db';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { ComGerente, Quitar } from './Dialogos';
import { dataDoDia, useRecarregar } from './pecas';

type Acao = { tipo: 'receber' | 'estornar'; parcela: ParcelaAReceber };

/** Vencida em vermelho; vence em até 3 dias em amarelo. */
export const classeDoVencimento = (p: { vencida: boolean; venceEmBreve: boolean }): string =>
  p.vencida ? ' fin-vencida' : p.venceEmBreve ? ' fin-em-breve' : '';

/**
 * Aba A receber: o fiado das comandas por devedor (só leitura; recebido em Clientes, com o link para o perfil) e as
 * parcelas em aberto dos A receber do Financeiro, com Receber (parcial pode), Comprovante (de novo, 2 vias) e Estornar (gerente).
 */
export function AbaAReceber({ aoAbrirCliente }: { aoAbrirCliente?: (clienteId: string) => void }) {
  const [dados, setDados] = useState<AReceber | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [acao, setAcao] = useState<Acao | null>(null);
  const recarregar = useRecarregar(async () => {
    try {
      setDados(await window.api.financeiroAReceber());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, null);
  const concluir = async () => { setAcao(null); await recarregar(); };
  const [impresso, setImpresso] = useState<string | null>(null);
  /** tirar o comprovante de novo (2 vias), como promete o texto do Lançar */
  async function comprovante(lancamentoId: string) {
    setErro(null);
    setImpresso(null);
    try {
      await window.api.imprimirComprovanteAReceber(lancamentoId, true);
      setImpresso('Comprovante enviado para a impressora do caixa.');
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  if (!dados) return erro ? <ErroTela erro={erro} /> : <p>Carregando…</p>;
  return (
    <section className="fin-aba">
      <ErroTela erro={erro} />
      {impresso && <p className="ok fin-recado" role="status">{impresso}</p>}
      <h3 className="fin-titulo">Fiado</h3>
      <p className="fin-texto">O fiado das comandas. É recebido em Clientes, no perfil de cada um.</p>
      {dados.fiado.length === 0 ? <p className="fin-vazio">Ninguém devendo fiado.</p> : (
        <ul className="fin-lista" aria-label="Fiado">
          {dados.fiado.map((f) => (
            <li key={`${f.devedor.tipo}:${f.devedor.id ?? ''}`} className="fin-linha">
              <span className="fin-desc"><strong>{f.nome}</strong>{f.devedor.tipo === 'equipe' && <span className="fin-apagado">Equipe</span>}</span>
              <strong className="fin-valor">{reais(f.devidoCentavos)}</strong>
              <span className="fin-acoes">
                {f.devedor.tipo === 'cliente' && aoAbrirCliente && (
                  <button type="button" className="fin-link" onClick={() => aoAbrirCliente(f.devedor.id!)}>Ver perfil</button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="fin-titulo">A receber do Financeiro</h3>
      {dados.financeiro.length === 0 ? <p className="fin-vazio">Nada a receber.</p> : (
        <ul className="fin-lista" aria-label="A receber do Financeiro">
          {dados.financeiro.map((p) => (
            <li key={`${p.lancamentoId}:${p.parcela}`} className={`fin-linha${classeDoVencimento(p)}`}>
              <span className="fin-data">{dataDoDia(p.vencimento)}</span>
              <span className="fin-desc">
                <strong>{p.descricao}</strong>
                <span className="fin-apagado">{p.clienteNome ?? 'Sem cliente'}</span>
              </span>
              {p.vencida && <span className="fin-selo fin-selo-vencida">Vencida</span>}
              <span className="fin-numeros">
                <span className="fin-apagado">{`valor ${reais(p.valorCentavos)}`}</span>
                <strong className="fin-valor">{reais(p.saldoCentavos)}</strong>
              </span>
              <span className="fin-acoes">
                <button type="button" className="primario" onClick={() => setAcao({ tipo: 'receber', parcela: p })}>Receber</button>
                <button type="button" onClick={() => void comprovante(p.lancamentoId)}>Comprovante</button>
                <button type="button" onClick={() => setAcao({ tipo: 'estornar', parcela: p })}>Estornar</button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {acao?.tipo === 'receber' && (
        <Quitar modo="receber" lancamentoId={acao.parcela.lancamentoId} parcela={acao.parcela.parcela} saldoCentavos={acao.parcela.saldoCentavos}
          descricao={`${acao.parcela.descricao}${acao.parcela.clienteNome ? ` · ${acao.parcela.clienteNome}` : ''}`}
          aoConcluir={concluir} aoFechar={() => setAcao(null)} />
      )}
      {acao?.tipo === 'estornar' && (
        <ComGerente titulo="Estornar o lançamento" linha={`${acao.parcela.descricao} · ${reais(acao.parcela.valorCentavos)}`} botao="Estornar"
          fazer={(motivo, pin) => window.api.estornarLancamentoFinanceiro(acao.parcela.lancamentoId, motivo, pin)}
          aoConcluir={concluir} aoFechar={() => setAcao(null)} />
      )}
    </section>
  );
}
