import { useId, useState } from 'react';
import { normalize, type VendaRelatorio } from '@origem/core';
import { fmtNum, reais } from '@origem/ui';
import type { NomesRelatorio } from '@origem/db';
import type { RelatorioVendasComNomes } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, hora, NOME_FORMA, useRelatorio } from './dados';
import type { CardRelatorio, Coluna, DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';
import '../clientes/clientes.css';

type Porta = 'todos' | 'balcao' | 'loja';
const PORTAS: readonly { valor: Porta; rotulo: string }[] = [{ valor: 'todos', rotulo: 'Todos' }, { valor: 'balcao', rotulo: 'Balcão' }, { valor: 'loja', rotulo: 'Loja online' }];

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Nº' }, { rotulo: 'Data e hora' }, { rotulo: 'Tipo' }, { rotulo: 'Cliente' }, { rotulo: 'Operador' },
  { rotulo: 'Itens', tipo: 'numero' }, { rotulo: 'Desconto', tipo: 'dinheiro' }, { rotulo: 'Total', tipo: 'dinheiro' }, { rotulo: 'Formas' },
];

/** "Mesa 3", "C: Rita" (comanda por nome ou cartão) ou "Balcão" */
export function tipoDaVenda(v: VendaRelatorio, nomes: NomesRelatorio): string {
  if (v.tipo === 'balcao') return 'Balcão';
  if (v.tipo === 'mesa') return `Mesa ${v.mesaId === null ? '' : nomes.mesas[v.mesaId] ?? ''}`.trim();
  return `C: ${v.nome ?? v.cartao ?? v.numeroNome ?? ''}`;
}
const clienteDa = (v: VendaRelatorio, nomes: NomesRelatorio): string | null => (v.clienteId === null ? null : nomes.clientes[v.clienteId] ?? null);
const pessoa = (id: string, nomes: NomesRelatorio): string => nomes.pessoas[id] ?? id;

