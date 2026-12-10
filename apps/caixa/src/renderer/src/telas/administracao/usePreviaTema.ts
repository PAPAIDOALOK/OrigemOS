import { useCallback, useEffect, useRef, useState } from 'react';
import { juntarParcial, temaPadrao, type EscolhaTema, type ParcialTema, type VariaveisTema } from '@origem/core';
import { aplicarVariaveis } from '@origem/ui';
import type { TemaDaLoja } from '../../../../shared/api';
import { useCasca } from '../../casca/contexto';

const ESPERA_PREVIA_MS = 150;

type VariaveisDosModos = { claro: VariaveisTema; escuro: VariaveisTema };

/** A escolha salva, sem os campos de leitura (versao, versaoModo). */
function escolhaSalva(t: TemaDaLoja | null): EscolhaTema {
  if (!t) return temaPadrao();
  const { versao: _v, versaoModo: _m, ...e } = t.escolha;
  return e;
}

/** Só o que difere do salvo (o campo inteiro quando mudou; `personalizada` sempre com as 3 cores). */
function diferenca(salvo: EscolhaTema, r: EscolhaTema): ParcialTema {
  const p: Record<string, unknown> = {};
  for (const k of Object.keys(r) as (keyof EscolhaTema)[]) {
    if (JSON.stringify(r[k]) !== JSON.stringify(salvo[k])) p[k] = r[k];
  }
  return p as ParcialTema;
}

/**
 * O rascunho da aba Temas e a prévia ao vivo: mudar o rascunho põe as variáveis do modo atual no `:root` (com
 * 150 ms de espera); sair da aba sem salvar, ou descartar, volta ao tema salvo. Nada é gravado antes de `salvar`.
 */
export function usePreviaTema(): {
  rascunho: EscolhaTema; mudar(p: ParcialTema): void; mudou: boolean; salvar(pin: string): Promise<void>; descartar(): void; aviso: string | null;
  /** as variáveis dos dois modos para o rascunho (as salvas enquanto nada mudou) */
  variaveis: VariaveisDosModos | null;
} {
  const { tema, escuro, recarregarTema } = useCasca();
  const salvo = escolhaSalva(tema);
  const [rascunho, setRascunho] = useState<EscolhaTema>(salvo);
  const [previa, setPrevia] = useState<{ variaveis: VariaveisDosModos; aviso: string | null } | null>(null);
  const modo: 'claro' | 'escuro' = escuro ? 'escuro' : 'claro';
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(salvo);

  /** volta ao tema salvo no :root (sem tema salvo, o estilo.css vale: nada por cima) */
  const aplicarSalvo = useCallback((t: TemaDaLoja | null, m: 'claro' | 'escuro') => {
    if (t) aplicarVariaveis(t.escolha.versao !== null ? t.variaveis[m] : {});
  }, []);
  const vivo = useRef<{ tema: TemaDaLoja | null; modo: 'claro' | 'escuro' }>({ tema, modo });
  vivo.current = { tema, modo };

  // chegou (ou recarregou) o tema salvo: o rascunho parte dele
  const chave = tema ? `${tema.escolha.versao}|${tema.escolha.versaoModo}` : '';
  useEffect(() => { setRascunho(escolhaSalva(tema)); setPrevia(null); }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps

  // a prévia: pede as variáveis do rascunho, sem pressa
  useEffect(() => {
    if (!mudou) { setPrevia(null); return; }
    let atual = true;
    const t = setTimeout(() => {
      void Promise.resolve(window.api.variaveisDaPrevia(rascunho)).then((r) => {
        if (atual) setPrevia({ variaveis: { claro: r.claro, escuro: r.escuro }, aviso: r.aviso });
      }, () => {});
    }, ESPERA_PREVIA_MS);
    return () => { atual = false; clearTimeout(t); };
  }, [rascunho]); // eslint-disable-line react-hooks/exhaustive-deps

  // põe no :root o modo atual: a prévia enquanto há mudança, o salvo quando não
  useEffect(() => {
    if (mudou && previa) aplicarVariaveis(previa.variaveis[modo]);
    else if (!mudou) aplicarSalvo(tema, modo);
  }, [previa, mudou, modo]); // eslint-disable-line react-hooks/exhaustive-deps

  // sair da aba sem salvar volta ao tema salvo
  useEffect(() => () => { aplicarSalvo(vivo.current.tema, vivo.current.modo); }, [aplicarSalvo]);

  const mudar = useCallback((p: ParcialTema) => setRascunho((r) => juntarParcial(r, p) as EscolhaTema), []);
  const descartar = useCallback(() => {
    setRascunho(escolhaSalva(vivo.current.tema));
    setPrevia(null);
    aplicarSalvo(vivo.current.tema, vivo.current.modo);
  }, [aplicarSalvo]);

  const salvar = useCallback(async (pin: string) => {
    await window.api.salvarTema({ configId: crypto.randomUUID(), parcial: diferenca(escolhaSalva(vivo.current.tema), rascunho) }, pin);
    // ao recarregar, o modo salvo novo faz o caixa esquecer o sol/lua local (modoAoChegarTema)
    recarregarTema();
  }, [rascunho, recarregarTema]);

  const variaveis = mudou && previa ? previa.variaveis : tema ? tema.variaveis : null;
  return { rascunho, mudar, mudou, salvar, descartar, aviso: mudou ? (previa?.aviso ?? null) : (tema?.aviso ?? null), variaveis };
}
