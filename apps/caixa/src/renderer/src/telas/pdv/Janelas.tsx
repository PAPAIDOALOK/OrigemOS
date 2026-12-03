import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createMenuSearch, promocaoVigente, type Produto } from '@origem/core';
import { msgErro, reais, textoPreco } from '@origem/ui';
import { Icone } from '../../casca/Menu';
import { ErroTela } from '../comum';
import { ATALHOS } from './Atalhos';

const CAMPOS = 'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * Ao abrir, a janela toma o foco: o primeiro campo dela, ou a própria janela (`tabIndex={-1}`). Assim o que o leitor de
 * código digitar cai na janela, e não na busca do PDV por trás dela. Um campo com `autoFocus` já veio focado e fica.
 */
export function useFocoNaJanela(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const janela = ref.current;
    if (!janela || janela.contains(document.activeElement)) return;
    (janela.querySelector<HTMLElement>(CAMPOS) ?? janela).focus();
  }, [ref]);
}

/** Janela por cima do PDV (fecha no ×, no clique fora e no Esc, pelo PDV). */
export function JanelaPdv({ rotulo, aoFechar, classe, children }: { rotulo: string; aoFechar: () => void; classe?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocoNaJanela(ref);
  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div ref={ref} tabIndex={-1} className={`pdv-janela tela${classe ? ` ${classe}` : ''}`} role="dialog" aria-modal="true" aria-label={rotulo}>
        <button type="button" className="pdv-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        {children}
      </div>
    </div>
  );
}

/** F1: a lista de atalhos do PDV. */
export function JanelaAjuda({ aoFechar }: { aoFechar: () => void }) {
  return (
    <JanelaPdv rotulo="Atalhos do caixa" aoFechar={aoFechar} classe="pdv-janela-pequena">
      <h2 className="pdv-janela-titulo"><Icone nome="ajuda" />Atalhos do caixa</h2>
      <ul className="pdv-ajuda">
        {ATALHOS.map(([tecla, nome]) => <li key={tecla}><kbd>{tecla}</kbd><span>{nome}</span></li>)}
        <li><kbd>Esc</kbd><span>Fechar a janela ou voltar ao caixa</span></li>
      </ul>
    </JanelaPdv>
  );
}

const MAX_RESULTADOS = 8;
const dataHora = (iso: string): string => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** F6: procura pelo nome ou código e mostra o preço, as faixas de atacado e a promoção vigente, sem lançar nada. */
export function JanelaConsultarPreco({ produtos, aoFechar }: { produtos: Map<string, Produto>; aoFechar: () => void }) {
  const [texto, setTexto] = useState('');
  const busca = useMemo(() => {
    const porCategoria = new Map<string, Produto[]>();
    for (const p of produtos.values()) {
      if (!p.ativo) continue;
      porCategoria.set(p.categoria, [...(porCategoria.get(p.categoria) ?? []), p]);
    }
    return createMenuSearch([...porCategoria].map(([name, items]) => ({ name, items })), { mode: 'pdv', fields: { name: 'nome', code: 'codigo' } });
  }, [produtos]);
  const r = texto.trim() === '' ? null : busca.search(texto);
  const achados = r ? r.categories.flatMap((c) => c.items as Produto[]).slice(0, MAX_RESULTADOS) : [];
  const agora = new Date().toISOString();

  return (
    <JanelaPdv rotulo="Consultar preço" aoFechar={aoFechar}>
      <h2 className="pdv-janela-titulo"><Icone nome="busca" />Consultar preço</h2>
      <label className="pdv-busca pdv-janela-busca">
        <Icone nome="busca" />
        <input type="search" aria-label="Produto ou código" placeholder="Produto ou código" autoFocus autoComplete="off"
          value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      {r === null ? <p className="pdv-janela-dica">Digite o nome ou o código do produto.</p>
        : achados.length === 0 ? <p className="pdv-janela-dica">Nenhum produto encontrado.</p> : (
          <ul className="pdv-precos">
            {achados.map((p) => {
              // a promoção da própria combinação não vale nesta etapa: nem linha de promoção nem preço riscado
              const promo = !p.ficha.combinacao && promocaoVigente(p.promocao, agora) ? p.promocao : null;
              return (
                <li key={p.id}>
                  <div className="pdv-preco-nome">
                    <strong>{p.nome}</strong>
                    {p.codigo && <small>{`Código ${p.codigo}`}</small>}
                    {[...p.faixasPreco].sort((a, b) => a.aPartirDe - b.aPartirDe).map((f) => (
                      <small key={f.aPartirDe} className="pdv-preco-faixa">{`A partir de ${f.aPartirDe}: ${reais(f.precoUnitarioCentavos)} cada`}</small>
                    ))}
                    {promo && <small className="pdv-preco-promo">{`Promoção: ${reais(promo.precoCentavos)}${p.ficha.porQuilo ? '/kg' : ''} até ${dataHora(promo.fim)}`}</small>}
                  </div>
                  {/* combinação: "a partir de R$ X" pelos sabores mais baratos (ou nada), nunca R$ 0,00 */}
                  <span className={`pdv-preco-valor${promo ? ' riscado' : ''}`}>{textoPreco(p, produtos.values())}</span>
                </li>
              );
            })}
          </ul>
        )}
    </JanelaPdv>
  );
}

interface Devendo { id: string; nome: string; devidoCentavos: number; semCadastro: boolean }

