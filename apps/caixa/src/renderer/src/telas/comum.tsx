import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Comando, ComandoCaixa, Conta, EstadoComanda, Mesa, Pessoa, Produto, RegraLeveN } from '@origem/core';
import { msgErro } from '@origem/ui';
import './telas.css';

/** Intervalo da atualização periódica (os minutos do mapa e o que o aviso do main possa ter perdido). */
export const ATUALIZAR_MS = 60_000;

/** O App escuta este evento para atualizar o "Operador: ..." quando alguém entra por uma tela. */
export const EVENTO_OPERADOR = 'operador:mudou';
export const MSG_PRECISA_GERENTE = 'Precisa do PIN de um gerente';
/** a mesma mensagem do main (`MSG_ENTRE`) quando a ação pede um operador e ninguém entrou */
export const MSG_ENTRE_PIN = 'Entre com seu PIN';
const TIPOS_CAIXA: readonly ComandoCaixa['tipo'][] = [
  'abrir_caixa', 'sangria', 'suprimento', 'fechar_caixa', 'receber_fiado', 'estornar_recebimento_fiado',
];

/** Chama `carregar` ao montar, quando o main avisa que comandas mudaram e a cada minuto. */
export function useAtualizar(carregar: () => Promise<void>, chave: unknown): void {
  const ref = useRef(carregar);
  ref.current = carregar;
  useEffect(() => {
    const rodar = () => { void ref.current(); };
    rodar();
    const parar = window.eventos?.aoMudarComandas(rodar);
    const t = setInterval(rodar, ATUALIZAR_MS);
    return () => { clearInterval(t); parar?.(); };
  }, [chave]);
}

/** Estado e conta de uma comanda, sempre atualizados. `dados` é null enquanto a comanda não existe. */
export function useComanda(id: string | null) {
  const [dados, setDados] = useState<{ estado: EstadoComanda; conta: Conta } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rodada = useRef(0);
  const carregar = useCallback(async () => {
    const minha = ++rodada.current;
    if (!id) { setDados(null); return; }
    try {
      const estado = await window.api.lerComanda(id);
      const conta = estado ? await window.api.contaDe(id) : null;
      if (minha !== rodada.current) return;
      setDados(estado && conta ? { estado, conta } : null);
      setErro(null);
    } catch (e) {
      if (minha === rodada.current) setErro(msgErro(e));
    }
  }, [id]);
  useAtualizar(carregar, id);
  return { dados, erro, recarregar: carregar };
}

/**
 * As regras Leve N da loja (para o rótulo "Leve 3 por R$ 25" nas linhas), relidas como as comandas. Sem resposta, lista
 * vazia: a linha mostra o texto do motor.
 */
export function useRegrasLeveN(): RegraLeveN[] {
  const [regras, setRegras] = useState<RegraLeveN[]>([]);
  const carregar = useCallback(async () => {
    try {
      setRegras(await window.api.listarRegrasLeveN());
    } catch {
      // sem as regras a linha mostra o texto do motor
    }
  }, []);
  useAtualizar(carregar, null);
  return regras;
}

/**
 * O nome de cada insumo (id → nome), para o "Sem Cebola" ao lançar e o "sem Cebola" nas linhas; relido como as comandas.
 * Sem resposta, vazio: aparece o id.
 */
export function useNomesInsumos(): Map<string, string> {
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const carregar = useCallback(async () => {
    try {
      setNomes(new Map((await window.api.listarInsumos()).map((i) => [i.id, i.nome])));
    } catch {
      // sem os nomes, aparece o id
    }
  }, []);
  useAtualizar(carregar, null);
  return nomes;
}

/** Nome do produto do item da comanda (o id, se o produto sumiu). */
export function nomeDoItem(estado: EstadoComanda, produtos: Map<string, Produto>, itemId: string): string {
  const it = estado.itens.find((i) => i.id === itemId);
  return produtos.get(it?.produtoId ?? '')?.nome ?? it?.produtoId ?? itemId;
}

/** "Mesa 3", "Varanda", "Cartão 7", "walter cavalo", "Mesa 3 · walter" ou "Balcão". */
export const rotuloComanda = (c: EstadoComanda, mesas: Mesa[]): string => {
  if (c.balcao) return 'Balcão';
  const m = c.mesaId ? mesas.find((x) => x.id === c.mesaId) : undefined;
  const lugar = m ? (m.nome ?? `Mesa ${m.numero}`) : c.cartao !== null ? `Cartão ${c.cartao}` : null;
  if (c.nome) return lugar ? `${lugar} · ${c.nome}` : c.nome;
  return lugar ?? 'Comanda';
};

/**
 * Executa comandos do caixa uma vez só. O `comandoId` de cada ação (chave) fica o mesmo até ela dar certo,
 * então repetir o clique ou tentar de novo não duplica; um comando por vez.
 */
