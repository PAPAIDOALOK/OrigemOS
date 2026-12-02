import { useRef, useState, type ReactNode } from 'react';
import { normalize, type Insumo, type Tarja } from '@origem/core';
import { reais } from '../../formato';
import { IconeChef, positivo } from './Produzir';

/** Peças das telas de fabricar (insumo e produto): ícones, os passos, os ingredientes da receita e as tarjas. */

export const TARJAS: readonly { id: Tarja; rotulo: string }[] = [
  { id: 'zero_acucar', rotulo: 'ZERO AÇÚCAR' }, { id: 'zero_gluten', rotulo: 'ZERO GLÚTEN' }, { id: 'zero_lactose', rotulo: 'ZERO LACTOSE' },
];
/** as tarjas marcadas, na ordem fixa */
export const tarjasEmOrdem = (marcadas: ReadonlySet<Tarja>): Tarja[] => TARJAS.filter((t) => marcadas.has(t.id)).map((t) => t.id);

const ICONE = {
  mais: 'M12 5v14M5 12h14',
  seta: 'M5 12h14M13 6l6 6-6 6',
  check: 'M5 12l5 5L20 7',
  folha: 'M11 20A7 7 0 0 1 4 13c0-6 7-9 16-9 0 9-3 16-9 16zM4 21c3-6 7-9 11-11',
  imagem: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  busca: 'M4 5h10v8H4zM4 11l3-3 3 3M17 17l4 4M14.5 18.5a3 3 0 1 0 0-.01',
  varinha: 'M4 20L16 8M14 4v2M18 6h2M19 2v2M20 10v2',
  sino: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  loja: 'M3 9l2-5h14l2 5M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v7h14v-7M10 20v-4h4v4',
} as const;
export function Icone({ nome }: { nome: keyof typeof ICONE }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONE[nome]} /></svg>;
}

/** Os passos ligados por uma linha: o atual numa pílula, os feitos com check. */
export function Passos({ passos, atual }: { passos: readonly string[]; atual: number }) {
  return (
    <ol className="fab-passos" aria-label="Passos">
      {passos.map((t, k) => (
        <li key={t} className={atual === k + 1 ? 'atual' : atual > k + 1 ? 'feito' : ''} aria-current={atual === k + 1 ? 'step' : undefined}>
          <span className="fab-passo"><span className="fab-passo-n">{atual > k + 1 ? <Icone nome="check" /> : k + 1}</span>{t}</span>
        </li>
      ))}
    </ol>
  );
}

export interface Linha { chave: number; insumoId: string; quantidade: string }
/** garrafa entra na receita em ml; os outros, na unidade do insumo */
const unidadeNaReceita = (i: Insumo | undefined): string => (i?.tipo === 'garrafa' ? 'ml' : i?.unidade ?? '');
/** as quantidades digitadas (NaN quando falta) */
export const quantidadesDe = (linhas: readonly Linha[]): number[] => linhas.map((l) => positivo(l.quantidade));
/** só as linhas já com quantidade entram na receita */
export const componentesDe = (linhas: readonly Linha[]) => linhas.flatMap((l) => {
  const q = positivo(l.quantidade);
  return Number.isNaN(q) ? [] : [{ insumoId: l.insumoId, quantidade: q }];
});

/**
 * "O que foi usado para fabricar": a lista de ingredientes (quantidade, custo da linha, Tirar), a escolha entre os insumos
 * ativos que ainda não estão na receita e o botão tracejado. `bloqueio` esmaece tudo e põe a pílula por cima (print do
 * produto pronto, passo 3, sem o tamanho da unidade). `children` entra no fim (o custo de cada unidade). `marca` põe uma
 * peça a mais em cada linha (o "dá para tirar" do fabrico na hora).
 */
