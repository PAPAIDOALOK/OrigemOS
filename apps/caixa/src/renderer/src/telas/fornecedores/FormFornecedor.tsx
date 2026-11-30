import { useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { formatarCnpj, normalizarTelefone, validarFornecedor, type Fornecedor } from '@origem/core';
import { msgErro } from '@origem/ui';
import { useEnderecoComCep } from '../endereco';
import { fmtTelefone } from '../clientes/FormCliente';
import '../clientes/clientes.css';
import './fornecedores.css';

const soDigitos = (t: string): string => t.replace(/\D/g, '');
const PREFIXO_DUPLICADO = 'Já existe um fornecedor com esse CNPJ';

/** Máscara 00.000.000/0000-00 aplicada enquanto digita. */
function mascaraCnpj(texto: string): string {
  const d = soDigitos(texto).slice(0, 14);
  const partes: [number, number, string][] = [[0, 2, ''], [2, 5, '.'], [5, 8, '.'], [8, 12, '/'], [12, 14, '-']];
  return partes.map(([de, ate, sep]) => (d.length > de ? sep + d.slice(de, ate) : '')).join('');
}

type CampoErro = 'nome' | 'cnpj' | 'telefone' | 'celular' | 'email' | 'geral';
/** Em qual campo cada erro aparece (os textos vêm de validarFornecedor e do caixa). */
function campoDoErro(msg: string): CampoErro {
  if (msg.startsWith('Nome')) return 'nome';
  if (msg.startsWith('CNPJ') || msg.startsWith(PREFIXO_DUPLICADO)) return 'cnpj';
  if (msg.startsWith('Telefone')) return 'telefone';
  if (msg.startsWith('Celular')) return 'celular';
  if (msg.startsWith('E-mail')) return 'email';
  return 'geral';
}

function Campo({ rotulo, erro, children, className }: {
  rotulo: string; erro?: ReactNode; className?: string;
  /** recebe o id que o rótulo aponta */
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={`forn-campo${className ? ` ${className}` : ''}`}>
      <label className="forn-rotulo" htmlFor={id}>{rotulo}</label>
      {children(id)}
      {erro}
    </div>
  );
}

function Telefone({ id, valor, aoMudar }: { id: string; valor: string; aoMudar: (v: string) => void }) {
  return (
    <span className="forn-telefone">
      <span className="forn-ddi" aria-hidden="true"><span className="cli-bandeira" /></span>
      <span className="forn-prefixo" aria-hidden="true">+55</span>
      <input id={id} type="tel" inputMode="tel" value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </span>
  );
}

/**
 * Janela Novo fornecedor / Editar fornecedor, igual ao print do 360giro (suppliers): duas colunas, endereço com busca
 * de CEP e observações. Usada pela lista e pela compra (`aoSalvar` recebe o fornecedor gravado).
 */
export function FormFornecedor({ fornecedor, aoSalvar, aoFechar, aoAbrirFornecedor }: {
  fornecedor?: Fornecedor; aoSalvar: (f: Fornecedor) => void; aoFechar: () => void;
  /** CNPJ repetido: oferece abrir o cadastro que já existe */
  aoAbrirFornecedor?: (id: string) => void;
}) {
  const tituloId = useId();
  const [nome, setNome] = useState(fornecedor?.nome ?? '');
  const [cnpj, setCnpj] = useState(fornecedor?.cnpj ? formatarCnpj(fornecedor.cnpj) : '');
  const [telefone, setTelefone] = useState(fornecedor?.telefone ? fmtTelefone(fornecedor.telefone) : '');
  const [celular, setCelular] = useState(fornecedor?.celular ? fmtTelefone(fornecedor.celular) : '');
  const [email, setEmail] = useState(fornecedor?.email ?? '');
  const { end, mudarEnd, mudarCep, avisoCep, montar: montarEndereco } = useEnderecoComCep(fornecedor?.endereco);
  const [obs, setObs] = useState(fornecedor?.observacoes ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<Fornecedor | null>(null);
  const [salvando, setSalvando] = useState(false);

  function montar(): Fornecedor {
    const endereco = montarEndereco();
    return {
      id: fornecedor?.id ?? crypto.randomUUID(),
      lojaId: fornecedor?.lojaId ?? '', // o caixa grava com a loja dele
      nome: nome.trim(),
      cnpj: soDigitos(cnpj) || null,
      telefone: normalizarTelefone(telefone),
      celular: normalizarTelefone(celular),
      email: email.trim() || null,
      endereco: endereco && { ...endereco, referencia: '' },
      observacoes: obs.trim(),
      arquivado: fornecedor?.arquivado ?? false,
      atualizadoEm: new Date().toISOString(),
    };
  }

  async function salvar(e?: FormEvent) {
    e?.preventDefault();
    if (salvando) return;
    setErro(null);
    setDuplicado(null);
    const f = montar();
    try {
      validarFornecedor(f);
    } catch (err) {
      setErro(msgErro(err));
      return;
    }
    setSalvando(true);
    try {
      await window.api.salvarFornecedor(f);
      aoSalvar(f);
    } catch (err) {
      const msg = msgErro(err);
      setErro(msg);
      if (msg.startsWith(PREFIXO_DUPLICADO)) {
        try {
          const outro = (await window.api.listarFornecedores()).find((x) => x.cnpj === f.cnpj && x.id !== f.id);
          setDuplicado(outro ?? null);
        } catch { /* sem o atalho para abrir; o erro já está na tela */ }
      }
    } finally {
      setSalvando(false);
    }
  }

  function teclas(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); aoFechar(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void salvar(); }
  }

  const erroEm = (campo: CampoErro): ReactNode => {
    if (!erro || campoDoErro(erro) !== campo) return null;
    return (
      <div className="forn-erro-campo">
        <p className="erro" role="alert">{erro}</p>
        {campo === 'cnpj' && duplicado && aoAbrirFornecedor && (
          <button type="button" className="forn-link" onClick={() => aoAbrirFornecedor(duplicado.id)}>{`Abrir ${duplicado.nome}`}</button>
        )}
      </div>
    );
  };

  return (
    <div className="forn-fundo">
      <form className="forn-janela" role="dialog" aria-modal="true" aria-labelledby={tituloId} onSubmit={(e) => void salvar(e)}
        onKeyDown={teclas} noValidate>
        <header className="forn-janela-cabeca">
          <h3 id={tituloId}>{fornecedor ? 'Editar fornecedor' : 'Novo fornecedor'}</h3>
          <button type="button" className="forn-fechar" aria-label="Fechar" onClick={aoFechar}>×</button>
        </header>

        <Campo rotulo="Nome / Razão social" erro={erroEm('nome')}>
          {(id) => <input id={id} type="text" autoFocus aria-required="true" value={nome} onChange={(e) => setNome(e.target.value)} />}
        </Campo>
        <div className="forn-linha">
          <Campo rotulo="CNPJ" erro={erroEm('cnpj')}>
            {(id) => (
              <input id={id} type="text" inputMode="numeric" className="forn-mono" placeholder="00.000.000/0000-00" value={cnpj}
                onChange={(e) => setCnpj(mascaraCnpj(e.target.value))} />
            )}
          </Campo>
          <Campo rotulo="Telefone" erro={erroEm('telefone')}>
            {(id) => <Telefone id={id} valor={telefone} aoMudar={setTelefone} />}
          </Campo>
        </div>
        <div className="forn-linha">
          <Campo rotulo="Celular / WhatsApp" erro={erroEm('celular')}>
            {(id) => <Telefone id={id} valor={celular} aoMudar={setCelular} />}
          </Campo>
          <Campo rotulo="E-mail" erro={erroEm('email')}>
            {(id) => <input id={id} type="email" placeholder="contato@fornecedor.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Campo>
        </div>

        <p className="forn-aviso">Só o nome é obrigatório. O endereço é opcional e pode ser preenchido depois: digite o CEP e ele vem sozinho.</p>

        <div className="forn-linha">
          <Campo rotulo="CEP" erro={avisoCep && <p className="erro" role="status">{avisoCep}</p>}>
            {(id) => <input id={id} type="text" inputMode="numeric" placeholder="00000-000" value={end.cep} onChange={(e) => void mudarCep(e.target.value)} />}
          </Campo>
          <Campo rotulo="Número">
            {(id) => <input id={id} type="text" value={end.numero} onChange={(e) => mudarEnd('numero', e.target.value)} />}
          </Campo>
        </div>
        <Campo rotulo="Rua">
          {(id) => <input id={id} type="text" placeholder="preenche pelo CEP" value={end.rua} onChange={(e) => mudarEnd('rua', e.target.value)} />}
        </Campo>
        <div className="forn-linha">
          <Campo rotulo="Complemento">
            {(id) => <input id={id} type="text" value={end.complemento} onChange={(e) => mudarEnd('complemento', e.target.value)} />}
          </Campo>
          <Campo rotulo="Bairro">
            {(id) => <input id={id} type="text" placeholder="preenche pelo CEP" value={end.bairro} onChange={(e) => mudarEnd('bairro', e.target.value)} />}
          </Campo>
        </div>
        <div className="forn-linha">
          <Campo rotulo="Cidade">
            {(id) => <input id={id} type="text" value={end.cidade} onChange={(e) => mudarEnd('cidade', e.target.value)} />}
          </Campo>
          <Campo rotulo="UF">
            {(id) => <input id={id} type="text" maxLength={2} value={end.uf} onChange={(e) => mudarEnd('uf', e.target.value.toUpperCase())} />}
          </Campo>
        </div>
        <Campo rotulo="Observações">
          {(id) => <textarea id={id} rows={3} placeholder="Condições, prazos, contato preferencial..." value={obs} onChange={(e) => setObs(e.target.value)} />}
        </Campo>

        {erroEm('geral')}
        <footer className="forn-janela-rodape">
          <button type="button" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="primario" disabled={salvando}>{fornecedor ? 'Salvar alterações' : 'Cadastrar'}</button>
        </footer>
      </form>
    </div>
  );
}
