

/** Cores que não mudam com a paleta (status, papel). Os valores são os da Origem. */
export const FIXAS = {
  escuro: {
    '--sucesso': '#34d399', '--sucesso-suave': '#34d39922', '--info': '#60a5fa', '--info-suave': '#60a5fa22',
    '--perigo-texto': '#ffffff', '--papel': '#ffffff', '--papel-texto': '#0a0a0a',
  },
  claro: {
    '--sucesso': '#047857', '--sucesso-suave': '#04785714', '--info': '#1d4ed8', '--info-suave': '#1d4ed814',
    '--perigo-texto': '#ffffff', '--papel': '#ffffff', '--papel-texto': '#0a0a0a',
  },
} as const;

/** Origem: igual a `apps/caixa/src/renderer/src/estilo.css` (`:root` = escuro, `[data-theme='light']` = claro). */
const ORIGEM: Record<'claro' | 'escuro', Record<string, string>> = {
  escuro: {
    '--fundo': '#0a0a0a', '--superficie': '#151515', '--superficie-2': '#1e1e1e', '--controle': '#111111', '--borda': '#2a2a2a',
    '--borda-forte': '#3a3a3a', '--texto': '#ffffff', '--apagado': '#a3a3a3', '--cor': '#ffc400', '--cor-forte': '#f2a900',
    '--cor-suave': '#ffc40022', '--cor-texto': '#0a0a0a', '--tinta': '#ffc400', '--vermelho': '#e3262f',
    '--perigo': '#ff5a5f', '--perigo-forte': '#e3262f', '--perigo-suave': '#e3262f26',
    '--aviso': '#ffc400', '--aviso-suave': '#ffc40022', '--brilho-cor': '0 8px 26px -12px rgba(255, 196, 0, 0.55)',
  },
  claro: {
    '--fundo': '#f5f5f5', '--superficie': '#ffffff', '--superficie-2': '#f0f0f0', '--controle': '#ffffff', '--borda': '#e2e2e2',
    '--borda-forte': '#cfcfcf', '--texto': '#0a0a0a', '--apagado': '#555555', '--cor': '#ffc400', '--cor-forte': '#f2a900',
    '--cor-suave': '#ffc40033', '--cor-texto': '#0a0a0a', '--tinta': '#c8102e', '--vermelho': '#d81f2a',
    '--perigo': '#c8102e', '--perigo-forte': '#d81f2a', '--perigo-suave': '#d81f2a14',
    '--aviso': '#8a5a00', '--aviso-suave': '#ffc40033', '--brilho-cor': '0 8px 22px -12px rgba(242, 169, 0, 0.7)',
  },
};

/** Bandana Azul: azul-marinho profundo no escuro, azul-gelo no claro. */
const BANDANA: Record<'claro' | 'escuro', Record<string, string>> = {
  escuro: {
    '--fundo': '#07112b', '--superficie': '#0d1b3f', '--superficie-2': '#13245a', '--controle': '#0a1634', '--borda': '#1b2f6b',
    '--borda-forte': '#274186', '--texto': '#ffffff', '--apagado': '#a9b8dc', '--cor': '#2f5fd0', '--cor-forte': '#2650b3',
    '--cor-suave': '#2f5fd033', '--cor-texto': '#ffffff', '--tinta': '#9cc3ff', '--vermelho': '#e3262f',
    '--perigo': '#ff5a5f', '--perigo-forte': '#e3262f', '--perigo-suave': '#e3262f26',
    '--aviso': '#9cc3ff', '--aviso-suave': '#2f5fd033', '--brilho-cor': '0 8px 26px -12px rgba(47, 95, 208, 0.6)',
  },
  claro: {
    '--fundo': '#eef4fc', '--superficie': '#ffffff', '--superficie-2': '#e3ecf8', '--controle': '#ffffff', '--borda': '#cfdcef',
    '--borda-forte': '#b4c6e3', '--texto': '#0a1634', '--apagado': '#4a5a7d', '--cor': '#1f4fbf', '--cor-forte': '#1a43a0',
    '--cor-suave': '#1f4fbf33', '--cor-texto': '#ffffff', '--tinta': '#1f4fbf', '--vermelho': '#d81f2a',
    '--perigo': '#c8102e', '--perigo-forte': '#d81f2a', '--perigo-suave': '#d81f2a14',
    '--aviso': '#1f4fbf', '--aviso-suave': '#1f4fbf33', '--brilho-cor': '0 8px 22px -12px rgba(31, 79, 191, 0.65)',
  },
};

export const TABELAS = { origem: ORIGEM, bandana: BANDANA } as const;

/** Destaque e alerta de cada paleta pronta (para o aviso de cores parecidas). */
export const DESTAQUE_E_ALERTA = {
  origem: { destaque: '#ffc400', alerta: '#e3262f' },
  bandana: { destaque: '#2f5fd0', alerta: '#e3262f' },
} as const;

export const PALETAS: { id: 'origem' | 'bandana'; nome: string; amostra: string[] }[] = [
  { id: 'origem', nome: 'Origem', amostra: ['#0a0a0a', '#ffc400', '#e3262f', '#ffffff'] },
  { id: 'bandana', nome: 'Bandana Azul', amostra: ['#07112b', '#2f5fd0', '#9cc3ff', '#ffffff'] },
];
