import { useEffect, useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  buscarClientes, normalize, normalizarTelefone, validarCliente, type Cliente, type Devedor, type EstadoComanda, type Pessoa,
} from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { ErroTela, useExecutor } from '../comum';
import { fmtTelefone } from './FormCliente';
import './clientes.css';

type Aba = 'cliente' | 'equipe' | 'loja';

/** Clientes ativos e quanto cada um deve (para o selo "Deve R$ X"). */
function useClientes() {
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [devidos, setDevidos] = useState<Map<string, number>>(new Map());
  const [erro, setErro] = useState<string | null>(null);
  const [leitura, setLeitura] = useState(0);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => Promise.all([window.api.listarClientes(), window.api.devedores()])).then(([cs, ds]) => {
      if (!vivo) return;
      setClientes(cs);
      setDevidos(new Map(ds.map((d) => [d.clienteId, d.devidoCentavos])));
    }, (e) => { if (vivo) { setClientes([]); setErro(msgErro(e)); } });
    return () => { vivo = false; };
  }, [leitura]);
  return { clientes, devidos, erro, recarregar: () => setLeitura((n) => n + 1) };
}

function CampoCurto({ rotulo, obrigatorio = false, children }: { rotulo: string; obrigatorio?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="cli-campo">
      <span className="cli-rotulo">
        <label htmlFor={id}>{rotulo}</label>
        {obrigatorio && <span className="cli-obrigatorio" aria-hidden="true">*</span>}
      </span>
      {children(id)}
    </div>
  );
}

/** Cadastro curto (nome, telefone, CPF opcional) para quem ainda não é cliente; salva e já devolve o cliente. */
function NovoClienteCurto({ fiado, aoSalvar, aoVoltar }: { fiado: boolean; aoSalvar: (c: Cliente) => void; aoVoltar: () => void }) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cpf, setCpf] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // o id vale pela vida do formulário: salvar de novo (depois de o pagamento falhar) atualiza o mesmo cliente
  const [id] = useState(() => crypto.randomUUID());

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    const documento = cpf.replace(/\D/g, '');
    const c: Cliente = {
      id, lojaId: '', nome: nome.trim(), telefone: normalizarTelefone(telefone), email: null,
      aniversarioDia: null, aniversarioMes: null, tipoDocumento: documento ? 'cpf' : null, documento: documento || null,
      razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '', atacadoLiberado: false, arquivado: false,
      anonimizado: false, atualizadoEm: new Date().toISOString(),
    };
    setErro(null);
    try {
      validarCliente(c);
    } catch (err) {
      setErro(msgErro(err));
      return;
    }
    setSalvando(true);
    try {
      await window.api.salvarCliente(c);
      aoSalvar(c);
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form className="pq-novo" onSubmit={(e) => void salvar(e)} noValidate>
      <CampoCurto rotulo="Nome" obrigatorio>
        {(id) => <input id={id} type="text" autoFocus placeholder="Como a pessoa gosta de ser chamada" value={nome} onChange={(e) => setNome(e.target.value)} />}
      </CampoCurto>
      <CampoCurto rotulo="Telefone" obrigatorio>
        {(id) => <input id={id} type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} />}
      </CampoCurto>
      <CampoCurto rotulo="CPF">
        {(id) => <input id={id} type="text" inputMode="numeric" placeholder="só os números" value={cpf} onChange={(e) => setCpf(e.target.value)} />}
      </CampoCurto>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <p className="cli-ajuda">{fiado ? 'Após salvar, o cliente é vinculado à venda a prazo.' : 'Após salvar, o cliente é vinculado à venda.'}</p>
      <div className="cli-botoes">
        <button type="button" onClick={aoVoltar}>Voltar</button>
        <button type="submit" className="primario" disabled={salvando}>Salvar e selecionar</button>
      </div>
    </form>
  );
}