/** A busca "Nº da venda ou cliente": o número exato (aceita "Nº 7" e "#7") ou parte do nome do cliente ou da comanda. */
function casa(v: VendaRelatorio, busca: string, nomes: NomesRelatorio): boolean {
  const q = busca.trim();
  if (q === '') return true;
  const numero = q.replace(/^(n[º°o]?\.?|#)\s*/i, '');
  if (/^\d+$/.test(numero) && v.numero === Number(numero)) return true;
  const alvo = normalize(q);
  return [clienteDa(v, nomes), v.nome].some((n) => n !== null && normalize(n).includes(alvo));
}

/** O detalhe da venda: os itens com quem lançou, o desconto, o total e as formas. */
function DetalheVenda({ venda, nomes, aoFechar }: { venda: VendaRelatorio; nomes: NomesRelatorio; aoFechar: () => void }) {
  const tituloId = useId();
  return (
    <div className="cli-fundo-dialogo" onClick={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="cli-dialogo rel-detalhe" role="dialog" aria-modal="true" aria-labelledby={tituloId}>
        <h3 id={tituloId}>{`Venda Nº ${venda.numero}`}</h3>
        <p className="rel-apagado">{`${tipoDaVenda(venda, nomes)} · fechada em ${dataHora(venda.fechadaEm)} por ${pessoa(venda.fechadaPor, nomes)}`}</p>
        <ul className="rel-itens">
          {venda.itens.map((i) => (
            <li key={i.itemId}>
              <div>
                <strong>{`${fmtNum(i.quantidade)} × ${nomes.produtos[i.produtoId] ?? i.produtoId}`}</strong>
                <span className="rel-apagado">{`lançado por ${pessoa(i.lancadoPor, nomes)} às ${hora(i.lancadoEm)}`}</span>
                {i.descontoCentavos > 0 && <span className="rel-apagado">{`desconto ${reais(i.descontoCentavos)}`}</span>}
              </div>
              <span>{reais(i.vendidoCentavos)}</span>
            </li>
          ))}
        </ul>
        <p className="rel-detalhe-total"><strong>{`Total ${reais(venda.vendidoCentavos)}`}</strong></p>
        {venda.formas.length > 0 && (
          <p className="rel-apagado">{venda.formas.map((f) => `${NOME_FORMA[f.forma]} ${reais(f.valorCentavos)}`).join(' + ')}</p>
        )}
        {venda.consumoInternoCentavos > 0 && <p className="rel-apagado">{`Consumo interno ${reais(venda.consumoInternoCentavos)}`}</p>}
        <div className="acoes cli-botoes"><button type="button" onClick={aoFechar}>Fechar</button></div>
      </div>
    </div>
  );
}

/**
 * Vendas detalhadas (igual ao print `relatorios .png`): os 4 cards, PORTA, a busca, os cards Balcão / Loja online,
 * Exportar e a tabela "Todas as vendas". Clicar na venda abre o detalhe.
 */
export function AbaVendasDetalhadas({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioVendas(p), escolhido);
  const [porta, setPorta] = useState<Porta>('todos');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<VendaRelatorio | null>(null);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const r: RelatorioVendasComNomes = dados;
  const { nomes } = r;

  const visiveis = porta === 'loja' ? [] : r.vendas.filter((v) => casa(v, busca, nomes));
  const cards: CardRelatorio[] = [
    { rotulo: 'Vendido', valor: reais(r.resumo.vendidoCentavos), nota: 'O recebido está no Financeiro' },
    { rotulo: 'Vendas', valor: fmtNum(r.resumo.vendas) },
    { rotulo: 'Ticket médio', valor: reais(r.resumo.ticketMedioCentavos) },
    { rotulo: 'Unidades vendidas', valor: fmtNum(r.resumo.unidades), nota: 'o pacote conta as unidades dele' },
  ];
  const tabela: DadosTabela = {
    titulo: 'Todas as vendas', subtitulo: 'Balcão e loja online, na ordem em que aconteceram.', colunas: COLUNAS,
    linhas: visiveis.map((v) => [
      String(v.numero), dataHora(v.fechadaEm), tipoDaVenda(v, nomes), clienteDa(v, nomes), pessoa(v.fechadaPor, nomes),
      v.itens.reduce((t, i) => t + i.quantidade, 0), v.descontoCentavos, v.vendidoCentavos,
      v.formas.length === 0 ? null : v.formas.map((f) => NOME_FORMA[f.forma]).join(' + '),
    ]),
    totalCentavos: visiveis.reduce((t, v) => t + v.vendidoCentavos, 0),
  };

  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <div className="rel-porta" role="group" aria-label="Porta">
        <span className="rel-rotulo-filtro">PORTA</span>
        {PORTAS.map((p) => (
          <button key={p.valor} type="button" className={`rel-chip${porta === p.valor ? ' ativa' : ''}`} aria-pressed={porta === p.valor}
            onClick={() => setPorta(p.valor)}>{p.rotulo}</button>
        ))}
      </div>
      <label className="rel-busca">
        <Traco d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" />
        <input type="search" placeholder="Nº da venda ou cliente" aria-label="Nº da venda ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <div className="rel-cards rel-cards-porta">
        <div className="rel-card">
          <span className="rel-card-rotulo">Balcão</span>
          <strong className="rel-card-valor rel-card-valor-menor">{reais(r.porta.balcao.valorCentavos)}</strong>
          <span className="rel-card-nota">{`${r.porta.balcao.vendas} venda(s)`}</span>
        </div>
        <div className="rel-card">
          <span className="rel-card-rotulo">Loja online</span>
          <strong className="rel-card-valor rel-card-valor-menor">{reais(r.porta.lojaOnline.valorCentavos)}</strong>
          <span className="rel-card-nota">{`${r.porta.lojaOnline.pedidos} pedido(s)`}</span>
        </div>
      </div>
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <TabelaRelatorio tabela={tabela} aoAbrir={(k) => setAberta(visiveis[k] ?? null)} />
      {aberta && <DetalheVenda venda={aberta} nomes={nomes} aoFechar={() => setAberta(null)} />}
    </div>
  );
}
