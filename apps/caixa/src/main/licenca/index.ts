// A licença no main do caixa: ativa com o código da central, confere ao abrir e a cada 6 h, guarda o token (cifrado) e a
// última licença assinada em `<userData>/licenca.json` e diz se o caixa pode vender. Sem internet nada lança para fora
// dos laços: o estado fica como estava e a tolerância de 7 dias conta.
import {
  aposConferencia, CONFERIR_A_CADA_H, estadoEfetivo, FOLGA_RELOGIO_MIN, verificar, type EstadoEfetivo, type EstadoLocal,
  type Licenca,
} from '@origem/core';
import type { EstadoDaLicenca } from '../../shared/api';
import { centralConfigurada, MSG_CENTRAL_NAO_CONFIGURADA } from '../central';
import type { Cripto } from '../nuvem/credenciais';
import { gravarArquivoLicenca, lerArquivoLicenca, type ArquivoLicenca } from './arquivo';
import type { PrimeiraVezNoBanco } from './banco';
import {
  chamarAtivar, chamarConferir, MSG_CODIGO_INVALIDO, MSG_LICENCA_NAO_CONFERE, MSG_SEM_INTERNET_LICENCA, verificadorEd25519,
} from './conferir';

export { MSG_BLOQUEADO } from '../../shared/api';
export { MSG_CENTRAL_NAO_CONFIGURADA } from '../central';
export { MSG_CODIGO_INVALIDO, MSG_LICENCA_NAO_CONFERE, MSG_SEM_INTERNET_LICENCA } from './conferir';

/** O relógio que sobe o `ultimoVisto`: no máximo uma gravação por minuto. */
export const GRAVAR_VISTO_A_CADA_MS = 60_000;
const MIN_MS = 60_000;

export interface OpcoesLicenca {
  /** a pasta de dados do caixa (`userData`), onde fica o `licenca.json` */
  pasta: string;
  /** cifra o token (o main injeta o `safeStorage`) */
  cripto: Cripto;
  buscar: typeof fetch;
  /** o relógio (ms); padrão `Date.now` */
  relogio?: () => number;
  /** a chave pública Ed25519 das licenças (32 bytes em base64) */
  chavePublica: string;
  urlCentral: string;
  anon: string;
  /** a versão do programa (`app.getVersion()`), que vai para a central a cada conferência */
  versao: string;
  /** o nome do aparelho que aparece na central (padrão "Caixa") */
  aparelho?: string;
  /** desenvolvimento (`ORIGEM_SEM_LICENCA=1` fora do instalado): nada é conferido e o caixa sempre pode vender */
  semLicenca?: boolean;
  /** a cópia da `primeiraVez` no origem.db (`primeiraVezNoBanco`): vale a mais antiga entre ela e o arquivo */
  banco?: PrimeiraVezNoBanco;
}

export interface ControleLicenca {
  estado(): EstadoEfetivo;
  /** o estado para a tela: nunca o token */
  resumo(): EstadoDaLicenca;
  /** ativa este caixa com o código da central; erros: "Código inválido", "Sem internet: confira a conexão"... */
  ativar(codigo: string): Promise<EstadoEfetivo>;
  /** confere agora na central (o botão da tela); lança sem internet ou com erro da central */
  conferir(): Promise<EstadoEfetivo>;
  podeVender(): boolean;
  parar(): void;
}

/** `ORIGEM_SEM_LICENCA=1` só vale no programa de desenvolvimento, nunca no instalado. */
export function semLicencaPermitido(env: Record<string, string | undefined>, isPackaged: boolean): boolean {
  return env['ORIGEM_SEM_LICENCA'] === '1' && !isPackaged;
}

