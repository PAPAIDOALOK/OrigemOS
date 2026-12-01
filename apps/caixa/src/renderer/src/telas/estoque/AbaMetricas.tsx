import { useEffect, useMemo, useState } from 'react';
import type { MetricasEstoque } from '@origem/db';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { msgErro, reais } from '../formato';
import { SubAbas } from './BarraEstoque';
import { ESTE_MES, intervaloDoPeriodo, SeletorPeriodo, type PeriodoEscolhido } from './Periodo';

const SUBABAS = ['Produtos', 'Insumos', 'Fabricação própria', 'Balança'] as const;
type SubAba = (typeof SUBABAS)[number];

const VAZIO = 'Nenhuma venda no período. Amplie a data acima.';
const CARTOES = [
  { classe: 'A', parte: '80% do faturamento', texto: 'Não podem faltar. Ajuste o estoque mínimo destes primeiro.' },
  { classe: 'B', parte: '15% do faturamento', texto: 'Caso a caso.' },
  { classe: 'C', parte: '5% do faturamento', texto: 'Muito item para pouco dinheiro. Candidatos a corte.' },
] as const;

/** Aba Métricas: faturamento por categoria, curva ABC e unidades vendidas das comandas fechadas no período (só Produtos). */
export function AbaMetricas() {
  const [subaba, setSubaba] = useState<SubAba>('Produtos');
  const [m, setM] = useState<MetricasEstoque | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<PeriodoEscolhido>(ESTE_MES);
  // [de, ate): Este mês vai do dia 1 ao dia 1 do seguinte, para o que acontece depois de abrir a aba entrar; datas incompletas não consultam
  const intervalo = useMemo(() => intervaloDoPeriodo(periodo, new Date(), false), [periodo]);

  useEffect(() => {
    if (!intervalo?.ate) return;
    setErro(null);
    let vivo = true;
    window.api.metricasEstoque(intervalo.de, intervalo.ate).then(
      (r) => { if (vivo) setM(r); },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, [intervalo]);

  const total = m?.produtos.reduce((t, p) => t + p.faturamentoCentavos, 0) ?? 0;
  const pct = (centavos: number) => `${total > 0 ? Math.round((centavos * 100) / total) : 0}%`;
  const porUnidades = m ? [...m.produtos].sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR')) : [];
  const vazio = m !== null && m.produtos.length === 0;

  return (
    <div className="est-metricas">
      <div className="est-metricas-topo">
        <SubAbas rotulo="Itens" opcoes={SUBABAS} valor={subaba} aoMudar={setSubaba} />
        <SeletorPeriodo valor={periodo} aoMudar={setPeriodo} compacto />
      </div>
      {subaba !== 'Produtos' ? <EmConstrucao nome={subaba} icone="estoque" /> : (
        <>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <p className="est-metricas-texto">Quanto entrou no período, em que categoria caiu e quais itens fizeram o número.</p>
          {vazio ? <div className="est-vazio">{VAZIO}</div> : m && (
            <ul className="est-metricas-lista" aria-label="Faturamento por categoria">
              {m.porCategoria.map((c) => (
                <li key={c.categoria}><span>{c.categoria || 'Sem categoria'}</span><strong>{reais(c.faturamentoCentavos)}</strong></li>
              ))}
            </ul>
          )}

          <p className="est-metricas-texto">Quanto cada produto traz de dinheiro, e quais sustentam a loja.</p>
          <div className="est-abc">
            {CARTOES.map((c, k) => {
              const dado = m?.classes[k];
              return (
                <div key={c.classe} className={`est-abc-cartao classe-${c.classe.toLowerCase()}`} role="group" aria-label={`Classe ${c.classe}`}>
                  <div className="est-abc-topo"><span>{`Classe ${c.classe}`}</span><span className="est-apagado">{c.parte}</span></div>
                  <strong>{`${dado?.produtos ?? 0} ${dado?.produtos === 1 ? 'produto' : 'produtos'}`}</strong>
                  <span className="est-apagado">{reais(dado?.faturamentoCentavos ?? 0)}</span>
                  <span>{c.texto}</span>
                </div>
              );
            })}
          </div>
          {vazio ? <div className="est-vazio">{VAZIO}</div> : m && (
            <ol className="est-metricas-lista" aria-label="Faturamento por produto">
              {m.produtos.map((p) => (
                <li key={p.produtoId}><span>{p.nome}</span><span className="est-apagado">{pct(p.faturamentoCentavos)}</span><strong>{reais(p.faturamentoCentavos)}</strong></li>
              ))}
            </ol>
          )}

          <p className="est-metricas-texto">Quantas unidades saíram no período. É o número que diz quantas caixas pedir.</p>
          {vazio ? <div className="est-vazio">{VAZIO}</div> : m && (
            <ol className="est-metricas-lista" aria-label="Unidades vendidas">
              {porUnidades.map((p) => (
                <li key={p.produtoId}><span>{p.nome}</span><strong>{`${p.quantidade} un`}</strong></li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
