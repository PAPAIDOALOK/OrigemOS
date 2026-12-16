import { useCallback, useEffect, useState } from 'react';
import type { EstadoDaLicenca } from '../../../shared/api';

/** AAAA-MM-DD → DD/MM */
export const dataCurta = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/**
 * O estado da licença (lido ao abrir e a cada minuto; o main confere na central a cada 6 h). `null` enquanto não veio, se a
 * leitura falhou ou no desenvolvimento (`semLicenca`): sem selo, sem faixa e sem tela de ativação.
 */
export function useLicenca(): { estado: EstadoDaLicenca | null; atualizar: () => void } {
  const [estado, setEstado] = useState<EstadoDaLicenca | null>(null);
  const atualizar = useCallback(() => {
    Promise.resolve().then(() => window.api.licencaEstado()).then((e) => setEstado(e.semLicenca ? null : e), () => {});
  }, []);
  useEffect(() => {
    atualizar();
    const t = setInterval(atualizar, 60_000);
    return () => clearInterval(t);
  }, [atualizar]);
  return { estado, atualizar };
}

/** O texto do selo do topo: o plano, "Vence em N dias" nos últimos 7 ou "Plano vencido"; sem selo quando não há licença que valha. */
export function textoDoSelo(e: EstadoDaLicenca | null): string | null {
  if (!e) return null;
  if (e.tipo === 'liberado') return e.aviso ?? e.selo;
  if (e.tipo === 'bloqueado' && e.motivo === 'vencida') return 'Plano vencido';
  return null;
}
