import { useState } from 'react';
import type { ItemAPagar } from '@origem/db';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { PagarConta } from '../fornecedores/PagarConta';
import { classeDoVencimento } from './AbaAReceber';
import { ComGerente, Quitar } from './Dialogos';
import { dataDoDia, SeloOrigem, useRecarregar } from './pecas';

type Acao = { tipo: 'pagar' | 'estornar'; item: ItemAPagar };

/**
 * Aba A pagar, por vencimento: as contas de fornecedor (pagas com o mesmo `pagarConta` de Fornecedores), os A pagar do
 * Financeiro e as ocorrências recorrentes em aberto. Vencidas em vermelho; as de até 3 dias em amarelo.
 */
export function AbaAPagar() {
  const [itens, setItens] = useState<ItemAPagar[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [acao, setAcao] = useState<Acao | null>(null);
  const recarregar = useRecarregar(async () => {
    try {
      setItens(await window.api.financeiroAPagar());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, null);
  const concluir = async () => { setAcao(null); await recarregar(); };

  if (!itens) return erro ? <ErroTela erro={erro} /> : <p>Carregando…</p>;
  const item = acao?.item;
  const quem = (i: ItemAPagar) => i.fornecedorNome ?? (i.origem === 'fornecedores' ? 'Sem fornecedor' : null);
  return (
    <section className="fin-aba">
      <ErroTela erro={erro} />
      {itens.length === 0 ? <p className="fin-vazio">Nada a pagar.</p> : (
        <ul className="fin-lista" aria-label="A pagar">
          {itens.map((i) => (
            <li key={`${i.origem}:${i.id}:${i.parcela}`} className={`fin-linha${classeDoVencimento(i)}`}>
              <span className="fin-data">{dataDoDia(i.vencimento)}</span>
              <span className="fin-desc">
                <strong>{i.descricao}</strong>
                <span className="fin-apagado">{[quem(i), i.categoria].filter(Boolean).join(' · ')}</span>
              </span>
              <SeloOrigem origem={i.origem} />
              {i.vencida && <span className="fin-selo fin-selo-vencida">Vencida</span>}
              {i.venceEmBreve && <span className="fin-selo fin-selo-em-breve">Vence em breve</span>}
              <span className="fin-numeros">
                {i.pagoCentavos > 0 && <span className="fin-apagado">{`valor ${reais(i.valorCentavos)}`}</span>}
                <strong className="fin-valor">{reais(i.saldoCentavos)}</strong>
              </span>
              <span className="fin-acoes">
                <button type="button" className="primario" onClick={() => setAcao({ tipo: 'pagar', item: i })}>Pagar</button>
                {i.origem === 'financeiro' && <button type="button" onClick={() => setAcao({ tipo: 'estornar', item: i })}>Estornar</button>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {acao?.tipo === 'pagar' && item && (item.origem === 'fornecedores' ? (
        <PagarConta
          conta={{
            compraId: item.id, fornecedorId: item.fornecedorId, parcela: item.parcela, vencimento: item.vencimento, valorCentavos: item.valorCentavos,
            pagoCentavos: item.pagoCentavos, saldoCentavos: item.saldoCentavos, pagamentos: [],
          }}
          descricao={`${quem(item)} · ${item.descricao}`} aoPagar={concluir} aoFechar={() => setAcao(null)} />
      ) : (
        <Quitar modo="pagar" lancamentoId={item.id} parcela={item.parcela} saldoCentavos={item.saldoCentavos}
          descricao={[item.descricao, item.fornecedorNome].filter(Boolean).join(' · ')} aoConcluir={concluir} aoFechar={() => setAcao(null)} />
      ))}
      {acao?.tipo === 'estornar' && item && (
        <ComGerente titulo="Estornar o lançamento" linha={`${item.descricao} · ${reais(item.valorCentavos)}`} botao="Estornar"
          fazer={(motivo, pin) => window.api.estornarLancamentoFinanceiro(item.id, motivo, pin)}
          aoConcluir={concluir} aoFechar={() => setAcao(null)} />
      )}
    </section>
  );
}
