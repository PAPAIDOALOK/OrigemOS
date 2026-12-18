/**
 * Atualização automática do caixa instalado (docs/specs/2026-12-17-instalador-design.md): procura versão nova no
 * GitHub Releases 60 s depois de abrir e a cada 4 h, baixa sozinho e instala quando o programa fecha. O
 * "Instalar agora" só fecha o programa se não houver caixa nem comandas abertos. Sem internet ou com erro, nada
 * muda na tela: só vai para o log e tenta de novo na próxima procura. Em desenvolvimento não faz nada.
 */
import type { EstadoAtualizacao } from '../shared/api';

export const PRIMEIRA_PROCURA_MS = 60_000;
export const INTERVALO_PROCURA_MS = 14_400_000;
export const MSG_FECHE_PARA_INSTALAR = 'Feche o caixa e as comandas para instalar agora';
export const MSG_NADA_PRONTO = 'Nenhuma versão nova pronta';

/** O pedaço do `autoUpdater` do electron-updater que o caixa usa. */
export interface UpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
  on(evento: 'update-available' | 'update-downloaded', f: (info: { version: string }) => void): unknown;
  on(evento: 'error', f: (erro: Error) => void): unknown;
}

export interface Atualizador {
  estado(): EstadoAtualizacao;
  /** confere de novo e fecha o programa; a instalação começa em `depoisDeFechar`, com o banco já fechado */
  instalarAgora(): Promise<void>;
  /**
   * Chamado pelo before-quit depois de fechar servidor e banco. Se o "Instalar agora" pediu, abre o instalador
   * (silencioso, e o Origem abre de novo no fim) e devolve true: ele mesmo fecha o programa. Senão devolve false.
   */
  depoisDeFechar(): boolean;
  parar(): void;
}

export function criarAtualizador(deps: {
  updater: UpdaterLike;
  /** fecha o programa (o `app.quit()`, que passa pelo before-quit) */
  sair(): void;
  empacotado: boolean;
  /**
   * false = só avisa que há versão nova (`disponivel`), sem baixar nem instalar: o Mac sem a assinatura da Apple
   * não aceita a atualização automática, então o dono baixa o .dmg novo. Padrão: true (Windows e Linux).
   */
  baixaSozinho?: boolean;
  algoAberto(): Promise<boolean>;
  avisar(e: EstadoAtualizacao): void;
  log(msg: string): void;
}): Atualizador {
  let estado: EstadoAtualizacao = { tipo: 'nada' };
  const timers: { primeira?: ReturnType<typeof setTimeout>; intervalo?: ReturnType<typeof setInterval> } = {};

  const mudar = (novo: EstadoAtualizacao) => {
    estado = novo;
    deps.avisar(novo);
  };
  const registrar = (e: unknown) => deps.log(`atualização: ${e instanceof Error ? e.message : String(e)}`);
  let instalarAoFechar = false;
  const procurar = () => {
    deps.updater.checkForUpdates()
      // com autoDownload, o download corre numa promessa à parte, que rejeita se a conexão cair no meio
      .then((r) => (r as { downloadPromise?: Promise<unknown> } | null)?.downloadPromise?.catch(registrar))
      .catch(registrar);
  };

  const baixaSozinho = deps.baixaSozinho ?? true;
  if (deps.empacotado) {
    deps.updater.autoDownload = baixaSozinho;
    deps.updater.autoInstallOnAppQuit = baixaSozinho;
    deps.updater.on('update-available', (info) => mudar({ tipo: baixaSozinho ? 'baixando' : 'disponivel', versao: info.version }));
    deps.updater.on('update-downloaded', (info) => mudar({ tipo: 'pronta', versao: info.version }));
    deps.updater.on('error', (e) => deps.log(`atualização: ${e.message}`));
    timers.primeira = setTimeout(() => {
      procurar();
      timers.intervalo = setInterval(procurar, INTERVALO_PROCURA_MS);
    }, PRIMEIRA_PROCURA_MS);
  }

  return {
    estado: () => estado,
    async instalarAgora() {
      if (estado.tipo !== 'pronta') throw new Error(MSG_NADA_PRONTO);
      if (await deps.algoAberto()) throw new Error(MSG_FECHE_PARA_INSTALAR);
      instalarAoFechar = true;
      deps.sair();
    },
    depoisDeFechar() {
      if (!instalarAoFechar) return false;
      deps.updater.quitAndInstall(true, true);
      return true;
    },
    parar() {
      clearTimeout(timers.primeira);
      clearInterval(timers.intervalo);
    },
  };
}
