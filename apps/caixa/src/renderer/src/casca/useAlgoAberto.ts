import { useEffect, useState } from 'react';

/**
 * Se há caixa aberto ou comandas abertas (relido a cada 15 s enquanto `ativo`); `undefined` até a primeira leitura.
 * Erro na leitura conta como aberto, para nunca liberar por engano o que exige tudo fechado.
 */
export function useAlgoAberto(ativo: boolean): boolean | undefined {
  const [aberto, setAberto] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!ativo) { setAberto(undefined); return; }
    let vivo = true;
    const ler = () => {
      Promise.resolve()
        .then(() => Promise.all([window.api.sessaoAberta(), window.api.comandasAbertas()]))
        .then(([sessao, comandas]) => sessao !== null || comandas.length > 0, () => true)
        .then((v) => { if (vivo) setAberto(v); });
    };
    ler();
    const t = setInterval(ler, 15_000);
    return () => { vivo = false; clearInterval(t); };
  }, [ativo]);
  return aberto;
}
