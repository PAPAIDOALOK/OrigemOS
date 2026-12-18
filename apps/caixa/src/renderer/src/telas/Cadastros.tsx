import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ATACADO_PADRAO, normalize, type ConfigAtacado, type Mesa, type Pessoa } from '@origem/core';
import { msgErro } from '@origem/ui';
import type { Impressora } from '@origem/db';
import type { AparelhoAprovado, AparelhoPendente, EnderecoServidor } from '../../../shared/api';
import { ErroTela } from './comum';
import './telas.css';

const LOJA = 'origem';
const CATEGORIAS_PADRAO = ['porcoes', 'lanche'];
const agora = (): string => new Date().toISOString();
const hora = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

interface Dados {
  pessoas: Pessoa[]; mesas: Mesa[]; pendentes: AparelhoPendente[]; aprovados: AparelhoAprovado[]; impressoras: Impressora[];
  categorias: string[]; salvas: string[];
}

function Pessoas({ pessoas, executar }: { pessoas: Pessoa[]; executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }) {
  const [editando, setEditando] = useState<Pessoa | null>(null);
  const [nome, setNome] = useState('');
  const [pin, setPin] = useState('');
  const [gerente, setGerente] = useState(false);
  const precisaPin = editando === null || !editando.ativo;

  function limpar() { setEditando(null); setNome(''); setPin(''); setGerente(false); }
  function editar(p: Pessoa, reativar = false) {
    setEditando(reativar ? { ...p, ativo: false } : p); setNome(p.nome); setPin(''); setGerente(p.gerente);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (nome.trim() === '') return;
    if (precisaPin && pin.trim() === '') { await executar(async () => { throw new Error('Informe um PIN de 4 a 6 números'); }); return; }
    const p: Pessoa = {
      id: editando?.id ?? crypto.randomUUID(), lojaId: LOJA, nome: nome.trim(), gerente, ativo: true, atualizadoEm: agora(),
    };
    if (await executar(() => window.api.salvarPessoa(p, pin.trim() === '' ? null : pin.trim()))) limpar();
  }

  return (
    <fieldset>
      <legend>Pessoas</legend>
      <ul>
        {pessoas.map((p) => (
          <li key={p.id} className={p.ativo ? '' : 'inativo'}>
            {`${p.nome}${p.gerente ? ' (gerente)' : ''}${p.ativo ? '' : ' (inativa)'} `}
            <button type="button" aria-label={`Editar ${p.nome}`} onClick={() => editar(p)}>Editar</button>
            {p.ativo
              ? <button type="button" aria-label={`Desativar ${p.nome}`} onClick={() => void executar(() => window.api.salvarPessoa({ ...p, ativo: false, atualizadoEm: agora() }, null))}>Desativar</button>
              : <button type="button" aria-label={`Ativar ${p.nome}`} onClick={() => editar(p, true)}>Ativar</button>}
          </li>
        ))}
      </ul>
      <form className="form" onSubmit={(e) => void salvar(e)}>
        {editando && !editando.ativo && <p className="nota">Para ativar de novo, informe um PIN novo.</p>}
        <label>Nome da pessoa<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>PIN
          <input type="password" inputMode="numeric" autoComplete="off" placeholder={precisaPin ? '4 a 6 números' : 'Deixe vazio para manter'}
            value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        <label className="check"><input type="checkbox" checked={gerente} onChange={(e) => setGerente(e.target.checked)} />Gerente</label>
        <div className="acoes">
          <button type="submit" className="primario">Salvar pessoa</button>
          {editando && <button type="button" onClick={limpar}>Cancelar</button>}
        </div>
      </form>
    </fieldset>
  );
}