export function iniciarLicenca(o: OpcoesLicenca): ControleLicenca {
  const relogio = o.relogio ?? Date.now;
  const iso = (ms: number): string => new Date(ms).toISOString();
  const verificarBytes = verificadorEd25519(o.chavePublica);
  const central = { buscar: o.buscar, url: o.urlCentral, anon: o.anon };

  /** quando gravou (ou tentou gravar) o arquivo pela última vez (relógio do caixa) */
  let gravadoEm: number | null = null;
  const lido = lerArquivoLicenca(o.pasta);
  const agoraIso = iso(relogio());
  let noBanco: string | null = null;
  try { noBanco = o.banco?.ler() ?? null; } catch (e) { console.error('licença:', e instanceof Error ? e.message : e); }
  let arq: ArquivoLicenca = lido === 'nao-existe'
    ? { tokenCifrado: null, licencaAssinada: null, conferidaEm: null, ultimoVisto: agoraIso, primeiraVez: '' }
    : lido;
  // a primeiraVez vale a mais antiga entre o arquivo e o banco; nenhuma das duas (primeira vez desta versão): agora.
  // Arquivo que existe sem data legível e banco vazio: fica sem data (bloqueia até ativar), nunca um prazo novo.
  const datas = [lido === 'nao-existe' ? null : arq.primeiraVez, noBanco]
    .filter((d): d is string => d !== null && !Number.isNaN(Date.parse(d)));
  const primeiraVez = datas.length > 0
    ? new Date(Math.min(...datas.map((d) => Date.parse(d)))).toISOString()
    : lido === 'nao-existe' ? agoraIso : '';
  const mudouArquivo = lido === 'nao-existe' || primeiraVez !== arq.primeiraVez;
  arq = { ...arq, primeiraVez };
  if (noBanco === null && primeiraVez !== '' && o.banco) {
    try { o.banco.gravar(primeiraVez); } catch (e) { console.error('licença:', e instanceof Error ? e.message : e); }
  }
  // a assinatura é conferida ao ler: um campo mexido no disco faz a licença valer como inexistente
  let licenca: Licenca | null = verificar(arq.licencaAssinada, verificarBytes);

  const gravar = (): void => {
    // marca antes: uma gravação que falha não é tentada (nem logada) de novo a cada chamada
    gravadoEm = relogio();
    gravarArquivoLicenca(o.pasta, arq);
  };
  const gravarSemLancar = (): void => {
    try { gravar(); } catch (e) { console.error('licença:', e instanceof Error ? e.message : e); }
  };
  // sem conseguir gravar o caixa ainda abre (o prazo conta da memória e do banco); a próxima gravação tenta de novo
  if (mudouArquivo) gravarSemLancar();

  const local = (): EstadoLocal => ({
    // a conferência que vale é o emitidaEm assinado: o conferidaEm do arquivo não tem assinatura e nunca é usado
    licenca, conferidaEm: licenca ? licenca.emitidaEm : null, ultimoVisto: arq.ultimoVisto, primeiraVez: arq.primeiraVez,
  });

  /**
   * Sobe o `ultimoVisto` para max(ele, agora) e grava (no máximo uma vez por minuto): um relógio voltado depois de
   * reiniciar não apaga o que o caixa já viu.
   */
  const tocar = (agoraMs: number): void => {
    const visto = Date.parse(arq.ultimoVisto);
    if (!Number.isNaN(visto) && agoraMs <= visto) return;
    arq = { ...arq, ultimoVisto: iso(agoraMs) };
    if (gravadoEm === null || agoraMs - gravadoEm >= GRAVAR_VISTO_A_CADA_MS) gravarSemLancar();
  };

  const estado = (): EstadoEfetivo => {
    const agoraMs = relogio();
    tocar(agoraMs);
    return estadoEfetivo(local(), iso(agoraMs));
  };

  /**
   * Guarda uma licença vinda da central, se a assinatura vale e ela não é mais velha que a guardada (resposta antiga
   * repetida). Depois de uma conferência boa, `conferidaEm` e `ultimoVisto` voltam para o `emitidaEm` assinado.
   */
  const aceitar = (licencaAssinada: unknown): 'ok' | 'nao-confere' | 'velha' => {
    const nova = verificar(licencaAssinada, verificarBytes);
    if (!nova) return 'nao-confere';
    if (licenca && Date.parse(nova.emitidaEm) < Date.parse(licenca.emitidaEm)) return 'velha';
    const depois = aposConferencia(local(), nova);
    licenca = nova;
    arq = { ...arq, licencaAssinada, conferidaEm: depois.conferidaEm, ultimoVisto: depois.ultimoVisto };
    gravar();
    return 'ok';
  };

  const token = (): string | null => {
    if (arq.tokenCifrado === null) return null;
    try {
      return o.cripto.decifrar(Buffer.from(arq.tokenCifrado, 'base64'));
    } catch {
      return null;
    }
  };

  // ativar e conferir nunca andam juntos
  let fila: Promise<unknown> = Promise.resolve();
  const emFila = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = fila.then(fn, fn);
    fila = p.catch(() => {});
    return p;
  };

  const ativar = (codigo: string): Promise<EstadoEfetivo> => emFila(async () => {
    const c = typeof codigo === 'string' ? codigo.trim() : '';
    if (c === '' || c.length > 40) throw new Error(MSG_CODIGO_INVALIDO);
    if (!centralConfigurada(central)) throw new Error(MSG_CENTRAL_NAO_CONFIGURADA);
    const r = await chamarAtivar(central, c, o.aparelho ?? 'Caixa');
    if (r.tipo === 'erro') throw new Error(r.mensagem);
    // o token vale na central mesmo que a licença não confira: guarda para a próxima conferência
    arq = { ...arq, tokenCifrado: o.cripto.cifrar(r.token).toString('base64') };
    gravar();
    if (aceitar(r.licencaAssinada) === 'nao-confere') throw new Error(MSG_LICENCA_NAO_CONFERE);
    return estado();
  });

  const conferir = (): Promise<EstadoEfetivo> => emFila(async () => {
    const t = token();
    if (t === null) return estado();
    if (!centralConfigurada(central)) throw new Error(MSG_CENTRAL_NAO_CONFIGURADA);
    const r = await chamarConferir(central, t, o.versao);
    if (r.tipo === 'rede') throw new Error(MSG_SEM_INTERNET_LICENCA);
    if (r.tipo === 'erro') throw new Error(r.mensagem);
    if (r.tipo === 'revogado') {
      // novo código gerado na central: este caixa precisa ser ativado de novo (a primeiraVez fica)
      licenca = null;
      arq = { ...arq, tokenCifrado: null, licencaAssinada: null, conferidaEm: null };
      gravar();
      return estado();
    }
    if (aceitar(r.licencaAssinada) === 'nao-confere') throw new Error(MSG_LICENCA_NAO_CONFERE);
    return estado();
  });

  const timers: ReturnType<typeof setInterval>[] = [];
  if (!o.semLicenca) {
    // o laço nunca lança: sem internet ou com erro, o estado anterior continua valendo
    const rodada = (): void => { conferir().catch(() => {}); };
    rodada();
    timers.push(setInterval(rodada, CONFERIR_A_CADA_H * 3600_000));
    timers.push(setInterval(() => { estado(); }, GRAVAR_VISTO_A_CADA_MS));
  }

  return {
    estado,
    resumo() {
      const e = estado();
      const agoraMs = relogio();
      return {
        ...e,
        conferidaEm: licenca ? licenca.emitidaEm : null,
        // a central assinou "no futuro" para este relógio: ele está atrasado
        relogioAtrasado: licenca !== null && Date.parse(licenca.emitidaEm) > agoraMs + FOLGA_RELOGIO_MIN * MIN_MS,
        semLicenca: o.semLicenca === true,
        // o safeStorage deste usuário do Windows não abre o token, ou há licença sem token: é preciso ativar de novo
        tokenIlegivel: (arq.tokenCifrado !== null || licenca !== null) && token() === null,
      };
    },
    ativar,
    conferir,
    podeVender: () => o.semLicenca === true || estado().tipo !== 'bloqueado',
    parar() {
      for (const t of timers) clearInterval(t);
      // o ultimoVisto da memória pode estar até 1 min à frente do disco
      gravarSemLancar();
    },
  };
}