function AbaCliente({ fiado, ocupado, aoEscolher }: { fiado: boolean; ocupado: boolean; aoEscolher: (clienteId: string) => void }) {
  const { clientes, devidos, erro, recarregar } = useClientes();
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);
  if (novo) return <NovoClienteCurto fiado={fiado} aoSalvar={(c) => aoEscolher(c.id)} aoVoltar={() => { setNovo(false); recarregar(); }} />;
  const achados = buscarClientes(clientes ?? [], busca);
  return (
    <div className="pq-aba">
      <input type="search" className="pq-busca" aria-label="Buscar cliente" autoFocus
        placeholder="Buscar por nome, telefone, CPF/CNPJ ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <ErroTela erro={erro} />
      {clientes === null ? <p className="cli-apagado">Carregando…</p> : achados.length === 0 ? (
        <p className="cli-apagado">Nenhum cliente encontrado.</p>
      ) : (
        <ul className="pq-lista">
          {achados.map((c) => {
            const devido = devidos.get(c.id) ?? 0;
            return (
              <li key={c.id}>
                <button type="button" className="pq-opcao" disabled={ocupado} onClick={() => aoEscolher(c.id)}>
                  <span className="pq-opcao-nome">{c.nome}</span>
                  {c.telefone && <span className="cli-apagado">{fmtTelefone(c.telefone)}</span>}
                  {devido > 0 && <span className="cli-selo cli-deve">{`Deve ${reais(devido)}`}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="pq-cadastrar" onClick={() => setNovo(true)}>Cadastrar novo cliente</button>
    </div>
  );
}

function AbaEquipe({ ocupado, aoEscolher }: { ocupado: boolean; aoEscolher: (pessoaId: string) => void }) {
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.listarPessoas()).then(
      (ps) => { if (vivo) setPessoas(ps.filter((p) => p.ativo)); },
      (e) => { if (vivo) { setPessoas([]); setErro(msgErro(e)); } },
    );
    return () => { vivo = false; };
  }, []);
  const termo = normalize(busca);
  const achadas = (pessoas ?? []).filter((p) => normalize(p.nome).includes(termo));
  return (
    <div className="pq-aba">
      <input type="search" className="pq-busca" aria-label="Buscar na equipe" autoFocus placeholder="Buscar na equipe"
        value={busca} onChange={(e) => setBusca(e.target.value)} />
      <ErroTela erro={erro} />
      {pessoas === null ? <p className="cli-apagado">Carregando…</p>
        : pessoas.length === 0 ? <p className="cli-apagado">Nenhum funcionário ativo cadastrado em Equipe.</p>
          : achadas.length === 0 ? <p className="cli-apagado">Ninguém da equipe com esse nome.</p> : (
            <ul className="pq-lista">
              {achadas.map((p) => (
                <li key={p.id}>
                  <button type="button" className="pq-opcao" disabled={ocupado} onClick={() => aoEscolher(p.id)}>
                    <span className="pq-opcao-nome">{p.nome}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
    </div>
  );
}

function AbaLoja({ ocupado, aoConfirmar }: { ocupado: boolean; aoConfirmar: (pin: string) => void }) {
  const [pin, setPin] = useState('');
  const confirmar = (e: FormEvent) => {
    e.preventDefault();
    if (pin.trim() !== '' && !ocupado) aoConfirmar(pin.trim());
  };
  return (
    <form className="pq-aba" onSubmit={confirmar}>
      <p>Não é de ninguém: a loja usa. Pede a senha do administrador.</p>
      <label className="cli-campo">
        <span className="cli-rotulo">PIN do gerente</span>
        <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
      </label>
      <div className="cli-botoes">
        <button type="submit" className="primario" disabled={ocupado || pin.trim() === ''}>Confirmar</button>
      </div>
    </form>
  );
}

/**
 * Janela "Vincular cliente à compra / Para quem fica a conta?" do 360giro. No fiado tem as abas Cliente, Equipe e
 * Consumo da loja (este com o PIN do gerente); só para vincular o cliente à comanda (`somenteCliente`), só a de Cliente.
 * Quem chama executa o comando e passa o erro e o `ocupado`.
 */
export function ParaQuemFicaAConta({ valorCentavos, somenteCliente = false, ocupado, erro, aoEscolher, aoFechar }: {
  valorCentavos?: number; somenteCliente?: boolean; ocupado: boolean; erro: string | null;
  aoEscolher: (devedor: Devedor, gerentePin?: string) => void; aoFechar: () => void;
}) {
  const [aba, setAba] = useState<Aba>('cliente');
  const ABAS: { aba: Aba; nome: string }[] = [{ aba: 'cliente', nome: 'Cliente' }, { aba: 'equipe', nome: 'Equipe' }, { aba: 'loja', nome: 'Consumo da loja' }];
  const teclas = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
  return (
    <div className="cli-fundo-dialogo">
      <div className="cli-dialogo pq-janela" role="dialog" aria-modal="true" aria-labelledby="pq-titulo" onKeyDown={teclas}>
        <div>
          <h3 id="pq-titulo">Vincular cliente à compra</h3>
          <p className="cli-apagado">Para quem fica a conta?</p>
          {valorCentavos !== undefined && <p className="pq-valor">{`A prazo ${reais(valorCentavos)}`}</p>}
        </div>
        {!somenteCliente && (
          <div className="abas pq-abas" role="tablist" aria-label="Para quem fica a conta">
            {ABAS.map((a) => (
              <button key={a.aba} type="button" role="tab" aria-selected={aba === a.aba} className={`aba${aba === a.aba ? ' ativa' : ''}`}
                onClick={() => setAba(a.aba)}>{a.nome}</button>
            ))}
          </div>
        )}
        {aba === 'cliente' && <AbaCliente fiado={!somenteCliente} ocupado={ocupado} aoEscolher={(id) => aoEscolher({ tipo: 'cliente', id })} />}
        {aba === 'equipe' && <AbaEquipe ocupado={ocupado} aoEscolher={(id) => aoEscolher({ tipo: 'equipe', id })} />}
        {aba === 'loja' && <AbaLoja ocupado={ocupado} aoConfirmar={(pin) => aoEscolher({ tipo: 'loja', id: null }, pin)} />}
        <ErroTela erro={erro} />
        <div className="cli-botoes">
          <button type="button" onClick={aoFechar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Cliente vinculado no topo da comanda (nome e "Deve R$ X"), com o botão Cliente para vincular ou trocar e Desvincular.
 * Vincular vale para o histórico do cliente e para o atacado liberado dele.
 */
export function ClienteDaComanda({ estado, recarregar }: { estado: EstadoComanda; recarregar: () => void | Promise<void> }) {
  const ex = useExecutor(recarregar);
  const [janela, setJanela] = useState(false);
  const [vinculado, setVinculado] = useState<{ cliente: Cliente | null; devido: number } | null>(null);
  const aberta = estado.situacao === 'aberta';
  const { clienteId } = estado;
  const pagamentos = estado.pagamentos.length; // pagar ou estornar muda o "Deve R$ X"

  useEffect(() => {
    let vivo = true;
    if (!clienteId) { setVinculado(null); return; }
    Promise.resolve().then(() => Promise.all([window.api.listarClientes(), window.api.devedores()])).then(([cs, ds]) => {
      if (vivo) setVinculado({ cliente: cs.find((c) => c.id === clienteId) ?? null, devido: ds.find((d) => d.clienteId === clienteId)?.devidoCentavos ?? 0 });
    }, () => { if (vivo) setVinculado({ cliente: null, devido: 0 }); });
    return () => { vivo = false; };
  }, [clienteId, pagamentos]);

  async function vincular(id: string | null) {
    const ok = await ex.executar(`vincular_cliente:${id ?? 'nenhum'}`, () => ({ tipo: 'vincular_cliente', comandaId: estado.id, clienteId: id }));
    if (ok) setJanela(false);
  }

  if (!clienteId && !aberta) return null;
  return (
    <div className="pq-cliente-comanda">
      {clienteId ? (
        <span className="pq-cliente-nome">
          <strong>{vinculado?.cliente?.nome ?? (vinculado ? 'Cliente arquivado' : '…')}</strong>
          {vinculado && vinculado.devido > 0 && <span className="cli-selo cli-deve">{`Deve ${reais(vinculado.devido)}`}</span>}
        </span>
      ) : <span className="cli-apagado">Sem cliente</span>}
      {aberta && (
        <span className="cli-botoes">
          <button type="button" onClick={() => { ex.limparErro(); setJanela(true); }}>Cliente</button>
          {clienteId && <button type="button" disabled={ex.ocupado} onClick={() => void vincular(null)}>Desvincular</button>}
        </span>
      )}
      {!janela && <ErroTela erro={ex.erro} />}
      {janela && (
        <ParaQuemFicaAConta somenteCliente ocupado={ex.ocupado} erro={ex.erro}
          aoEscolher={(d) => { if (d.tipo === 'cliente') void vincular(d.id); }} aoFechar={() => { setJanela(false); ex.limparErro(); }} />
      )}
    </div>
  );
}