function Mesas({ mesas, executar }: { mesas: Mesa[]; executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }) {
  const [ate, setAte] = useState('');
  const n = Number(ate);
  const valido = Number.isInteger(n) && n >= 1 && n <= 200;

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!valido) return;
    const existentes = new Set(mesas.map((m) => m.numero));
    const feito = await executar(async () => {
      for (let i = 1; i <= n; i++) {
        if (existentes.has(i)) continue;
        await window.api.salvarMesa({ id: crypto.randomUUID(), lojaId: LOJA, numero: i, nome: null, ativo: true, atualizadoEm: agora() });
      }
    });
    if (feito) setAte('');
  }

  return (
    <fieldset>
      <legend>Mesas</legend>
      <ul>
        {mesas.map((m) => {
          const rotulo = m.nome ?? `Mesa ${m.numero}`;
          return (
            <li key={m.id} className={m.ativo ? '' : 'inativo'}>
              {`${rotulo}${m.ativo ? '' : ' (inativa)'} `}
              <button type="button" aria-label={`${m.ativo ? 'Desativar' : 'Ativar'} ${rotulo}`}
                onClick={() => void executar(() => window.api.salvarMesa({ ...m, ativo: !m.ativo, atualizadoEm: agora() }))}>
                {m.ativo ? 'Desativar' : 'Ativar'}
              </button>
            </li>
          );
        })}
      </ul>
      <form className="form" onSubmit={(e) => void criar(e)}>
        <label>Até a mesa<input inputMode="numeric" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <div className="acoes">
          <button type="submit" disabled={!valido}>{valido ? `Criar mesas de 1 até ${n}` : 'Criar mesas'}</button>
        </div>
      </form>
    </fieldset>
  );
}

/** Pergunta antes de uma ação sem volta (revogar aparelho, remover impressora). */
function Confirmar({ texto, rotulo, aoConfirmar, aoVoltar }: { texto: string; rotulo: string; aoConfirmar: () => void; aoVoltar: () => void }) {
  return (
    <div className="confirmacao">
      <p>{texto}</p>
      <div className="acoes">
        <button type="button" className="primario" aria-label={rotulo} onClick={aoConfirmar}>Confirmar</button>
        <button type="button" onClick={aoVoltar}>Voltar</button>
      </div>
    </div>
  );
}