export function Ingredientes({ linhas, aoMudar, insumos, custos, bloqueio = null, titulo = 'O que foi usado para fabricar', marca, children }: {
  linhas: readonly Linha[]; aoMudar: (ls: Linha[]) => void; insumos: Map<string, Insumo>; custos: Map<string, number>;
  bloqueio?: string | null; titulo?: string; marca?: (l: Linha, nome: string) => ReactNode; children?: ReactNode;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const [busca, setBusca] = useState('');
  const proxima = useRef(linhas.reduce((m, l) => Math.max(m, l.chave + 1), 0));
  const escolhidos = new Set(linhas.map((l) => l.insumoId));
  const termo = normalize(busca.trim());
  const candidatos = [...insumos.values()]
    .filter((i) => i.ativo && !escolhidos.has(i.id) && (termo === '' || normalize(i.nome).includes(termo)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  function adicionar(i: Insumo) {
    aoMudar([...linhas, { chave: proxima.current++, insumoId: i.id, quantidade: '' }]);
    setEscolhendo(false);
    setBusca('');
  }

  return (
    <div className={`fab-receita${bloqueio ? ' bloqueada' : ''}`}>
      <h5 className="fab-titulo-receita"><IconeChef className="fab-chef-p" />{titulo}</h5>
      {bloqueio && <p className="fab-pilula">{bloqueio}</p>}
      {linhas.length === 0 ? (
        <p className="fab-vazio">Nenhum insumo ainda. O custo do produto sai da soma do que você usar aqui.</p>
      ) : (
        <ul className={`fab-ingredientes${marca ? ' com-marca' : ''}`} aria-label="Ingredientes">
          {linhas.map((l) => {
            const i = insumos.get(l.insumoId);
            const n = i?.nome ?? l.insumoId;
            const c = custos.get(l.insumoId) ?? 0;
            const q = positivo(l.quantidade);
            return (
              <li key={l.chave}>
                <span className="fab-ing-nome">{n}</span>
                <span className="fab-com-unidade">
                  <input aria-label={`Quantidade de ${n}`} inputMode="decimal" className="fab-numero" placeholder="0" value={l.quantidade}
                    onChange={(e) => aoMudar(linhas.map((x) => (x.chave === l.chave ? { ...x, quantidade: e.target.value } : x)))} />
                  <span>{unidadeNaReceita(i)}</span>
                </span>
                {marca?.(l, n)}
                <span className="fab-ing-custo">{c > 0 ? (Number.isNaN(q) ? '' : reais(Math.round(q * c))) : 'Sem custo'}</span>
                <button type="button" className="fab-tirar" aria-label={`Tirar ${n}`}
                  onClick={() => aoMudar(linhas.filter((x) => x.chave !== l.chave))}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      {escolhendo && !bloqueio ? (
        <div className="fab-escolha">
          <input aria-label="Buscar ingrediente" placeholder="Nome do insumo" value={busca} autoFocus onChange={(e) => setBusca(e.target.value)} />
          {candidatos.length === 0 ? <p className="fab-ajuda">Nenhum insumo para escolher.</p> : (
            <ul aria-label="Escolher ingrediente">
              {candidatos.map((i) => (
                <li key={i.id}><button type="button" onClick={() => adicionar(i)}>{i.nome}</button></li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <button type="button" className="fab-adicionar" disabled={bloqueio !== null} onClick={() => setEscolhendo(true)}>
          <Icone nome="mais" />Adicionar ingrediente · clique para escolher
        </button>
      )}
      {children}
    </div>
  );
}

/** Cartão das tarjas (ZERO AÇÚCAR / GLÚTEN / LACTOSE): marcada fica verde. */
export function CartaoTarjas({ titulo, sub, marcadas, aoMudar }: {
  titulo: string; sub: string; marcadas: ReadonlySet<Tarja>; aoMudar: (s: ReadonlySet<Tarja>) => void;
}) {
  const id = `fab-tarjas-${titulo.replace(/\s+/g, '-')}`;
  return (
    <section className="fab-cartao" aria-labelledby={id}>
      <h4 id={id}>{titulo}</h4>
      <p className="fab-sub">{sub}</p>
      <div className="fab-tarjas">
        {TARJAS.map((t) => (
          <label key={t.id} className={`fab-tarja${marcadas.has(t.id) ? ' marcada' : ''}`}>
            <input type="checkbox" checked={marcadas.has(t.id)} onChange={() => {
              const novo = new Set(marcadas);
              if (novo.has(t.id)) novo.delete(t.id); else novo.add(t.id);
              aoMudar(novo);
            }} />
            <span className="fab-selo"><Icone nome="folha" />{t.rotulo}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
