import { useCallback, useEffect, useState } from 'react';
import { buscarFornecedores, formatarCnpj, type Fornecedor } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { fmtTelefone } from '../clientes/FormCliente';
import { FormFornecedor } from './FormFornecedor';
import { PerfilFornecedor } from './PerfilFornecedor';
import '../clientes/clientes.css';
import './fornecedores.css';

type APagar = { saldoCentavos: number; vencida: boolean };

/** "Cidade - UF", só a cidade, ou nada. */
function textoCidade(f: Fornecedor): string | null {
  const cidade = f.endereco?.cidade.trim() ?? '';
  const uf = f.endereco?.uf.trim() ?? '';
  if (!cidade) return null;
  return uf ? `${cidade} - ${uf}` : cidade;
}

function CartaoFornecedor({ f, aPagar, aoAbrir, aoEditar, aoArquivar, aoReativar }: {
  f: Fornecedor; aPagar: APagar | undefined; aoAbrir: () => void; aoEditar: () => void; aoArquivar: () => void;
  /** só nos arquivados: troca o menu ⋯ pelo botão Reativar */
  aoReativar?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const fone = f.telefone || f.celular;
  const cidade = textoCidade(f);
  return (
    <li className="cli-item">
      <button type="button" className="cli-item-corpo" onClick={aoAbrir}>
        <span className="cli-item-nome">{f.nome}</span>
        {f.cnpj && <span className="cli-apagado">{formatarCnpj(f.cnpj)}</span>}
        <span className="cli-apagado">{fone ? fmtTelefone(fone) : 'Sem telefone'}</span>
        {cidade && <span className="cli-apagado">{cidade}</span>}
      </button>
      {aPagar && aPagar.saldoCentavos > 0 && (
        <span className="forn-selos">
          <span className="cli-selo cli-deve">{`A pagar ${reais(aPagar.saldoCentavos)}`}</span>
          {aPagar.vencida && <span className="cli-selo forn-vencida">Vencida</span>}
        </span>
      )}
      {aoReativar ? (
        <button type="button" className="cli-reativar" aria-label={`Reativar ${f.nome}`} onClick={aoReativar}>Reativar</button>
      ) : (
        <div className="cli-menu-ancora">
          <button type="button" className="cli-mais" aria-label={`Mais opções de ${f.nome}`} aria-haspopup="menu" aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}>⋯</button>
          {menu && (
            <div className="cli-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setMenu(false); aoEditar(); }}>Editar</button>
              <button type="button" role="menuitem" onClick={() => { setMenu(false); aoArquivar(); }}>Arquivar</button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

type Aba = 'todos' | 'arquivados';

/** Lista de fornecedores (/suppliers do 360giro): busca, abas-pílula, cartões com o que falta pagar e o + redondo. */
export function ListaFornecedores({ versao, aoNovo, aoAbrir, aoEditar }: {
  /** muda quando um cadastro foi salvo fora da lista, para reler */
  versao: number; aoNovo: () => void; aoAbrir: (id: string) => void; aoEditar: (f: Fornecedor) => void;
}) {
  const [fornecedores, setFornecedores] = useState<Fornecedor[] | null>(null);
  const [arquivados, setArquivados] = useState<Fornecedor[]>([]);
  const [aPagar, setAPagar] = useState<Map<string, APagar>>(new Map());
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<Aba>('todos');
  const [arquivando, setArquivando] = useState<Fornecedor | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [lista, contas, arq] = await Promise.all([
        window.api.listarFornecedores(), window.api.aPagarPorFornecedor(), window.api.listarFornecedores({ arquivados: true }),
      ]);
      setFornecedores(lista);
      setArquivados(arq);
      if (arq.length === 0) setAba('todos');
      setAPagar(new Map(contas.map((c) => [c.fornecedorId, c])));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
      setFornecedores((l) => l ?? []);
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar, versao]);

  async function arquivar(f: Fornecedor) {
    setOcupado(true);
    setErro(null);
    try {
      await window.api.arquivarFornecedor(f.id);
      setArquivando(null);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function reativar(f: Fornecedor) {
    setErro(null);
    try {
      await window.api.reativarFornecedor(f.id);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  const buscando = busca.trim() !== '';
  const achados = buscarFornecedores(fornecedores ?? [], busca);
  const mostrados = aba === 'todos' ? achados : arquivados;

  return (
    <div className="cli-lista">
      <label className="cli-busca">
        <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3" /></svg>
        <input type="search" aria-label="Buscar fornecedor" placeholder="Nome, CNPJ ou e-mail" value={busca}
          onChange={(e) => { setBusca(e.target.value); if (e.target.value.trim()) setAba('todos'); }} />
      </label>

      <div className="abas" role="tablist" aria-label="Fornecedores">
        <button type="button" role="tab" aria-selected={aba === 'todos'} className={`aba${aba === 'todos' ? ' ativa' : ''}`} onClick={() => setAba('todos')}>
          {`${buscando ? 'Resultado' : 'Todos'} · ${achados.length}`}
        </button>
        {arquivados.length > 0 && (
          <button type="button" role="tab" aria-selected={aba === 'arquivados'} className={`aba${aba === 'arquivados' ? ' ativa' : ''}`}
            onClick={() => setAba('arquivados')}>{`Arquivados · ${arquivados.length}`}</button>
        )}
      </div>

      {arquivando && (
        <div className="cli-confirmacao">
          <p>{`O fornecedor "${arquivando.nome}" será arquivado.`}</p>
          <div className="cli-botoes">
            <button type="button" onClick={() => { setArquivando(null); setErro(null); }}>Cancelar</button>
            <button type="button" className="perigo" disabled={ocupado} onClick={() => void arquivar(arquivando)}>Arquivar</button>
          </div>
        </div>
      )}
      <ErroTela erro={erro} />

      {fornecedores === null ? <p>Carregando…</p> : mostrados.length === 0 ? (
        <div className="cli-vazio">{buscando ? 'Nenhum fornecedor encontrado.' : 'Cadastre seu primeiro fornecedor no +.'}</div>
      ) : (
        <ul className="cli-itens-lista">
          {mostrados.map((f) => (
            <CartaoFornecedor key={f.id} f={f} aPagar={aPagar.get(f.id)} aoAbrir={() => aoAbrir(f.id)} aoEditar={() => aoEditar(f)}
              aoArquivar={() => { setErro(null); setArquivando(f); }}
              aoReativar={aba === 'arquivados' ? () => void reativar(f) : undefined} />
          ))}
        </ul>
      )}

      <button type="button" className="cli-novo" aria-label="Novo fornecedor" title="Novo fornecedor" onClick={aoNovo}>
        <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
  );
}

type Janela = { tipo: 'novo' } | { tipo: 'editar'; fornecedor: Fornecedor } | null;

/**
 * Módulo Fornecedores: lista → perfil, com o "‹" de voltar; Novo/Editar fornecedor abrem como janela por cima.
 * As classes visuais são as de Clientes (`.tela.clientes`), para as duas telas ficarem iguais.
 */
export function Fornecedores() {
  const [perfil, setPerfil] = useState<string | null>(null);
  const [janela, setJanela] = useState<Janela>(null);
  const [versao, setVersao] = useState(0);
  const editar = (f: Fornecedor) => setJanela({ tipo: 'editar', fornecedor: f });

  return (
    <div className="tela clientes fornecedores">
      {perfil === null ? (
        <ListaFornecedores versao={versao} aoNovo={() => setJanela({ tipo: 'novo' })} aoAbrir={setPerfil} aoEditar={editar} />
      ) : (
        <>
          <div className="cli-voltar">
            <button type="button" className="cli-voltar-botao" aria-label="Voltar para Fornecedores" onClick={() => setPerfil(null)}>‹</button>
          </div>
          <PerfilFornecedor key={perfil} id={perfil} versao={versao} aoEditar={editar} aoVoltar={() => setPerfil(null)} />
        </>
      )}
      {janela && (
        <FormFornecedor key={janela.tipo === 'editar' ? janela.fornecedor.id : 'novo'}
          fornecedor={janela.tipo === 'editar' ? janela.fornecedor : undefined}
          aoFechar={() => setJanela(null)}
          aoSalvar={(f) => { setJanela(null); setVersao((v) => v + 1); if (janela.tipo === 'novo') setPerfil(f.id); }}
          aoAbrirFornecedor={(id) => { setJanela(null); setPerfil(id); }} />
      )}
    </div>
  );
}
