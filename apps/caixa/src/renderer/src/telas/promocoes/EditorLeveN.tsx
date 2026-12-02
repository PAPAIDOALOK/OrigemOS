import { useEffect, useState } from 'react';
import { parseReais, tabelaLeveN, validarRegraLeveN, type Produto, type RegraLeveN } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { usePagina } from '../../casca/navegacao';
import { ErroTela } from '../comum';
import { centavosParaCampo, LinhaQuantidade, paraCampoData, Seletor } from './pecas';

export const MSG_ACOMPANHA = 'O que vai junto não pode ter escolhas nem ser combo';

/** Campo datetime-local → ISO (vazio ou inválido: sem data). */
function deCampoData(v: string): string | null {
  if (v === '') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Nova regra / Editar regra do Leve N (print `loja.360giro.com.br_promocoes_leve-n.png`): nome, ativa, categorias e/ou
 * produtos, "Leve N por R$", acompanha, vigência e, à direita, a tabela de quanto sai de 1 a N+1 com um dos produtos.
 */
export function EditorLeveN({ regra, aoCancelar, aoSalvar }: { regra: RegraLeveN | null; aoCancelar: () => void; aoSalvar: () => void }) {
  usePagina(regra ? 'Editar regra' : 'Nova regra', aoCancelar);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [nome, setNome] = useState(regra?.nome ?? '');
  const [ativa, setAtiva] = useState(regra?.ativa ?? true);
  const [categorias, setCategorias] = useState<string[]>(regra?.categorias ?? []);
  const [escolhidos, setEscolhidos] = useState<string[]>(regra?.produtos ?? []);
  const [busca, setBusca] = useState('');
  const [n, setN] = useState(regra ? String(regra.n) : '3');
  const [preco, setPreco] = useState(regra ? centavosParaCampo(regra.precoGrupoCentavos) : '');
  const [acompanha, setAcompanha] = useState(regra?.acompanha ?? null);
  const [inicio, setInicio] = useState(paraCampoData(regra?.inicio ?? null));
  const [fim, setFim] = useState(paraCampoData(regra?.fim ?? null));
  const [exemploId, setExemploId] = useState<string | null>(null);
  const [seletor, setSeletor] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    window.api.listarProdutos()
      .then((ps) => { if (vivo) setProdutos(ps); })
      .catch((e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);

  const porId = new Map(produtos.map((p) => [p.id, p]));
  const todasCategorias = [...new Set([...produtos.map((p) => p.categoria), ...categorias].filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const termo = busca.trim().toLowerCase();
  const achados = termo === '' ? [] : produtos
    .filter((p) => p.ativo && !escolhidos.includes(p.id) && p.nome.toLowerCase().includes(termo))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const rascunho: RegraLeveN = {
    // lojaId vazio na regra nova: o main grava com a loja dele
    id: regra?.id ?? 'nova', lojaId: regra?.lojaId ?? '', nome: nome.trim(), categorias, produtos: escolhidos,
    n: n.trim() === '' ? Number.NaN : Number(n), precoGrupoCentavos: parseReais(preco) ?? 0, acompanha,
    inicio: deCampoData(inicio), fim: deCampoData(fim), ativa, atualizadoEm: regra?.atualizadoEm ?? '',
  };
  const junto = acompanha ? porId.get(acompanha.produtoId) : undefined;
  let falta: string | null = null;
  if (!nome.trim()) falta = 'Falta o nome da regra';
  else {
    try { validarRegraLeveN(rascunho); } catch (e) { falta = msgErro(e); }
  }
  if (!falta && junto && (junto.combo || junto.ficha.combinacao || junto.ficha.grupos.length > 0)) falta = MSG_ACOMPANHA;

  // a tabela usa um produto que entra na regra (o mais barato, ou o que a pessoa escolher)
  const candidatos = produtos
    .filter((p) => p.ativo && p.precoCentavos > 0 && (escolhidos.includes(p.id) || categorias.includes(p.categoria)))
    .sort((a, b) => a.precoCentavos - b.precoCentavos || a.nome.localeCompare(b.nome, 'pt-BR'));
  const exemplo = candidatos.find((p) => p.id === exemploId) ?? candidatos[0];
  const nValido = Number.isInteger(rascunho.n) && rascunho.n >= 2 && rascunho.precoGrupoCentavos > 0;
  const tabela = exemplo && nValido ? tabelaLeveN(rascunho, exemplo.precoCentavos, rascunho.n + 1) : [];

  const alternar = (c: string) => setCategorias((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));

  async function salvar() {
    if (salvando || falta) return;
    const r: RegraLeveN = { ...rascunho, id: regra?.id ?? crypto.randomUUID(), atualizadoEm: new Date().toISOString() };
    setSalvando(true);
    setErro(null);
    try {
      await window.api.salvarRegraLeveN(r);
      aoSalvar();
    } catch (e) {
      setErro(msgErro(e));
      setSalvando(false);
    }
  }

  return (
    <div className="promo-editor">
      <div className="promo-editor-corpo promo-editor-corpo-largo">
        <div className="promo-editor-principal">
          <section className="promo-cartao">
            <div className="promo-nome-status">
              <label className="promo-rotulo-campo">Nome da regra
                <input className="promo-campo" placeholder="Ex.: Cervejas 3 por 25" value={nome} onChange={(e) => setNome(e.target.value)} />
              </label>
              <label className="promo-marcar">
                <input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} />Ativa
              </label>
            </div>

            <h3 className="promo-cartao-titulo">Quais produtos entram</h3>
            <p className="promo-apagado promo-sem-margem">
              Uma categoria inteira, ou produtos soltos que somam entre si (Coca lata e Coca Zero lata).
            </p>
            {todasCategorias.length > 0 && (
              <div className="promo-fichas" role="group" aria-label="Categorias">
                {todasCategorias.map((c) => (
                  <button key={c} type="button" className={`promo-ficha${categorias.includes(c) ? ' ativa' : ''}`}
                    aria-pressed={categorias.includes(c)} onClick={() => alternar(c)}>{c}</button>
                ))}
              </div>
            )}
            <input type="search" className="promo-campo" aria-label="Buscar produto pelo nome" placeholder="Buscar produto pelo nome"
              value={busca} onChange={(e) => setBusca(e.target.value)} />
            {termo !== '' && (achados.length === 0 ? <p className="promo-apagado promo-sem-margem">Nenhum produto com esse nome.</p> : (
              <ul className="promo-escolhas" aria-label="Produtos encontrados">
                {achados.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="promo-escolha" onClick={() => { setEscolhidos((es) => [...es, p.id]); setBusca(''); }}>
                      <span>{p.nome}</span><span className="promo-apagado">{reais(p.precoCentavos)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
            {escolhidos.length > 0 && (
              <ul className="promo-fichas" aria-label="Produtos escolhidos">
                {escolhidos.map((id) => {
                  const nomeP = porId.get(id)?.nome ?? 'Produto removido';
                  return (
                    <li key={id} className="promo-ficha ativa">
                      {nomeP}
                      <button type="button" className="promo-ficha-x" aria-label={`Tirar ${nomeP}`}
                        onClick={() => setEscolhidos((es) => es.filter((x) => x !== id))}>×</button>
                    </li>
                  );
                })}
              </ul>
            )}

            <h3 className="promo-cartao-titulo">A regra</h3>
            <div className="promo-regra">
              <label>Leve
                <input className="promo-campo promo-campo-n" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} />
              </label>
              <label>por R$
                <input className="promo-campo promo-campo-curto" inputMode="decimal" placeholder="0,00" value={preco}
                  onChange={(e) => setPreco(e.target.value)} />
              </label>
            </div>
            <p className="promo-apagado promo-sem-margem">
              {`A cada ${nValido ? rascunho.n : 'N'} fecha um grupo; o que sobrar sai no preço normal.`}
            </p>

            <h3 className="promo-cartao-titulo">Acompanha (opcional)</h3>
            <p className="promo-apagado promo-sem-margem">Embalagem, brinde, fecho: saem do estoque a cada grupo fechado, sem cobrar.</p>
            {acompanha ? (
              <ul className="promo-linhas" aria-label="Acompanha">
                <LinhaQuantidade nome={junto?.nome ?? 'Produto removido'} quantidade={acompanha.quantidade}
                  aoMudar={(q) => setAcompanha({ ...acompanha, quantidade: q })} aoRemover={() => setAcompanha(null)} />
              </ul>
            ) : (
              <button type="button" className="promo-adicionar" onClick={() => setSeletor(true)}>+ Adicionar acompanhamento · clique para escolher</button>
            )}

            <div className="promo-vigencia">
              <label className="promo-rotulo-campo">Vigência (opcional): de
                <input className="promo-campo" type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </label>
              <label className="promo-rotulo-campo">até
                <input className="promo-campo" type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
              </label>
            </div>
          </section>

          <ErroTela erro={erro} />
          <div className="promo-editor-rodape">
            <span className="promo-apagado" role="status">{falta}</span>
            <div className="promo-botoes">
              <button type="button" onClick={aoCancelar}>Cancelar</button>
              <button type="button" className="primario" disabled={falta !== null || salvando} onClick={() => void salvar()}>
                {regra ? 'Salvar regra' : 'Criar regra'}
              </button>
            </div>
          </div>
        </div>

        <aside className="promo-previa" aria-label="Como fica no caixa">
          <span className="promo-rotulo">COMO FICA NO CAIXA</span>
          {!exemplo ? <p className="promo-vazio">Escolha uma categoria ou produto pra ver.</p> : (
            <div className="promo-card promo-tabela-cartao">
              {candidatos.length > 1 ? (
                <label className="promo-rotulo-campo">Exemplo com
                  <select className="promo-campo" value={exemplo.id} onChange={(e) => setExemploId(e.target.value)}>
                    {candidatos.map((p) => <option key={p.id} value={p.id}>{`${p.nome} (${reais(p.precoCentavos)})`}</option>)}
                  </select>
                </label>
              ) : <span className="promo-apagado">{`Exemplo com ${exemplo.nome} (${reais(exemplo.precoCentavos)})`}</span>}
              {tabela.length > 0 && (
                <table className="promo-tabela" aria-label="Tabela do Leve N">
                  <thead><tr><th>Leva</th><th>Paga</th><th>Economiza</th></tr></thead>
                  <tbody>
                    {tabela.map((l) => {
                      const economia = l.quantidade * exemplo.precoCentavos - l.totalCentavos;
                      return (
                        <tr key={l.quantidade}>
                          <td>{l.quantidade}</td>
                          <td>{reais(l.totalCentavos)}</td>
                          <td>{economia > 0 ? reais(economia) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {tabela.length > 0 && tabela[rascunho.n - 1]!.totalCentavos >= rascunho.n * exemplo.precoCentavos && (
                <span className="promo-apagado">{`Com esse preço, ${rascunho.n} de ${exemplo.nome} não sai mais barato que o avulso.`}</span>
              )}
            </div>
          )}
        </aside>
      </div>

      {seletor && (
        <Seletor titulo="Escolher acompanhamento" itens={produtos.filter((p) => p.ativo && !p.ficha.combinacao)} categoria={(p) => p.categoria}
          aoFechar={() => setSeletor(false)}
          aoEscolher={(p) => { setAcompanha({ produtoId: p.id, quantidade: 1 }); setSeletor(false); }} />
      )}
    </div>
  );
}
