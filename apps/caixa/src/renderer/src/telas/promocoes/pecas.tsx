import { useEffect, useState, type ReactNode } from 'react';
import { parseReais, type PromocaoProduto } from '@origem/core';

/** Traços (viewBox 24) dos ícones das abas e dos cartões de Promoções, iguais aos do print. */
export const TRACOS = {
  combo: 'M12 3 3 7.5l9 4.5 9-4.5L12 3zM3 7.5v9L12 21l9-4.5v-9M12 12v9',
  camadas: 'M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  etiqueta: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
  imagem: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  calendario: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
} as const;

export function Traco({ d }: { d: string }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

export interface Exemplo { rotulo: string; titulo: string; nota: string }

/**
 * Cartão "Como funciona …" das abas (prints `promocoes *.PNG`): recolhe e a escolha fica guardada em `chave`.
 * `children` (o botão de criar) fica sempre à vista.
 */
export function ComoFunciona({ chave, titulo, chamada, texto, exemplos, extra, icone, rodape, children }: {
  chave: string; titulo: string; chamada: string; texto: string; exemplos: readonly Exemplo[]; extra?: ReactNode;
  icone: string; rodape: ReactNode; children: ReactNode;
}) {
  const [recolhido, setRecolhido] = useState(() => {
    try { return localStorage.getItem(chave) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(chave, recolhido ? '1' : '0'); } catch { /* sem Storage */ }
  }, [chave, recolhido]);
  return (
    <section className="promo-cartao promo-como">
      <div className="promo-como-cabeca">
        <h3>{titulo}</h3>
        <button type="button" className="promo-recolher" aria-expanded={!recolhido} onClick={() => setRecolhido((r) => !r)}>
          {recolhido ? 'mostrar' : 'recolher'}
        </button>
      </div>
      {!recolhido && (
        <>
          <h4 className="promo-chamada">{chamada}</h4>
          <p className="promo-texto">{texto}</p>
          <div className="promo-exemplos">
            {exemplos.map((e) => (
              <div key={e.rotulo} className="promo-exemplo">
                <span className="promo-rotulo">{e.rotulo}</span>
                <strong>{e.titulo}</strong>
                <span className="promo-apagado">{e.nota}</span>
              </div>
            ))}
          </div>
          {extra}
          <p className="promo-rodape"><Traco d={icone} /><span>{rodape}</span></p>
        </>
      )}
      {children}
    </section>
  );
}

/** Janela de escolha por cima da página: abas de categoria (quando há `categoria`), busca e a lista. */
export function Seletor<T extends { id: string; nome: string }>({ titulo, itens, categoria, detalhe, aoEscolher, aoFechar }: {
  titulo: string; itens: T[]; categoria?: (t: T) => string; detalhe?: (t: T) => string;
  aoEscolher: (t: T) => void; aoFechar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<string | null>(null);
  const categorias = categoria ? [...new Set(itens.map(categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')) : [];
  const termo = busca.trim().toLowerCase();
  const mostrados = itens
    .filter((t) => aba === null || categoria?.(t) === aba)
    .filter((t) => termo === '' || t.nome.toLowerCase().includes(termo))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return (
    <div className="promo-fundo">
      <div className="promo-janela" role="dialog" aria-label={titulo}>
        <div className="promo-janela-cabeca">
          <h3>{titulo}</h3>
          <button type="button" className="promo-fechar" aria-label="Fechar" onClick={aoFechar}>×</button>
        </div>
        {categorias.length > 0 && (
          <div className="abas" role="tablist" aria-label="Categorias">
            {[null, ...categorias].map((c) => (
              <button key={c ?? ''} type="button" role="tab" aria-selected={aba === c} className={`aba${aba === c ? ' ativa' : ''}`}
                onClick={() => setAba(c)}>{c ?? 'Todos'}</button>
            ))}
          </div>
        )}
        <input type="search" className="promo-campo" aria-label="Buscar" placeholder="Buscar pelo nome" value={busca} autoFocus
          onChange={(e) => setBusca(e.target.value)} />
        {mostrados.length === 0 ? <p className="promo-apagado">Nada encontrado.</p> : (
          <ul className="promo-escolhas">
            {mostrados.map((t) => (
              <li key={t.id}>
                <button type="button" className="promo-escolha" onClick={() => aoEscolher(t)}>
                  <span>{t.nome}</span>{detalhe && <span className="promo-apagado">{detalhe(t)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Linha com nome, −/+ (− para em 1) e × para remover. */
export function LinhaQuantidade({ nome, detalhe, quantidade, aoMudar, aoRemover }: {
  nome: string; detalhe?: string; quantidade: number; aoMudar: (q: number) => void; aoRemover: () => void;
}) {
  return (
    <li className="promo-linha">
      <span className="promo-linha-nome">{nome}{detalhe && <span className="promo-apagado">{detalhe}</span>}</span>
      <span className="promo-qtd">
        <button type="button" aria-label={`Menos ${nome}`} disabled={quantidade <= 1} onClick={() => aoMudar(quantidade - 1)}>−</button>
        <span aria-label={`Quantidade de ${nome}`}>{quantidade}</span>
        <button type="button" aria-label={`Mais ${nome}`} onClick={() => aoMudar(quantidade + 1)}>+</button>
      </span>
      <button type="button" className="promo-remover" aria-label={`Remover ${nome}`} onClick={aoRemover}>×</button>
    </li>
  );
}

const dois = (n: number) => String(n).padStart(2, '0');

/** ISO → valor do campo datetime-local (hora local, "2026-12-05T18:00"). */
export function paraCampoData(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** ISO → "05/12 18:00" (hora local), para as listas. */
export function dataCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export const centavosParaCampo = (c: number): string => (c / 100).toFixed(2).replace('.', ',');

/**
 * Promoção digitada: a promoção pronta, ou o que falta (mensagem para o rodapé). `preco` é o preço normal (null:
 * ainda não digitado); `msgMenor` é o texto quando a promoção não fica abaixo dele.
 */
export function lerPromocao(
  preco: number | null, texto: string, inicio: string, fim: string,
  msgMenor = 'O preço promocional precisa ser menor que o normal',
): PromocaoProduto | string {
  const centavos = parseReais(texto);
  if (texto.trim() === '' || centavos === null || centavos <= 0) return 'Preço promocional inválido';
  if (preco !== null && centavos >= preco) return msgMenor;
  const i = new Date(inicio);
  const f = new Date(fim);
  if (inicio === '' || fim === '' || Number.isNaN(i.getTime()) || Number.isNaN(f.getTime())) return 'Datas da promoção inválidas';
  if (!(i.getTime() < f.getTime())) return 'O fim deve ser depois do início';
  return { precoCentavos: centavos, inicio: i.toISOString(), fim: f.toISOString() };
}
