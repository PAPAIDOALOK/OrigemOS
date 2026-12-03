import { useEffect, useId, useState, type ReactNode } from 'react';
import type { FormaPagamentoCompra, Fornecedor } from '@origem/core';
import { msgErro } from '@origem/ui';
import { NOME_FORMA_COMPRA } from '../../fornecedores/PagarConta';
import type { AbaFinanceiro } from '../Financeiro';

/** O que se lança (os 4 cartões do print lancar-custo). */
export type TipoLancar = 'a_receber' | 'a_pagar' | 'pago' | 'recorrente';

export const TRACOS_LANCAR = {
  a_receber: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  a_pagar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M15.5 14.5V16l1 1M19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  pago: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12l2.5 2.5 4.5-5',
  recorrente: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  foto: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  imagem: 'M20 12v7H4V5h8M4 16l5-5 4 4 2-2 5 5M17 3v6M14 6h6M9 9.5a1.5 1.5 0 1 1 0-.01',
  mao: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
  mais: 'M12 5v14M5 12h14',
  lixeira: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  salvar: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 14h8v7H8z',
  imprimir: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  lupa: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  pessoa: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  fechar: 'M6 6l12 12M18 6L6 18',
} as const;

export function Traco({ d }: { d: string }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

export const NOME_TIPO: Record<TipoLancar, string> = {
  a_receber: 'A receber', a_pagar: 'A pagar', pago: 'Pago', recorrente: 'Recorrente (pago todo mês)',
};

/** A aba do Financeiro com o nome da escolha (para onde a tela volta depois de lançar). */
export const ABA_DO_TIPO: Record<TipoLancar, AbaFinanceiro> = {
  a_receber: 'A receber', a_pagar: 'A pagar', pago: 'Pagos', recorrente: 'Recorrentes',
};

/** O "← Voltar" do print, acima do título. */
export function VoltarLink({ aoVoltar }: { aoVoltar: () => void }) {
  return (
    <button type="button" className="lan-voltar" onClick={aoVoltar}>
      <span className="lan-seta">←</span> Voltar
    </button>
  );
}

export function Cabeca({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <header className="lan-cabeca">
      <h2>{titulo}</h2>
      <p>{texto}</p>
    </header>
  );
}

/** A pílula do tipo com "· trocar" (volta para os 4 cartões). */
export function PilulaTipo({ tipo, aoTrocar }: { tipo: TipoLancar; aoTrocar: () => void }) {
  return (
    <button type="button" className="lan-pilula" aria-label={`${NOME_TIPO[tipo]} · trocar`} onClick={aoTrocar}>
      <Traco d={TRACOS_LANCAR[tipo]} />
      <strong>{NOME_TIPO[tipo]}</strong>
      <span className="lan-trocar">{' · trocar'}</span>
    </button>
  );
}

/** Um cartão grande do print (ícone, título e texto); o nome acessível começa pelo título. */
export function Cartao({ icone, titulo, texto, aoEscolher }: { icone: string; titulo: string; texto: string; aoEscolher: () => void }) {
  return (
    <button type="button" className="lan-cartao" onClick={aoEscolher}>
      <span className="lan-cartao-icone"><Traco d={icone} /></span>
      <strong className="lan-cartao-titulo">{titulo}</strong>
      <span className="lan-cartao-texto">{texto}</span>
    </button>
  );
}

const FORMAS: readonly FormaPagamentoCompra[] = ['dinheiro', 'pix', 'debito', 'credito', 'boleto', 'cheque', 'transferencia'];

/**
 * Forma de pagamento (select do print). `comCaixa`: "Dinheiro do caixa" entra no fim, e só com o caixa aberto
 * (vira sangria) — só no Pago.
 */
export function SelectForma({ id, valor, aoMudar, comCaixa = false }: {
  id: string; valor: FormaPagamentoCompra; aoMudar: (f: FormaPagamentoCompra) => void; comCaixa?: boolean;
}) {
  const [caixaAberto, setCaixaAberto] = useState(false);
  useEffect(() => {
    if (!comCaixa) return;
    let vivo = true;
    Promise.resolve().then(() => window.api.sessaoAberta()).then((s) => { if (vivo) setCaixaAberto(s !== null); }, () => {});
    return () => { vivo = false; };
  }, [comCaixa]);
  const formas = comCaixa && caixaAberto ? [...FORMAS, 'dinheiro_caixa' as const] : FORMAS;
  return (
    <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value as FormaPagamentoCompra)}>
      {formas.map((f) => <option key={f} value={f}>{NOME_FORMA_COMPRA[f]}</option>)}
    </select>
  );
}

/** Item sem valor (ou R$ 0,00) nas telas de Confira: nada some calado do total */
export const MSG_VALOR_DO_ITEM = 'Informe o valor de cada item';

export const NOVA = '__nova';

/**
 * Categoria: as padrão, as já usadas e `+ nova` (texto livre, com "Usar"). `vazio`: o texto da opção sem categoria.
 * A nova entra na lista de todos os selects da tela (`aoCriar`).
 */
