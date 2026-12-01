import { useMemo, useState } from 'react';
import type { Produto } from '@origem/core';
import { createMenuSearch } from '@origem/core';
import { BOTAO } from './estilo';

/**
 * Lista de produtos agrupada por categoria, com busca tolerante a acentos e erros de digitação.
 * `consulta`: quem já tem o próprio campo de busca (o PDV) passa o texto, e a lista não mostra outro campo.
 */
export function BuscaProdutos({ produtos, aoEscolher, consulta: externa }: {
  produtos: Produto[]; aoEscolher: (p: Produto) => void; consulta?: string;
}) {
  const [interna, setConsulta] = useState('');
  const consulta = externa ?? interna;
  const busca = useMemo(() => {
    const porCategoria = new Map<string, Produto[]>();
    for (const p of produtos) {
      const l = porCategoria.get(p.categoria) ?? [];
      l.push(p);
      porCategoria.set(p.categoria, l);
    }
    return createMenuSearch([...porCategoria].map(([name, items]) => ({ name, items })), { mode: 'pdv', fields: { name: 'nome', code: 'codigo' } });
  }, [produtos]);
  const r = busca.search(consulta);

  return (
    <div className="busca-produtos">
      {externa === undefined && (
        <input style={BOTAO} aria-label="Buscar produto" placeholder="Buscar produto" value={consulta} onChange={(e) => setConsulta(e.target.value)} />
      )}
      {r.total === 0 && consulta.trim() !== '' && (
        <p>Nenhum produto encontrado{r.suggestion ? `. Quis dizer "${r.suggestion}"?` : ''}</p>
      )}
      {r.categories.map((c) => (
        <section key={String(c.name)}>
          <h3>{String(c.name)}</h3>
          <ul className="lista-insumos">
            {(c.items as Produto[]).map((p) => (
              <li key={p.id}><button type="button" style={BOTAO} onClick={() => aoEscolher(p)}>{p.nome}</button></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
