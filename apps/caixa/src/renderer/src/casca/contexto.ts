import { createContext, useContext } from 'react';
import type { Pessoa } from '@origem/core';
import type { EstadoSync, TemaDaLoja } from '../../../shared/api';

/** O que a casca sabe e as telas de tela cheia (página Caixa, PDV) também mostram: operador, sincronização e tema. */
export interface DadosCasca { operador: Pessoa | null; sync: EstadoSync | null; escuro: boolean; trocarTema: () => void;
  /** o tema salvo da loja (null enquanto não veio) e como ler de novo depois de salvar */
  tema: TemaDaLoja | null; recarregarTema: () => void }

export const CascaContexto = createContext<DadosCasca>({ operador: null, sync: null, escuro: true, trocarTema: () => {}, tema: null, recarregarTema: () => {} });

export const useCasca = (): DadosCasca => useContext(CascaContexto);
