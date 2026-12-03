import { useCallback, useEffect, useState } from 'react';
import { aniversariantes, buscarClientes, type Cliente } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { FormCliente, fmtTelefone } from './FormCliente';
import { PerfilCliente } from './PerfilCliente';
import { Pagina } from '../../casca/navegacao';
import './clientes.css';

/** Endereço principal numa linha: "Rua, número - bairro"; sem rua, `Sem endereço.` */
function textoEndereco(c: Cliente): string {
  const e = c.endereco;
  if (!e || !e.rua.trim()) return 'Sem endereço.';
  const rua = e.numero.trim() ? `${e.rua.trim()}, ${e.numero.trim()}` : e.rua.trim();
  return e.bairro.trim() ? `${rua} - ${e.bairro.trim()}` : rua;
}

function CartaoCliente({ c, devido, hoje, aoAbrir, aoEditar, aoArquivar, aoReativar }: {
  c: Cliente; devido: number; hoje: boolean; aoAbrir: () => void; aoEditar: () => void; aoArquivar: () => void;
  /** só nos arquivados: troca o menu ⋯ pelo botão Reativar */
  aoReativar?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  return (
    <li className={`cli-item${hoje ? ' hoje' : ''}`}>
      <button type="button" className="cli-item-corpo" onClick={aoAbrir}>
        <span className="cli-item-nome">
          {c.nome}
          {hoje && <span className="cli-selo cli-selo-cor">Hoje</span>}
        </span>
        <span className="cli-apagado">{c.telefone ? fmtTelefone(c.telefone) : 'Sem telefone'}</span>
        <span className="cli-apagado">{textoEndereco(c)}</span>
      </button>
      {devido > 0 && <span className="cli-selo cli-deve">{`Deve ${reais(devido)}`}</span>}
      {aoReativar ? (
        <button type="button" className="cli-reativar" aria-label={`Reativar ${c.nome}`} onClick={aoReativar}>Reativar</button>
      ) : (
        <div className="cli-menu-ancora">
          <button type="button" className="cli-mais" aria-label={`Mais opções de ${c.nome}`} aria-haspopup="menu" aria-expanded={menu}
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

type Aba = 'todos' | 'aniversariantes' | 'arquivados';

/** Lista de clientes (/customers do 360giro): busca larga, abas-pílula, cartões e o + redondo no canto. */
export function ListaClientes({ aoNovo, aoAbrir, aoEditar }: {
  aoNovo: () => void; aoAbrir: (id: string) => void; aoEditar: (c: Cliente) => void;
}) {
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [arquivados, setArquivados] = useState<Cliente[]>([]);
  const [devidos, setDevidos] = useState<Map<string, number>>(new Map());
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<Aba>('todos');
  const [arquivando, setArquivando] = useState<Cliente | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [lista, dev, arq] = await Promise.all([
        window.api.listarClientes(), window.api.devedores(), window.api.listarClientes({ arquivados: true }),
      ]);
      setClientes(lista);
      setArquivados(arq);
      if (arq.length === 0) setAba((a) => (a === 'arquivados' ? 'todos' : a));
      setDevidos(new Map(dev.map((d) => [d.clienteId, d.devidoCentavos])));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
      setClientes((l) => l ?? []);
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function arquivar(c: Cliente) {
    setOcupado(true);
    setErro(null);
    try {
      await window.api.arquivarCliente(c.id);
      setArquivando(null);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function reativar(c: Cliente) {
    setErro(null);
    try {
      await window.api.reativarCliente(c.id);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  const buscando = busca.trim() !== '';
  const todos = clientes ?? [];
  const achados = buscarClientes(todos, busca);
  const agora = new Date();
  const doMes = aniversariantes(todos, agora.getMonth() + 1);
  const fazHoje = (c: Cliente) => c.aniversarioMes === agora.getMonth() + 1 && c.aniversarioDia === agora.getDate();
  const mostrados = aba === 'todos' ? achados : aba === 'aniversariantes' ? doMes : arquivados;

  return (
    <div className="cli-lista">
      <label className="cli-busca">
        <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3" /></svg>
        <input type="search" aria-label="Buscar cliente" placeholder="Nome, telefone ou e-mail" value={busca}
          onChange={(e) => { setBusca(e.target.value); if (e.target.value.trim()) setAba('todos'); }} />
      </label>

      <div className="abas" role="tablist" aria-label="Clientes">
        <button type="button" role="tab" aria-selected={aba === 'todos'} className={`aba${aba === 'todos' ? ' ativa' : ''}`} onClick={() => setAba('todos')}>
          {`${buscando ? 'Resultado' : 'Todos'} · ${achados.length}`}
        </button>
        <button type="button" role="tab" aria-selected={aba === 'aniversariantes'} className={`aba${aba === 'aniversariantes' ? ' ativa' : ''}`}
          onClick={() => setAba('aniversariantes')}>Aniversariantes</button>
        {arquivados.length > 0 && (
          <button type="button" role="tab" aria-selected={aba === 'arquivados'} className={`aba${aba === 'arquivados' ? ' ativa' : ''}`}
            onClick={() => setAba('arquivados')}>{`Arquivados · ${arquivados.length}`}</button>
        )}
      </div>

      {arquivando && (
        <div className="cli-confirmacao">
          <p>{`O cliente "${arquivando.nome}" será arquivado.`}</p>
          <div className="cli-botoes">
            <button type="button" onClick={() => { setArquivando(null); setErro(null); }}>Cancelar</button>
            <button type="button" className="perigo" disabled={ocupado} onClick={() => void arquivar(arquivando)}>Arquivar</button>
          </div>
        </div>
      )}
      <ErroTela erro={erro} />

      {clientes === null ? <p>Carregando…</p> : mostrados.length === 0 ? (
        <div className="cli-vazio">
          {aba === 'aniversariantes' ? 'Nenhum aniversariante este mês.'
            : buscando ? 'Nenhum cliente encontrado.' : 'Cadastre seu primeiro cliente no +.'}
        </div>
      ) : (
        <ul className="cli-itens-lista">
          {mostrados.map((c) => (
            <CartaoCliente key={c.id} c={c} devido={devidos.get(c.id) ?? 0} hoje={aba === 'aniversariantes' && fazHoje(c)}
              aoAbrir={() => aoAbrir(c.id)} aoEditar={() => aoEditar(c)} aoArquivar={() => { setErro(null); setArquivando(c); }}
              aoReativar={aba === 'arquivados' ? () => void reativar(c) : undefined} />
          ))}
        </ul>
      )}

      <button type="button" className="cli-novo" aria-label="Novo cliente" title="Novo cliente" onClick={aoNovo}>
        <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
  );
}

type Vista = { tipo: 'lista' } | { tipo: 'novo' } | { tipo: 'editar'; cliente: Cliente } | { tipo: 'perfil'; id: string };

/**
 * Módulo Clientes: lista → novo/editar → perfil; o título e o "‹" de cada subpágina ficam no topo (como no 360giro).
 * `perfilInicial`: abre direto no perfil desse cliente (Contas a receber do PDV); o "‹" volta para a lista.
 */
export function Clientes({ perfilInicial, aoAbrirFinanceiro }: { perfilInicial?: string; aoAbrirFinanceiro?: () => void } = {}) {
  const [vista, setVista] = useState<Vista>(perfilInicial ? { tipo: 'perfil', id: perfilInicial } : { tipo: 'lista' });
  const lista = () => setVista({ tipo: 'lista' });
  const perfil = (id: string) => setVista({ tipo: 'perfil', id });

  if (vista.tipo === 'lista') {
    return (
      <div className="tela clientes">
        <ListaClientes aoNovo={() => setVista({ tipo: 'novo' })} aoAbrir={perfil} aoEditar={(c) => setVista({ tipo: 'editar', cliente: c })} />
      </div>
    );
  }
  if (vista.tipo === 'perfil') {
    return (
      <div className="tela clientes">
        <PerfilCliente key={vista.id} id={vista.id} aoEditar={(c) => setVista({ tipo: 'editar', cliente: c })} aoVoltar={lista} aoAbrirFinanceiro={aoAbrirFinanceiro} />
      </div>
    );
  }
  const voltar = vista.tipo === 'editar' ? () => perfil(vista.cliente.id) : lista;
  return (
    <Pagina titulo={vista.tipo === 'novo' ? 'Novo cliente' : 'Editar cliente'} voltar={voltar}>
      <div className="tela clientes">
        <FormCliente key={vista.tipo === 'editar' ? vista.cliente.id : 'novo'} cliente={vista.tipo === 'editar' ? vista.cliente : undefined}
          aoSalvar={(c) => perfil(c.id)} aoCancelar={voltar} aoAbrirCliente={perfil} />
      </div>
    </Pagina>
  );
}