/** F8: os clientes que devem (nome e valor), do que mais deve ao que menos deve; tocar abre o perfil. */
export function JanelaContasAReceber({ aoAbrirCliente, aoFechar }: { aoAbrirCliente: (id: string) => void; aoFechar: () => void }) {
  const [lista, setLista] = useState<Devendo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => Promise.all([window.api.devedores(), window.api.listarClientes()])).then(([ds, cs]) => {
      if (!vivo) return;
      const nomes = new Map(cs.map((c) => [c.id, c.nome]));
      // quem deve mas não está na lista de clientes (arquivado, por exemplo) aparece, sem abrir perfil
      setLista(ds.filter((d) => d.devidoCentavos > 0)
        .map((d) => ({ id: d.clienteId, nome: nomes.get(d.clienteId) ?? '(sem cadastro)', devidoCentavos: d.devidoCentavos, semCadastro: !nomes.has(d.clienteId) }))
        .sort((a, b) => b.devidoCentavos - a.devidoCentavos));
    }, (e: unknown) => { if (vivo) { setErro(msgErro(e)); setLista([]); } });
    return () => { vivo = false; };
  }, []);

  return (
    <JanelaPdv rotulo="Contas a receber" aoFechar={aoFechar} classe="pdv-janela-pequena">
      <h2 className="pdv-janela-titulo"><Icone nome="pessoa" />Contas a receber</h2>
      <ErroTela erro={erro} />
      {lista === null ? <p>Carregando…</p> : lista.length === 0 ? (!erro && <p className="pdv-janela-dica">Nenhum cliente devendo.</p>) : (
        <ul className="pdv-devedores">
          {lista.map((d) => (
            <li key={d.id}>
              <button type="button" disabled={d.semCadastro} onClick={() => aoAbrirCliente(d.id)}><span>{d.nome}</span><strong>{reais(d.devidoCentavos)}</strong></button>
            </li>
          ))}
        </ul>
      )}
    </JanelaPdv>
  );
}

/** F9 (print `caixa_vender=1 (1)`): devolução (tecla 1) ou troca (tecla 2). */
export function JanelaDevolucao({ aoEscolher, aoFechar }: { aoEscolher: (tipo: 'devolucao' | 'troca') => void; aoFechar: () => void }) {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '1' || e.key === '2') { e.preventDefault(); aoEscolher(e.key === '1' ? 'devolucao' : 'troca'); }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoEscolher]);
  const titulo = 'O cliente voltou com um produto. É devolução ou troca?';
  return (
    <JanelaPdv rotulo={titulo} aoFechar={aoFechar} classe="pdv-janela-devolucao">
      <h2 className="pdv-janela-titulo">{titulo}</h2>
      <p className="pdv-janela-sub">Devolução: o dinheiro volta. Troca: ele leva outro produto.</p>
      <div className="pdv-escolhas">
        <button type="button" className="pdv-escolha-cartao" onClick={() => aoEscolher('devolucao')}>
          <span className="pdv-escolha-topo"><Icone nome="devolver" /><kbd>1</kbd></span>
          <strong>Devolução</strong>
          <span>O item volta ao estoque ou vira perda, e o valor sai da gaveta.</span>
        </button>
        <button type="button" className="pdv-escolha-cartao" onClick={() => aoEscolher('troca')}>
          <span className="pdv-escolha-topo"><Icone nome="consignado" /><kbd>2</kbd></span>
          <strong>Troca</strong>
          <span>O item volta e outro sai. Igual, mais caro ou mais barato: só a diferença passa pelo caixa.</span>
        </button>
      </div>
    </JanelaPdv>
  );
}

const EM_CONSTRUCAO_TROCA = 'Em construção: a troca e a devolução chegam com Trocas e devoluções.';

/** O número do cupom da venda: devolução (print `(2)`) ou troca (print `(3)`). A procura de verdade vem com Trocas e devoluções. */
export function JanelaCupom({ tipo, aoFechar }: { tipo: 'devolucao' | 'troca'; aoFechar: () => void }) {
  const [numero, setNumero] = useState('');
  const [aviso, setAviso] = useState(false);
  const devolucao = tipo === 'devolucao';
  const titulo = devolucao ? 'Qual é o número do cupom?' : 'Troca: qual foi a venda?';
  const ref = useRef<HTMLDivElement>(null);
  useFocoNaJanela(ref);
  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div ref={ref} tabIndex={-1} className={`pdv-janela tela pdv-janela-cupom${devolucao ? '' : ' larga'}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="pdv-cupom-topo">
          <h2 className="pdv-janela-titulo"><Icone nome={devolucao ? 'devolver' : 'consignado'} />{titulo}</h2>
          <button type="button" className="pdv-janela-x" aria-label="Fechar a janela" onClick={aoFechar}>×</button>
        </header>
        <form className="pdv-cupom-corpo" onSubmit={(e) => { e.preventDefault(); setAviso(true); }}>
          <label className="pdv-busca pdv-cupom-campo">
            <Icone nome="busca" />
            <input type="text" inputMode="numeric" aria-label="Número do cupom" placeholder="Número do cupom" autoFocus autoComplete="off"
              value={numero} onChange={(e) => { setNumero(e.target.value); setAviso(false); }} />
          </label>
          <button type="submit" className="pdv-cupom-procurar">{devolucao ? 'Procurar a venda' : 'Abrir a venda'}</button>
          {aviso && <p className="pdv-em-construcao" role="status">{EM_CONSTRUCAO_TROCA}</p>}
        </form>
        <footer className={`pdv-cupom-rodape${devolucao ? '' : ' esquerda'}`}>
          <button type="button" className="pdv-barra-botao" onClick={aoFechar}>Fechar {devolucao && <kbd>Esc</kbd>}</button>
        </footer>
      </div>
    </div>
  );
}
