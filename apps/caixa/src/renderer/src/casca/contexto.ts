import { createContext, useContext } from 'react';
import type { Pessoa } from '@origem/core';
import type { EstadoSync } from '../../../shared/api';

/** O que a casca sabe e as telas de tela cheia (página Caixa, PDV) também mostram: operador, sincronização e tema. */
export interface DadosCasca { operador: Pessoa | null; sync: EstadoSync | null; escuro: boolean; trocarTema: () => void }

export const CascaContexto = createContext<DadosCasca>({ operador: null, sync: null, escuro: true, trocarTema: () => {} });

export const useCasca = (): DadosCasca => useContext(CascaContexto);
