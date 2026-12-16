/** Dados do menu lateral (igual ao 360giro): a ordem, os ícones e quais telas cada módulo abre. */

export const TELAS = ['Caixa', 'Equipe', 'Administração', 'Estoque', 'Clientes', 'Fornecedores', 'Promoções', 'Pedidos & Delivery', 'Financeiro', 'Relatórios', 'Minha loja', 'Meu plano'] as const;
export type Tela = (typeof TELAS)[number];

export const ICONES = {
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  caixa: 'M3 6h18v12H3zM3 10h18M7 15h3',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z',
  estoque: 'M12 3 3 7.5l9 4.5 9-4.5L12 3zM3 7.5v9L12 21l9-4.5v-9M12 12v9',
  equipe: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M22 21v-1a5 5 0 0 0-4-4.9',
  promocao: 'M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01M12 2l2.4 2.1 3.2-.3.6 3.1 2.8 1.6-1.3 2.9 1.3 2.9-2.8 1.6-.6 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.6-3.1-2.8-1.6 1.3-2.9-1.3-2.9 2.8-1.6.6-3.1 3.2.3z',
  clientes: 'M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21a8 8 0 0 1 16 0',
  fornecedor: 'M1 4h14v12H1zM15 9h4l3 3v4h-7M5.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  financeiro: 'M3 5h18v14H3zM3 10h18M16 15h2',
  pedidos: 'M6 2h12l2 4v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6zM4 6h16M9 10a3 3 0 0 0 6 0',
  loja: 'M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8',
  nota: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
  relatorio: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  administracao: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ajuda: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3',
  suporte: 'M3 14v-2a9 9 0 0 1 18 0v2M3 14h3v6H4a1 1 0 0 1-1-1zM21 14h-3v6h2a1 1 0 0 0 1-1z',
  voltar: 'M15 18l-6-6 6-6',
  avancar: 'M9 18l6-6-6-6',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  lua: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z',
  ok: 'M20 6 9 17l-5-5',
  telaCheia: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  sairTelaCheia: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  sino: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  ajustes: 'M3 7h10M17 7h4M15 5v4M3 17h4M11 17h10M9 15v4',
  sairPdv: 'M4 4h16v16H4zM14 4v16M8 9l3 3-3 3',
  seta: 'M5 12h14M13 6l6 6-6 6',
  cadeado: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  pessoa: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  entrada: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16V8M8.5 11.5 12 8l3.5 3.5',
  saida: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v8M8.5 12.5 12 16l3.5-3.5',
  pausar: 'M9 5v14M15 5v14',
  busca: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  devolver: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  bipe: 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M8 8v8M12 8v8M16 8v8',
  catalogo: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  orcamento: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
  consignado: 'M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16',
  mesas: 'M3 2v7c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2V2M6 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7',
  colunas: 'M3 4h18v16H3zM9 4v16M15 4v16',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  teclado: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',
  pausarCirculo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 9v6M14 9v6',
  lixeira: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  escudo: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM9 12l2 2 4-4',
  celular: 'M7 2h10v20H7zM11 18h2',
  recarregar: 'M21 12a9 9 0 0 1-15.5 6.2M3 12a9 9 0 0 1 15.5-6.2M18.5 2v4h-4M5.5 22v-4h4',
  alerta: 'M12 3 2 21h20zM12 10v5M12 18h.01',
} as const;
export type NomeIcone = keyof typeof ICONES;

export type IdModulo = 'dashboard' | 'caixa' | 'chat' | 'pedidos' | 'loja' | 'estoque' | 'promocoes' | 'clientes' | 'fornecedores'
  | 'equipe' | 'financeiro' | 'nota-fiscal' | 'relatorios' | 'administracao' | 'plano' | 'ajuda' | 'suporte';

/** `telas: []` abre a página Em construção; `fixo` vai para o grupo de baixo; `subtitulo` não muda (os outros vêm da situação de hoje). */
export interface ItemMenu { id: IdModulo; nome: string; icone: NomeIcone; telas: readonly Tela[]; fixo?: boolean; subtitulo?: string }

export const MENU: readonly ItemMenu[] = [
  { id: 'dashboard', nome: 'Dashboard', icone: 'dashboard', telas: [], subtitulo: 'os números de hoje' },
  { id: 'caixa', nome: 'Caixa', icone: 'caixa', telas: ['Caixa'] },
  { id: 'chat', nome: 'Chat', icone: 'chat', telas: [] },
  { id: 'pedidos', nome: 'Pedidos & Delivery', icone: 'pedidos', telas: ['Pedidos & Delivery'] },
  { id: 'loja', nome: 'Minha loja', icone: 'loja', telas: ['Minha loja'] },
  { id: 'estoque', nome: 'Estoque', icone: 'estoque', telas: ['Estoque'] },
  { id: 'promocoes', nome: 'Promoções', icone: 'promocao', telas: ['Promoções'] },
  { id: 'clientes', nome: 'Clientes', icone: 'clientes', telas: ['Clientes'] },
  { id: 'fornecedores', nome: 'Fornecedores', icone: 'fornecedor', telas: ['Fornecedores'] },
  { id: 'equipe', nome: 'Equipe', icone: 'equipe', telas: ['Equipe'] },
  { id: 'financeiro', nome: 'Financeiro', icone: 'financeiro', telas: ['Financeiro'] },
  { id: 'nota-fiscal', nome: 'Cupom/Nota fiscal', icone: 'nota', telas: [] },
  { id: 'relatorios', nome: 'Relatórios', icone: 'relatorio', telas: ['Relatórios'] },
  { id: 'administracao', nome: 'Administração', icone: 'administracao', telas: ['Administração'], fixo: true },
  { id: 'ajuda', nome: 'Ajuda e tutorial', icone: 'ajuda', telas: [], fixo: true },
  { id: 'suporte', nome: 'Suporte ao vivo', icone: 'suporte', telas: [], fixo: true, subtitulo: 'fale com a equipe' },
];

/** Módulos que abrem pelo selo e pelas faixas, sem item no menu (que segue igual ao 360giro). */
const FORA_DO_MENU: readonly ItemMenu[] = [{ id: 'plano', nome: 'Meu plano', icone: 'escudo', telas: ['Meu plano'] }];

export const itemDo = (id: IdModulo): ItemMenu => [...MENU, ...FORA_DO_MENU].find((m) => m.id === id)!;

/** Situação de hoje de cada módulo (subtítulo do item), por id. */
export type Situacao = Partial<Record<IdModulo, { texto: string; alerta?: boolean }>>;
