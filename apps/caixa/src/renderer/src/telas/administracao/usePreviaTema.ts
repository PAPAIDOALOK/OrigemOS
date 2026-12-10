import { useCallback, useEffect, useRef, useState } from 'react';
import { juntarParcial, temaPadrao, type EscolhaTema, type ParcialTema, type VariaveisTema } from '@origem/core';
import type { Imagem1Bit } from '@origem/impressao';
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
  /** a imagem (data URL) de um logo do rascunho: o logo em uso, o histórico ou o enviado nesta sessão; null = Origem */
  imagemDoLogo(id: string | null): string | null;
  /** o logo do cupom em 1 bit de um id do rascunho (em uso ou enviado nesta sessão) */
  cupomDo(id: string | null): Imagem1Bit | null;
  /** guarda o que acabou de ser enviado (as sub-abas trocam, o Temas fica) */
  guardarEnviado(e: { logo?: { id: string; imagem: string }; cupom?: { id: string; imagem: Imagem1Bit } }): void;
  /** o histórico mostrado: o da loja mais os enviados nesta sessão, do mais novo ao mais antigo, até 12 */
  historico: { id: string; imagem: string }[];
} {
  const { tema, escuro, recarregarTema } = useCasca();
  const salvo = escolhaSalva(tema);
  const [rascunho, setRascunho] = useState<EscolhaTema>(salvo);
  const [previa, setPrevia] = useState<{ variaveis: VariaveisDosModos; aviso: string | null } | null>(null);
  const [logosEnviados, setLogosEnviados] = useState<{ id: string; imagem: string }[]>([]);
  const [cuponsEnviados, setCuponsEnviados] = useState<Record<string, Imagem1Bit>>({});
  const modo: 'claro' | 'escuro' = escuro ? 'escuro' : 'claro';
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(salvo);

  /** volta ao tema salvo no :root (sem tema salvo, ou sem tema lido ainda, o estilo.css vale: tira o que a prévia pôs) */
  const aplicarSalvo = useCallback((t: TemaDaLoja | null, m: 'claro' | 'escuro') => {
    aplicarVariaveis(t && t.escolha.versao !== null ? t.variaveis[m] : {});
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

  const guardarEnviado = useCallback((e: { logo?: { id: string; imagem: string }; cupom?: { id: string; imagem: Imagem1Bit } }) => {
    if (e.logo) { const l = e.logo; setLogosEnviados((v) => [...v.filter((x) => x.id !== l.id), l]); }
    if (e.cupom) { const c = e.cupom; setCuponsEnviados((v) => ({ ...v, [c.id]: c.imagem })); }
  }, []);
  const imagemDoLogo = (id: string | null): string | null => {
    if (!id) return null;
    return (id === tema?.escolha.logos.claro ? tema.logos.claro : id === tema?.escolha.logos.escuro ? tema.logos.escuro : null)
      ?? tema?.historico.find((h) => h.id === id)?.imagem ?? logosEnviados.find((l) => l.id === id)?.imagem ?? null;
  };
  const cupomDo = (id: string | null): Imagem1Bit | null => (id ? (id === tema?.escolha.logos.cupom ? tema.cupom : null) ?? cuponsEnviados[id] ?? null : null);
  const historico = [...(tema?.historico ?? []), ...logosEnviados.filter((l) => !tema?.historico.some((h) => h.id === l.id))].reverse().slice(0, 12);

  const variaveis = mudou && previa ? previa.variaveis : tema ? tema.variaveis : null;
  return { rascunho, mudar, mudou, salvar, descartar, aviso: mudou ? (previa?.aviso ?? null) : (tema?.aviso ?? null), variaveis,
    imagemDoLogo, cupomDo, guardarEnviado, historico };
}
