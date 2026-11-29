import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { normalizarTelefone, validarCliente, type Cliente, type Endereco } from '@origem/core';
import { msgErro } from '@origem/ui';
import './clientes.css';

const soDigitos = (t: string): string => t.replace(/\D/g, '');

/** (11) 98765-4321 / (11) 3456-7890; o que não tiver 10 ou 11 dígitos fica como veio. */
export function fmtTelefone(telefone: string): string {
  const d = soDigitos(telefone);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return telefone;
}

const fmtCep = (cep: string): string => {
  const d = soDigitos(cep).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const ENDERECO_VAZIO: Endereco = { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', referencia: '' };
const PREFIXO_DUPLICADO = 'Já existe um cliente com esse telefone';

type CampoErro = 'nome' | 'telefone' | 'email' | 'aniversario' | 'documento' | 'geral';
/** Em qual campo cada erro aparece (os textos vêm de validarCliente e do caixa). */
function campoDoErro(msg: string): CampoErro {
  if (msg.startsWith('Nome')) return 'nome';
  if (msg.startsWith('Telefone') || msg.startsWith(PREFIXO_DUPLICADO)) return 'telefone';
  if (msg.startsWith('E-mail')) return 'email';
  if (msg.startsWith('Aniversário')) return 'aniversario';
  if (msg.startsWith('CPF') || msg.startsWith('CNPJ')) return 'documento';
  return 'geral';
}

function Secao({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: ReactNode }) {
  return (
    <section className="cli-secao">
      <div className="cli-secao-cabeca">
        <h3>{titulo}</h3>
        <span>{subtitulo}</span>
      </div>
      <div className="cli-cartao">{children}</div>
    </section>
  );
}

function Campo({ rotulo, obrigatorio = false, ajuda, erro, children, className }: {
  rotulo: string; obrigatorio?: boolean; ajuda?: string; erro?: ReactNode; className?: string;
  /** recebe o id que o rótulo aponta */
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={`cli-campo${className ? ` ${className}` : ''}`}>
      <span className="cli-rotulo">
        <label htmlFor={id}>{rotulo}</label>
        {obrigatorio && <span className="cli-obrigatorio" aria-hidden="true">*</span>}
      </span>
      {children(id)}
      {erro}
      {ajuda && <p className="cli-ajuda">{ajuda}</p>}
    </div>
  );
}

/** Novo cliente / Editar cliente, igual ao print do 360giro: quatro seções em cartões e o rodapé com as teclas. */
export function FormCliente({ cliente, aoSalvar, aoCancelar, aoAbrirCliente }: {
  cliente?: Cliente; aoSalvar: (c: Cliente) => void; aoCancelar: () => void; aoAbrirCliente: (id: string) => void;
}) {
  const [nome, setNome] = useState(cliente?.nome ?? '');
  const [telefone, setTelefone] = useState(cliente ? fmtTelefone(cliente.telefone) : '');
  const [email, setEmail] = useState(cliente?.email ?? '');
  const [dia, setDia] = useState(cliente?.aniversarioDia ? String(cliente.aniversarioDia) : '');
  const [mes, setMes] = useState(cliente?.aniversarioMes ? String(cliente.aniversarioMes) : '');
  const [empresa, setEmpresa] = useState(cliente?.tipoDocumento === 'cnpj');
  const [documento, setDocumento] = useState(cliente?.documento ?? '');
  const [ie, setIe] = useState(cliente?.inscricaoEstadual ?? '');
  const [razao, setRazao] = useState(cliente?.razaoSocial ?? '');
  const [end, setEnd] = useState<Endereco>(() => {
    const e = { ...ENDERECO_VAZIO, ...(cliente?.endereco ?? {}) };
    return { ...e, cep: fmtCep(e.cep) };
  });
  const [obs, setObs] = useState(cliente?.observacoes ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<Cliente | null>(null);
  const [avisoCep, setAvisoCep] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const cepPedido = useRef('');

  const mudarEnd = (campo: keyof Endereco, valor: string) => setEnd((e) => ({ ...e, [campo]: valor }));

  async function mudarCep(valor: string) {
    const cep = fmtCep(valor);
    mudarEnd('cep', cep);
    setAvisoCep(null);
    const d = soDigitos(cep);
    if (d.length !== 8 || d === cepPedido.current) return;
    cepPedido.current = d;
    try {
      const achado = await window.api.buscarCep(d);
      if (cepPedido.current !== d) return; // já digitaram outro CEP
      setEnd((e) => ({
        ...e,
        rua: achado.rua || e.rua, bairro: achado.bairro || e.bairro, cidade: achado.cidade || e.cidade, uf: achado.uf || e.uf,
      }));
    } catch (err) {
      if (cepPedido.current === d) { setAvisoCep(msgErro(err)); cepPedido.current = ''; }
    }
  }

  function montar(): Cliente {
    const tel = normalizarTelefone(telefone);
    const doc = soDigitos(documento);
    const t = (s: string): string => s.trim();
    const endereco: Endereco = {
      cep: soDigitos(end.cep), rua: t(end.rua), numero: t(end.numero), complemento: t(end.complemento), bairro: t(end.bairro),
      cidade: t(end.cidade), uf: t(end.uf).toUpperCase(), referencia: t(end.referencia),
    };
    const temEndereco = Object.values(endereco).some((v) => v !== '');
    return {
      id: cliente?.id ?? crypto.randomUUID(),
      lojaId: cliente?.lojaId ?? '', // o caixa grava com a loja dele
      nome: t(nome),
      telefone: tel,
      email: t(email) || null,
      aniversarioDia: dia ? Number(dia) : null,
      aniversarioMes: mes ? Number(mes) : null,
      tipoDocumento: doc ? (empresa ? 'cnpj' : 'cpf') : null,
      documento: doc || null,
      razaoSocial: empresa ? t(razao) || null : null,
      inscricaoEstadual: empresa ? t(ie) || null : null,
      endereco: temEndereco ? endereco : null,
      observacoes: t(obs),
      atacadoLiberado: cliente?.atacadoLiberado ?? false,
      arquivado: cliente?.arquivado ?? false,
      anonimizado: cliente?.anonimizado ?? false,
      atualizadoEm: new Date().toISOString(),
    };
  }

  async function salvar(e?: FormEvent) {
    e?.preventDefault();
    if (salvando) return;
    setErro(null);
    setDuplicado(null);
    const c = montar();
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
      const msg = msgErro(err);
      setErro(msg);
      if (msg.startsWith(PREFIXO_DUPLICADO)) {
        try {
          const outro = (await window.api.listarClientes()).find((x) => x.telefone === c.telefone && x.id !== c.id);
          setDuplicado(outro ?? null);
        } catch { /* sem o atalho para abrir; o erro já está na tela */ }
      }
    } finally {
      setSalvando(false);
    }
  }

  function teclas(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void salvar(); }
  }

  const erroEm = (campo: CampoErro): ReactNode => {
    if (!erro || campoDoErro(erro) !== campo) return null;
    return (
      <div className="cli-erro-campo">
        <p className="erro" role="alert">{erro}</p>
        {campo === 'telefone' && duplicado && (
          <button type="button" className="cli-link" onClick={() => aoAbrirCliente(duplicado.id)}>{`Abrir ${duplicado.nome}`}</button>
        )}
      </div>
    );
  };

  return (
    <form className="cli-form" onSubmit={(e) => void salvar(e)} onKeyDown={teclas} noValidate>
      <Secao titulo="Quem é" subtitulo="nome e como falar com a pessoa">
        <Campo rotulo="Nome" obrigatorio erro={erroEm('nome')}>
          {(id) => <input id={id} type="text" autoFocus aria-required="true" placeholder="Como a pessoa gosta de ser chamada" value={nome} onChange={(e) => setNome(e.target.value)} />}
        </Campo>
        <div className="cli-linha">
          <Campo rotulo="Telefone" obrigatorio ajuda="É por ele que o WhatsApp e o pedido chegam." erro={erroEm('telefone')}>
            {(id) => (
              <span className="cli-telefone">
                <span className="cli-ddi" aria-hidden="true"><span className="cli-bandeira" />+55</span>
                <input id={id} type="tel" inputMode="tel" aria-required="true" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
              </span>
            )}
          </Campo>
          <Campo rotulo="E-mail" erro={erroEm('email')}>
            {(id) => <input id={id} type="email" placeholder="opcional" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Campo>
        </div>
        <fieldset className="cli-aniversario">
          <legend className="cli-rotulo">Aniversário</legend>
          <div className="cli-linha">
            <select aria-label="Dia" value={dia} onChange={(e) => setDia(e.target.value)}>
              <option value="">Dia</option>
              {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
            </select>
            <select aria-label="Mês" value={mes} onChange={(e) => setMes(e.target.value)}>
              <option value="">Mês</option>
              {MESES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
            </select>
          </div>
          {erroEm('aniversario')}
          <p className="cli-ajuda">Para a mensagem de parabéns e a lista de aniversariantes.</p>
        </fieldset>
      </Secao>

      <Secao titulo="Nota fiscal" subtitulo="documento para a nota; empresa com CNPJ e inscrição estadual">
        <div className="cli-alternador" role="group" aria-label="Tipo de documento">
          <button type="button" aria-pressed={!empresa} className={!empresa ? 'ativo' : ''} onClick={() => { setEmpresa(false); setDocumento(''); }}>Pessoa física</button>
          <button type="button" aria-pressed={empresa} className={empresa ? 'ativo' : ''} onClick={() => { setEmpresa(true); setDocumento(''); }}>Empresa</button>
        </div>
        {!empresa ? (
          <Campo rotulo="CPF" erro={erroEm('documento')}>
            {(id) => <input id={id} type="text" inputMode="numeric" className="cli-mono" placeholder="só os números" value={documento} onChange={(e) => setDocumento(e.target.value)} />}
          </Campo>
        ) : (
          <>
            <div className="cli-linha">
              <Campo rotulo="CNPJ" erro={erroEm('documento')}>
                {(id) => <input id={id} type="text" inputMode="numeric" className="cli-mono" placeholder="só os números" value={documento} onChange={(e) => setDocumento(e.target.value)} />}
              </Campo>
              <Campo rotulo="Inscrição estadual">
                {(id) => <input id={id} type="text" value={ie} onChange={(e) => setIe(e.target.value)} />}
              </Campo>
            </div>
            <Campo rotulo="Razão social">
              {(id) => <input id={id} type="text" value={razao} onChange={(e) => setRazao(e.target.value)} />}
            </Campo>
          </>
        )}
      </Secao>

      <Secao titulo="Endereço" subtitulo="para entregar; pode deixar em branco">
        <div className="cli-linha cli-cep-numero">
          <Campo rotulo="CEP" ajuda="Digite o CEP e o resto vem sozinho."
            erro={avisoCep && <p className="erro" role="status">{avisoCep}</p>}>
            {(id) => <input id={id} type="text" inputMode="numeric" placeholder="00000-000" value={end.cep} onChange={(e) => void mudarCep(e.target.value)} />}
          </Campo>
          <Campo rotulo="Número">
            {(id) => <input id={id} type="text" placeholder="123" value={end.numero} onChange={(e) => mudarEnd('numero', e.target.value)} />}
          </Campo>
        </div>
        <Campo rotulo="Rua">
          {(id) => <input id={id} type="text" placeholder="Rua, avenida, travessa" value={end.rua} onChange={(e) => mudarEnd('rua', e.target.value)} />}
        </Campo>
        <Campo rotulo="Complemento" ajuda="Apartamento, bloco, casa dos fundos, sala.">
          {(id) => <input id={id} type="text" placeholder="Ex.: apto 302, bloco B" value={end.complemento} onChange={(e) => mudarEnd('complemento', e.target.value)} />}
        </Campo>
        <div className="cli-linha cli-bairro-cidade-uf">
          <Campo rotulo="Bairro">
            {(id) => <input id={id} type="text" value={end.bairro} onChange={(e) => mudarEnd('bairro', e.target.value)} />}
          </Campo>
          <Campo rotulo="Cidade">
            {(id) => <input id={id} type="text" value={end.cidade} onChange={(e) => mudarEnd('cidade', e.target.value)} />}
          </Campo>
          <Campo rotulo="UF">
            {(id) => <input id={id} type="text" maxLength={2} value={end.uf} onChange={(e) => mudarEnd('uf', e.target.value.toUpperCase())} />}
          </Campo>
        </div>
        <Campo rotulo="Ponto de referência" ajuda="O que o entregador procura: portão, cor da casa, esquina.">
          {(id) => <input id={id} type="text" placeholder="Ex.: casa amarela, em frente à padaria" value={end.referencia} onChange={(e) => mudarEnd('referencia', e.target.value)} />}
        </Campo>
      </Secao>

      <Secao titulo="Observações" subtitulo="o que vale lembrar sobre a pessoa">
        <textarea aria-label="Observações" rows={3} placeholder="Ex.: prefere pagar no pix, pede sempre gelo, não atende número desconhecido"
          value={obs} onChange={(e) => setObs(e.target.value)} />
      </Secao>

      {erroEm('geral')}
      <footer className="cli-rodape">
        <span className="cli-dicas">
          <kbd>Tab</kbd><span>próximo campo</span>
          <kbd>Ctrl+Enter</kbd><span>salvar</span>
        </span>
        <span className="cli-botoes">
          <button type="button" onClick={aoCancelar}>Cancelar</button>
          <button type="submit" className="primario" disabled={salvando}>{cliente ? 'Salvar alterações' : 'Cadastrar'}</button>
        </span>
      </footer>
    </form>
  );
}