/** QR code para o celular do garçom entrar (no topo da seção Aparelhos). */
function QrGarcom() {
  const [dados, setDados] = useState<EnderecoServidor | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.enderecoServidor()).then(
      (d) => { if (vivo) setDados(d); },
      (e: unknown) => { if (vivo) setAviso(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, []);
  if (aviso) return <p className="nota">{aviso}</p>;
  if (!dados) return null;
  return (
    <div className="qr-garcom">
      <p><strong>Garçom: aponte o celular para o QR code</strong></p>
      <img src={dados.qrDataUrl} alt="QR code para o garçom" width={200} height={200} />
      <p>{dados.endereco}</p>
    </div>
  );
}

function Aparelhos({ pendentes, aprovados, executar }: {
  pendentes: AparelhoPendente[]; aprovados: AparelhoAprovado[]; executar: (f: () => Promise<void>, ok?: string) => Promise<boolean>;
}) {
  const [revogando, setRevogando] = useState<AparelhoAprovado | null>(null);
  return (
    <>
      <QrGarcom />
      <fieldset>
        <legend>Aparelhos pendentes</legend>
        {pendentes.length === 0 ? <p>Nenhum aparelho esperando aprovação.</p> : (
          <ul>
            {pendentes.map((a) => (
              <li key={a.id}>
                <strong>{a.nome}</strong>{` · pediu acesso em ${hora(a.criadoEm)} `}
                <button type="button" className="primario" onClick={() => void executar(() => window.api.aprovarAparelho(a.id, a.nome))}>Aprovar</button>
                <button type="button" onClick={() => void executar(() => window.api.rejeitarAparelho(a.id))}>Rejeitar</button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <fieldset>
        <legend>Aparelhos aprovados</legend>
        {aprovados.length === 0 ? <p>Nenhum aparelho aprovado.</p> : (
          <ul>
            {aprovados.map((a) => (
              <li key={a.id}>
                <strong>{a.nome}</strong>{` · pediu acesso em ${hora(a.criadoEm)} `}
                <button type="button" aria-label={`Revogar ${a.nome}`} onClick={() => setRevogando(a)}>Revogar</button>
              </li>
            ))}
          </ul>
        )}
        {revogando && (
          <Confirmar texto={`Revogar o acesso de ${revogando.nome}? O celular sai na hora e precisa pedir acesso de novo.`}
            rotulo="Confirmar revogar" aoVoltar={() => setRevogando(null)}
            aoConfirmar={() => {
              const id = revogando.id;
              setRevogando(null);
              void executar(() => window.api.revogarAparelho(id), 'Acesso revogado');
            }} />
        )}
      </fieldset>
    </>
  );
}

function Impressoras({ impressoras, executar }: { impressoras: Impressora[]; executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }) {
  const [id, setId] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<Impressora['tipo']>('rede');
  const [endereco, setEndereco] = useState('');
  const [largura, setLargura] = useState<Impressora['largura']>(80);
  const [papel, setPapel] = useState<Impressora['papel']>('cozinha');
  const [gaveta, setGaveta] = useState(false);
  const [removendo, setRemovendo] = useState<Impressora | null>(null);

  function limpar() { setId(null); setNome(''); setTipo('rede'); setEndereco(''); setLargura(80); setPapel('cozinha'); setGaveta(false); }
  function editar(i: Impressora) {
    setId(i.id); setNome(i.nome); setTipo(i.tipo); setEndereco(i.endereco); setLargura(i.largura); setPapel(i.papel); setGaveta(i.gaveta);
  }
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (nome.trim() === '' || endereco.trim() === '') return;
    const i: Impressora = { id: id ?? crypto.randomUUID(), lojaId: LOJA, nome: nome.trim(), tipo, endereco: endereco.trim(), largura, papel, gaveta };
    if (await executar(() => window.api.salvarImpressora(i))) limpar();
  }

  return (
    <fieldset>
      <legend>Impressoras</legend>
      <ul>
        {impressoras.map((i) => (
          <li key={i.id}>
            {`${i.nome} · ${i.papel === 'cozinha' ? 'cozinha' : 'caixa'} · ${i.tipo === 'rede' ? 'rede' : 'neste computador'} ${i.endereco} · ${i.largura} mm `}
            <button type="button" aria-label={`Editar impressora ${i.nome}`} onClick={() => editar(i)}>Editar</button>
            <button type="button" aria-label={`Imprimir teste ${i.nome}`} onClick={() => void executar(() => window.api.imprimirTeste(i.id), 'Teste enviado para a fila')}>Imprimir teste</button>
            <button type="button" aria-label={`Remover impressora ${i.nome}`} onClick={() => setRemovendo(i)}>Remover</button>
          </li>
        ))}
      </ul>
      {removendo && (
        <Confirmar texto={`Remover a impressora ${removendo.nome}? Ela para de imprimir; o que estiver na fila vai para outra do mesmo papel.`}
          rotulo="Confirmar remover" aoVoltar={() => setRemovendo(null)}
          aoConfirmar={() => {
            const alvo = removendo.id;
            setRemovendo(null);
            if (id === alvo) limpar();
            void executar(() => window.api.removerImpressora(alvo), 'Impressora removida');
          }} />
      )}
      <form className="form" onSubmit={(e) => void salvar(e)}>
        <label>Nome da impressora<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as Impressora['tipo'])}>
            <option value="rede">Rede (IP)</option>
            <option value="windows">Instalada neste computador (nome da impressora)</option>
          </select>
        </label>
        <label>Endereço (IP ou nome)
          <input placeholder={tipo === 'rede' ? '192.168.0.50 ou 192.168.0.50:9100' : 'Nome da impressora no sistema'} value={endereco} onChange={(e) => setEndereco(e.target.value)} />
        </label>
        <label>Largura do papel
          <select value={largura} onChange={(e) => setLargura(Number(e.target.value) === 58 ? 58 : 80)}>
            <option value={80}>80 mm</option>
            <option value={58}>58 mm</option>
          </select>
        </label>
        <label>Imprime
          <select value={papel} onChange={(e) => setPapel(e.target.value as Impressora['papel'])}>
            <option value="cozinha">Pedidos da cozinha</option>
            <option value="caixa">Conferência do caixa</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={gaveta} onChange={(e) => setGaveta(e.target.checked)} />Tem gaveta de dinheiro</label>
        <div className="acoes">
          <button type="submit" className="primario">Salvar impressora</button>
          {id && <button type="button" onClick={limpar}>Cancelar</button>}
        </div>
      </form>
    </fieldset>
  );
}

function Categorias({ categorias, salvas, executar }: { categorias: string[]; salvas: string[]; executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }
) {
  // nada salvo ainda: Porções e Lanche vêm marcadas
  const [marcadas, setMarcadas] = useState<Set<string> | null>(null);
  const atual = marcadas ?? new Set(salvas.length > 0 ? salvas : categorias.filter((c) => CATEGORIAS_PADRAO.includes(normalize(c))));
  const todas = [...categorias, ...salvas.filter((s) => !categorias.includes(s))];
  function alternar(c: string) {
    const n = new Set(atual);
    if (n.has(c)) n.delete(c); else n.add(c);
    setMarcadas(n);
  }
  return (
    <fieldset>
      <legend>Categorias que vão para a cozinha</legend>
      {todas.length === 0 ? <p>Nenhuma categoria no cardápio ainda.</p> : (
        <div className="form">
          {todas.map((c) => (
            <label key={c} className="check"><input type="checkbox" checked={atual.has(c)} onChange={() => alternar(c)} />{c}</label>
          ))}
        </div>
      )}
      <div className="acoes">
        <button type="button" className="primario" onClick={() => void executar(() => window.api.definirCategoriasCozinha(todas.filter((c) => atual.has(c))), 'Categorias salvas')}>
          Salvar categorias
        </button>
      </div>
    </fieldset>
  );
}

/** "Atacado para todos" (padrão ligado): desligado, as faixas de atacado valem só para cliente com atacado liberado. */
function AtacadoParaTodos({ executar }: { executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }) {
  const [ligado, setLigado] = useState<boolean | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ler = useCallback(async () => {
    try {
      setLigado((await window.api.lerConfigLoja()).atacadoParaTodos);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => { void ler(); }, [ler]);
  async function trocar(valor: boolean) {
    await executar(() => window.api.salvarConfigLoja({ atacadoParaTodos: valor }));
    await ler();
  }
  return (
    <fieldset>
      <legend>Atacado</legend>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ligado !== null && (
        <label className="check">
          <input type="checkbox" role="switch" checked={ligado} onChange={(e) => void trocar(e.target.checked)} />Atacado para todos
        </label>
      )}
      <p className="nota">Desligado, o preço de atacado vale só para o cliente com atacado liberado vinculado à venda, no horário do atacado.</p>
    </fieldset>
  );
}

/** HH:MM de 00:00 a 23:59 (a mesma regra do caixa ao gravar). */
const horaValida = (h: unknown): boolean => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
function fusoValido(fuso: unknown): boolean {
  if (typeof fuso !== 'string' || fuso === '') return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: fuso }); return true; } catch { return false; }
}

/**
 * Sempre: o horário escondido fica o gravado (o que foi digitado e não aparece não pode travar o salvar); se o
 * gravado é inválido (ex.: veio assim da nuvem), vai o horário padrão, senão o caixa recusaria o Sempre.
 */
function atacadoSempre(atual: ConfigAtacado): ConfigAtacado {
  const janela = horaValida(atual.inicio) && horaValida(atual.fim)
    ? { inicio: atual.inicio, fim: atual.fim } : { inicio: ATACADO_PADRAO.inicio, fim: ATACADO_PADRAO.fim };
  return { modo: 'sempre', ...janela, fuso: fusoValido(atual.fuso) ? atual.fuso : ATACADO_PADRAO.fuso };
}

/** Quando a faixa de atacado vale: sempre, ou só das HH:MM às HH:MM (no fuso já gravado da loja). */
function AtacadoNoHorario({ executar }: { executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }) {
  const [atual, setAtual] = useState<ConfigAtacado | null>(null);
  const [modo, setModo] = useState<ConfigAtacado['modo']>('sempre');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const ler = useCallback(async () => {
    try {
      const { atacado } = await window.api.lerConfigLoja();
      setAtual(atacado); setModo(atacado.modo); setInicio(atacado.inicio); setFim(atacado.fim);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => { void ler(); }, [ler]);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!atual) return;
    const atacado: ConfigAtacado = modo === 'horario'
      ? { modo, inicio: inicio.trim(), fim: fim.trim(), fuso: atual.fuso }
      : atacadoSempre(atual);
    if (await executar(() => window.api.salvarConfigLoja({ atacado }), 'Horário do atacado salvo')) await ler();
  }
  return (
    <form onSubmit={(e) => void salvar(e)}>
      <fieldset>
        <legend>Atacado no horário</legend>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {atual && (
          <div className="form">
            <label className="check"><input type="radio" name="atacado-modo" checked={modo === 'sempre'} onChange={() => setModo('sempre')} />Sempre</label>
            <label className="check"><input type="radio" name="atacado-modo" checked={modo === 'horario'} onChange={() => setModo('horario')} />Só no horário</label>
            {modo === 'horario' && (
              <>
                <label>Das<input type="text" inputMode="numeric" placeholder="08:00" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
                <label>às<input type="text" inputMode="numeric" placeholder="17:00" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
              </>
            )}
            <div className="acoes"><button type="submit" className="primario">Salvar horário</button></div>
          </div>
        )}
        <p className="nota">Fora do horário a venda sai no varejo, mesmo com a quantidade do atacado.</p>
      </fieldset>
    </form>
  );
}

/** Até este % do valor bruto do alvo (somando os descontos que ele já tem) o caixa dá desconto sozinho; acima, pede o PIN de um gerente (0 = sempre pede). */
function LimiteDesconto({ executar }: { executar: (f: () => Promise<void>, ok?: string) => Promise<boolean> }) {
  const [txt, setTxt] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ler = useCallback(async () => {
    try {
      setTxt(String((await window.api.lerConfigLoja()).descontoMaximoPercentual));
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => { void ler(); }, [ler]);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (txt === null) return;
    // vazio ou quebrado vai como NaN: o caixa recusa com "Limite de desconto inválido"
    const n = txt.trim() === '' ? Number.NaN : Number(txt.trim().replace(',', '.'));
    if (await executar(() => window.api.salvarConfigLoja({ descontoMaximoPercentual: n }), 'Limite de desconto salvo')) await ler();
  }
  return (
    <form onSubmit={(e) => void salvar(e)}>
      <fieldset>
        <legend>Limite de desconto</legend>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {txt !== null && (
          <div className="form">
            <label>Desconto máximo sem gerente (%)
              <input type="number" min={0} max={100} step={1} value={txt} onChange={(e) => setTxt(e.target.value)} />
            </label>
            <div className="acoes"><button type="submit" className="primario">Salvar limite</button></div>
          </div>
        )}
        <p className="nota">Acima disso o desconto pede o PIN de um gerente. 0 = sempre pede.</p>
      </fieldset>
    </form>
  );
}

/**
 * Pessoas, mesas, aparelhos, impressoras e categorias da cozinha. Sem gerente cadastrado, tudo liberado para criar o primeiro.
 * `equipe`: as pessoas e o PIN; `administracao`: o resto (mesas, aparelhos, impressoras, categorias da cozinha, atacado e
 * limite de desconto).
 */
export function Cadastros({ parte }: { parte: 'equipe' | 'administracao' }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [pessoas, mesas, pendentes, aprovados, impressoras, produtos, salvas] = await Promise.all([
        window.api.listarPessoas(), window.api.listarMesas(), window.api.aparelhosPendentes(), window.api.aparelhosAprovados(),
        window.api.listarImpressoras(), window.api.listarProdutos(), window.api.categoriasCozinha(),
      ]);
      setDados({ pessoas, mesas, pendentes, aprovados, impressoras, categorias: [...new Set(produtos.map((p) => p.categoria))], salvas });
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function executar(f: () => Promise<void>, mensagem?: string): Promise<boolean> {
    setErro(null);
    setOk(null);
    try {
      await f();
      if (mensagem) setOk(mensagem);
      await carregar();
      return true;
    } catch (e) {
      setErro(msgErro(e));
      await carregar();
      return false;
    }
  }

  const semGerente = dados !== null && !dados.pessoas.some((p) => p.ativo && p.gerente);
  return (
    <section className="tela cadastros">
      {semGerente && parte === 'equipe' && <p className="nota">Cadastre o primeiro gerente</p>}
      <ErroTela erro={erro} />
      {ok && <p className="ok" role="status">{ok}</p>}
      {dados && parte === 'equipe' && <Pessoas pessoas={dados.pessoas} executar={executar} />}
      {dados && parte === 'administracao' && (
        <>
          <Mesas mesas={dados.mesas} executar={executar} />
          <Aparelhos pendentes={dados.pendentes} aprovados={dados.aprovados} executar={executar} />
          <Impressoras impressoras={dados.impressoras} executar={executar} />
          <Categorias key={dados.salvas.join('|')} categorias={dados.categorias} salvas={dados.salvas} executar={executar} />
          <AtacadoParaTodos executar={executar} />
          <AtacadoNoHorario executar={executar} />
          <LimiteDesconto executar={executar} />
        </>
      )}
    </section>
  );
}