export function useExecutor(aoConcluir: () => void | Promise<void>) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  const ids = useRef(new Map<string, string>());
  const depois = useRef(aoConcluir);
  depois.current = aoConcluir;

  async function tentar(chave: string, montar: (id: string) => Comando | ComandoCaixa, gerentePin: string | undefined, mostrar: boolean): Promise<{ id: string } | { erro: string }> {
    if (trava.current) return { erro: 'Aguarde a ação anterior terminar' };
    trava.current = true;
    setOcupado(true);
    if (mostrar) setErro(null);
    const id = ids.current.get(chave) ?? crypto.randomUUID();
    ids.current.set(chave, id);
    try {
      const cmd = montar(id);
      if ((TIPOS_CAIXA as readonly string[]).includes(cmd.tipo)) {
        // sem PIN, a chamada fica como sempre foi (cmd, comandoId)
        if (gerentePin === undefined) await window.api.executarComandoCaixa(cmd as ComandoCaixa, id);
        else await window.api.executarComandoCaixa(cmd as ComandoCaixa, id, gerentePin);
      }
      else await window.api.executarComando(cmd as Comando, gerentePin, id);
      ids.current.delete(chave);
      await depois.current();
      return { id };
    } catch (e) {
      if (mostrar) setErro(msgErro(e));
      return { erro: msgErro(e) };
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  /** `montar` recebe o id da ação; devolve o id se deu certo, ou null (o motivo vai para `erro`). */
  async function executar(chave: string, montar: (id: string) => Comando | ComandoCaixa, gerentePin?: string): Promise<string | null> {
    const r = await tentar(chave, montar, gerentePin, true);
    return 'id' in r ? r.id : null;
  }

  /** Para quem mostra o próprio erro (LancarItem): lança o texto real do servidor, sem usar `erro`. */
  async function executarOuLancar(chave: string, montar: (id: string) => Comando | ComandoCaixa, gerentePin?: string): Promise<string> {
    const r = await tentar(chave, montar, gerentePin, false);
    if ('erro' in r) throw new Error(r.erro);
    return r.id;
  }
  return { executar, executarOuLancar, erro, ocupado, limparErro: () => setErro(null) };
}

/** Pedido de motivo e/ou PIN do gerente antes de uma ação. */
export function PedirDados({ titulo, motivo = false, pin = false, pinObrigatorio = false, ocupado = false, aoConfirmar, aoVoltar }: {
  titulo: string; motivo?: boolean; pin?: boolean; pinObrigatorio?: boolean; ocupado?: boolean;
  aoConfirmar: (d: { motivo: string; pin: string | undefined }) => void; aoVoltar: () => void;
}) {
  const [m, setM] = useState('');
  const [p, setP] = useState('');
  const pronto = (!motivo || m.trim() !== '') && (!pinObrigatorio || p.trim() !== '');
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (pronto && !ocupado) aoConfirmar({ motivo: m.trim(), pin: p.trim() === '' ? undefined : p.trim() });
  };
  return (
    <form className="form pedido" onSubmit={enviar}>
      <p><strong>{titulo}</strong></p>
      {motivo && <label>Motivo<input type="text" value={m} onChange={(e) => setM(e.target.value)} autoFocus /></label>}
      {pin && (
        <label>{pinObrigatorio ? 'PIN do gerente' : 'PIN do gerente (se o item já saiu na cozinha)'}
          <input type="password" inputMode="numeric" autoComplete="off" value={p} onChange={(e) => setP(e.target.value)} />
        </label>
      )}
      <div className="acoes">
        <button type="submit" className="primario" disabled={!pronto || ocupado}>Confirmar</button>
        <button type="button" onClick={aoVoltar}>Voltar</button>
      </div>
    </form>
  );
}

/** Abrir gaveta: só existe se a impressora do caixa tem gaveta; o main manda o pulso (ESC p) para ela. */
export function BotaoGaveta() {
  const [tem, setTem] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.listarImpressoras()).then(
      (l) => { if (vivo) setTem(l.some((i) => i.papel === 'caixa' && i.gaveta)); },
      () => {},
    );
    return () => { vivo = false; };
  }, []);
  if (!tem) return null;
  async function abrir() {
    setAbrindo(true);
    setErro(null);
    try {
      await window.api.abrirGaveta();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setAbrindo(false);
    }
  }
  return (
    <>
      <button type="button" disabled={abrindo} onClick={() => void abrir()}>Abrir gaveta</button>
      {erro && <span className="erro" role="alert">{erro}</span>}
    </>
  );
}

/** Pede o PIN e entra como operador (para quem precisa de um gerente no meio de uma tela; `gerente={false}`: qualquer operador). */
export function EntrarComoGerente({ gerente = true }: { gerente?: boolean } = {}) {
  const [aberto, setAberto] = useState(false);
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [entrou, setEntrou] = useState<Pessoa | null>(null);
  async function enviar() {
    if (pin.trim() === '') return;
    setErro(null);
    try {
      const p = gerente ? await window.api.entrarOperador(pin.trim(), { exigirGerente: true }) : await window.api.entrarOperador(pin.trim());
      setEntrou(p);
      setPin('');
      window.dispatchEvent(new CustomEvent(EVENTO_OPERADOR, { detail: p }));
    } catch (err) {
      setErro(msgErro(err));
    }
  }
  if (entrou) return <p className="ok" role="status">{`Entrou como ${entrou.nome}. Tente de novo.`}</p>;
  if (!aberto) return <button type="button" onClick={() => setAberto(true)}>{gerente ? 'Entrar como gerente' : 'Entrar com seu PIN'}</button>;
  return (
    // div e não form: esta caixa aparece dentro de formulários (Atacado, Cadastros) e form dentro de form é inválido
    <div className="form pedido">
      <label>{gerente ? 'PIN do gerente' : 'PIN'}
        <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void enviar(); } }} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="button" className="primario" disabled={pin.trim() === ''} onClick={() => void enviar()}>Entrar</button>
        <button type="button" onClick={() => setAberto(false)}>Cancelar</button>
      </div>
    </div>
  );
}

/** Mensagem de erro; quando falta um gerente, oferece "Entrar como gerente" em vez de falhar em silêncio. */
export function ErroTela({ erro, papel = 'alert' }: { erro: string | null | undefined; papel?: 'alert' | 'status' }) {
  if (!erro) return null;
  return (
    <>
      <p className="erro" role={papel}>{erro}</p>
      {erro.includes(MSG_PRECISA_GERENTE) && <EntrarComoGerente />}
    </>
  );
}