export function EscolhaCategoria({ id, valor, categorias, vazio, aoMudar, aoCriar, rotulo }: {
  id?: string; valor: string; categorias: readonly string[]; vazio: string; aoMudar: (c: string) => void; aoCriar: (c: string) => void;
  /** aria-label quando não há <label htmlFor> */
  rotulo?: string;
}) {
  const [nova, setNova] = useState<string | null>(null);
  const novaId = useId();
  if (nova !== null) {
    const usar = () => {
      const c = nova.trim();
      if (c === '') return;
      aoCriar(c);
      aoMudar(c);
      setNova(null);
    };
    return (
      <span className="lan-nova-categoria">
        <label className="lan-oculto" htmlFor={novaId}>Nova categoria</label>
        <input id={novaId} type="text" autoFocus placeholder="Nome da categoria" value={nova} onChange={(e) => setNova(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); usar(); } if (e.key === 'Escape') setNova(null); }} />
        <button type="button" onClick={usar} disabled={nova.trim() === ''}>Usar</button>
        <button type="button" onClick={() => setNova(null)}>Cancelar</button>
      </span>
    );
  }
  const lista = valor !== '' && !categorias.includes(valor) ? [...categorias, valor] : categorias;
  return (
    <select id={id} aria-label={rotulo} value={valor} onChange={(e) => (e.target.value === NOVA ? setNova('') : aoMudar(e.target.value))}>
      <option value="">{vazio}</option>
      {lista.map((c) => <option key={c} value={c}>{c}</option>)}
      <option value={NOVA}>+ nova</option>
    </select>
  );
}

/** O fornecedor da tela: o cadastrado (id) ou só o nome digitado. */
export interface FornecedorEscolhido { id: string | null; nome: string }

/** O fornecedor que vai no lançamento: digitado igual (sem maiúsculas e espaços) a um cadastrado vira o cadastrado. */
export function ligarFornecedor(f: FornecedorEscolhido, fornecedores: readonly Fornecedor[]): { fornecedorId: string | null; fornecedorNome: string | null } {
  const nome = f.nome.trim();
  if (f.id !== null) return { fornecedorId: f.id, fornecedorNome: nome || null };
  const igual = nome === '' ? undefined : fornecedores.find((x) => x.nome.trim().toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR'));
  return igual ? { fornecedorId: igual.id, fornecedorNome: igual.nome } : { fornecedorId: null, fornecedorNome: nome || null };
}

/** Fornecedor "Buscar cadastrado ou digitar": as sugestões são os cadastrados ativos; o que for digitado vale como nome. */
export function CampoFornecedor({ id, valor, fornecedores, aoMudar }: {
  id: string; valor: FornecedorEscolhido; fornecedores: readonly Fornecedor[]; aoMudar: (f: FornecedorEscolhido) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const termo = valor.nome.trim().toLowerCase();
  const achados = valor.id !== null || termo === '' ? [] : fornecedores.filter((f) => f.nome.toLowerCase().includes(termo)).slice(0, 8);
  return (
    <div className="lan-fornecedor">
      <input id={id} type="text" autoComplete="off" placeholder="Buscar cadastrado ou digitar" value={valor.nome}
        role="combobox" aria-expanded={aberto && achados.length > 0} aria-autocomplete="list"
        onChange={(e) => { aoMudar({ id: null, nome: e.target.value }); setAberto(true); }}
        onFocus={() => setAberto(true)} onBlur={() => setAberto(false)} />
      {valor.id !== null && <span className="lan-selo">cadastrado</span>}
      {aberto && achados.length > 0 && (
        <div className="lan-sugestoes" role="listbox" aria-label="Fornecedores cadastrados">
          {achados.map((f) => (
            <button key={f.id} type="button" role="option" aria-selected="false"
              onMouseDown={(e) => e.preventDefault()} onClick={() => { aoMudar({ id: f.id, nome: f.nome }); setAberto(false); }}>
              {f.nome}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Campo com rótulo em cima (como no print). */
export function Campo({ rotulo, para, children, nota }: { rotulo: string; para: string; children: ReactNode; nota?: string }) {
  return (
    <div className="lan-campo">
      <label className="lan-rotulo" htmlFor={para}>{rotulo}</label>
      {children}
      {nota && <p className="lan-nota">{nota}</p>}
    </div>
  );
}

/**
 * O painel TOTAL (à direita no print) com o botão de lançar, a pendência e o erro. `linhas`: o resumo abaixo do total
 * (A receber: Itens, Cliente, Prazo, Comprovante); `rodape`: o texto pequeno embaixo do botão; `icone`: o do botão.
 */
export function PainelTotal({ totalTexto, botao, pendencia, erro, ocupado, aoLancar, linhas, rodape, icone = TRACOS_LANCAR.salvar }: {
  totalTexto: string; botao: string; pendencia: string | null; erro: string | null; ocupado: boolean; aoLancar: () => void;
  linhas?: readonly (readonly [string, string])[]; rodape?: string | null; icone?: string;
}) {
  return (
    <aside className="lan-total">
      <div className="lan-total-linha">
        <span>TOTAL</span>
        <strong data-testid="total">{totalTexto}</strong>
      </div>
      {linhas && linhas.length > 0 && (
        <dl className="lan-resumo">
          {linhas.map(([rotulo, valor]) => (
            <div key={rotulo}>
              <dt>{rotulo}</dt>
              <dd data-testid={`resumo-${rotulo}`}>{valor}</dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" className="primario" disabled={pendencia !== null || ocupado} onClick={aoLancar}>
        <Traco d={icone} />{botao}
      </button>
      {pendencia && <p className="lan-pendencia">{pendencia}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {rodape && <p className="lan-nota">{rodape}</p>}
    </aside>
  );
}

/** Fornecedores ativos e categorias (padrão + já usadas), lidos uma vez pela tela. */
export function useDadosDoLancar(): { fornecedores: Fornecedor[]; categorias: string[]; criarCategoria: (c: string) => void; erro: string | null } {
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve()
      .then(() => Promise.all([window.api.listarFornecedores(), window.api.categoriasFinanceiro()]))
      .then(([f, c]) => { if (vivo) { setFornecedores(f); setCategorias(c); } }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);
  const criarCategoria = (c: string) => setCategorias((cs) => (cs.includes(c) ? cs : [...cs, c]));
  return { fornecedores, categorias, criarCategoria, erro };
}
