import { ErroComando } from '../comanda/comandos';
import type { Evento } from '../comanda/tipos';
import { ehObjeto, juntarParcial, type Parcial } from '../juntar';
import {
  clarearAte, comAlfa, diferencaDeMatiz, escurecerAte, hexParaHsl, hexParaRgb, hslParaHex, HEX, textoSobre,
} from './cores';
import { DESTAQUE_E_ALERTA, FIXAS, TABELAS } from './paletas';

export type IdPaleta = 'origem' | 'bandana' | 'personalizada';
export type Modo = 'claro' | 'escuro' | 'sistema';

/** As três cores da paleta personalizada, cada uma em '#rrggbb'. */
export interface CoresPersonalizadas { destaque: string; alerta: string; tomFundo: string }

/** A escolha de tema da loja (vale para todos os apps). */
export interface EscolhaTema {
  paleta: IdPaleta;
  personalizada: CoresPersonalizadas | null;
  /** null = nunca salvo (cada app fica no seu padrão) */
  modo: Modo | null;
  /** ids de arquivo na pasta marca/ */
  logos: { claro: string | null; escuro: string | null; cupom: string | null };
  /** tamanho do logo no menu, em % (50 a 150) */
  logoMenu: { claro: number; escuro: number };
  /** largura do logo no cupom, em % do papel (20 a 100) */
  logoCupom: number;
  login: { mostrarLogo: boolean; mensagem: string };
}

export type ParcialTema = Parcial<EscolhaTema>;
export type VariaveisTema = Record<`--${string}`, string>;

export const AVISO_CORES_PARECIDAS = 'Destaque e alerta muito parecidos: os avisos de erro podem passar despercebidos';
const MSG = 'Confira o tema';

export function temaPadrao(): EscolhaTema {
  return {
    paleta: 'origem', personalizada: null, modo: null,
    logos: { claro: null, escuro: null, cupom: null },
    logoMenu: { claro: 100, escuro: 100 }, logoCupom: 55,
    login: { mostrarLogo: true, mensagem: '' },
  };
}

/** O tema da loja: o padrão com os eventos juntados na ordem (a última escolha de cada campo vale). */
export function temaDaLoja(eventos: readonly Evento[]): EscolhaTema & { versao: string | null; versaoModo: string | null } {
  let t = temaPadrao();
  let versao: string | null = null;
  let versaoModo: string | null = null;
  for (const e of eventos) {
    if (e.tipo !== 'tema_configurado') continue;
    const antes = t.modo;
    t = juntarParcial(t, e.parcial);
    versao = e.configId;
    if (e.parcial.modo !== undefined && t.modo !== antes) versaoModo = e.configId;
  }
  return { ...t, versao, versaoModo };
}

/** Confere (e apara a mensagem de) o que o comando traz; recusa o que não faz sentido. A regra da personalizada completa fica no comando. */
export function validarParcialTema(p: ParcialTema): ParcialTema {
  if (!ehObjeto(p)) throw new ErroComando(MSG);
  const c = structuredClone(p) as ParcialTema;
  const so = (obj: unknown, chaves: string[]): void => {
    if (!ehObjeto(obj) || Object.keys(obj).some((k) => !chaves.includes(k))) throw new ErroComando(MSG);
  };
  const inteiro = (v: unknown, min: number, max: number): void => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new ErroComando(MSG);
  };
  so(c, ['paleta', 'personalizada', 'modo', 'logos', 'logoMenu', 'logoCupom', 'login']);
  if (c.paleta !== undefined && !['origem', 'bandana', 'personalizada'].includes(c.paleta)) throw new ErroComando(MSG);
  if (c.modo !== undefined && c.modo !== null && !['claro', 'escuro', 'sistema'].includes(c.modo)) throw new ErroComando(MSG);
  if (c.personalizada !== undefined && c.personalizada !== null) {
    so(c.personalizada, ['destaque', 'alerta', 'tomFundo']);
    for (const k of ['destaque', 'alerta', 'tomFundo'] as const) {
      const v = c.personalizada[k];
      if (typeof v !== 'string' || !HEX.test(v)) throw new ErroComando(MSG);
      c.personalizada[k] = v.toLowerCase();
    }
  }
  if (c.logos !== undefined) {
    so(c.logos, ['claro', 'escuro', 'cupom']);
    for (const v of Object.values(c.logos)) {
      if (v !== undefined && v !== null && (typeof v !== 'string' || v === '' || v.length > 100)) throw new ErroComando(MSG);
    }
  }
  if (c.logoMenu !== undefined) {
    so(c.logoMenu, ['claro', 'escuro']);
    for (const v of Object.values(c.logoMenu)) if (v !== undefined) inteiro(v, 50, 150);
  }
  if (c.logoCupom !== undefined) inteiro(c.logoCupom, 20, 100);
  if (c.login !== undefined) {
    so(c.login, ['mostrarLogo', 'mensagem']);
    if (c.login.mostrarLogo !== undefined && typeof c.login.mostrarLogo !== 'boolean') throw new ErroComando(MSG);
    if (c.login.mensagem !== undefined) {
      const m = typeof c.login.mensagem === 'string' ? c.login.mensagem.trim().replace(/\s+/g, ' ') : null;
      if (m === null || [...m].length > 60) throw new ErroComando(MSG);
      c.login.mensagem = m;
    }
  }
  return c;
}

/** As cores da personalizada, só se a paleta é a personalizada e as três cores estão completas e válidas (senão cai na Origem). */
function personalizadaValida(e: EscolhaTema): CoresPersonalizadas | null {
  const p = e.paleta === 'personalizada' ? e.personalizada : null;
  if (!p || ![p.destaque, p.alerta, p.tomFundo].every((v) => typeof v === 'string' && HEX.test(v))) return null;
  return p;
}

/** Destaque e alerta em uso (das paletas prontas ou da personalizada). */
function destaqueEAlerta(e: EscolhaTema): { destaque: string; alerta: string } {
  const p = personalizadaValida(e);
  if (p) return p;
  return DESTAQUE_E_ALERTA[e.paleta === 'bandana' ? 'bandana' : 'origem'];
}

/** O aviso de destaque parecido com alerta (matiz a menos de 30°), ou null. */
export function avisoDoTema(e: EscolhaTema): string | null {
  const { destaque, alerta } = destaqueEAlerta(e);
  return diferencaDeMatiz(destaque, alerta) < 30 ? AVISO_CORES_PARECIDAS : null;
}

/** Luminosidade (%) dos neutros da personalizada: fundo, superfície, superfície-2, controle, borda, borda-forte. */
const LUZ = {
  escuro: { fundo: 4, superficie: 8, superficie2: 12, controle: 7, borda: 17, bordaForte: 23 },
  claro: { fundo: 96, superficie: 100, superficie2: 94, controle: 100, borda: 88, bordaForte: 81 },
} as const;

function personalizada(c: CoresPersonalizadas, modo: 'claro' | 'escuro'): Record<string, string> {
  const escuro = modo === 'escuro';
  const luz = LUZ[modo];
  const { h, s } = hexParaHsl(c.tomFundo);
  const sat = Math.min(s, 18);
  const neutro = (l: number) => hslParaHex(h, sat, l);
  const fundo = neutro(luz.fundo), superficie = neutro(luz.superficie);
  const fundos = [fundo, superficie];
  const ajusta = (cor: string) => (escuro ? clarearAte(cor, fundos, 4.5) : escurecerAte(cor, fundos, 4.5));

  const destaque = c.destaque.toLowerCase();
  const { h: hd, s: sd, l: ld } = hexParaHsl(destaque);
  const corForte = hslParaHex(hd, sd, ld * 0.92);
  const corSuave = comAlfa(destaque, escuro ? '22' : '33');
  const tinta = ajusta(destaque);
  const alerta = ajusta(c.alerta.toLowerCase());
  const [r, g, b] = hexParaRgb(destaque);
  return {
    '--fundo': fundo, '--superficie': superficie, '--superficie-2': neutro(luz.superficie2), '--controle': neutro(luz.controle),
    '--borda': neutro(luz.borda), '--borda-forte': neutro(luz.bordaForte),
    '--texto': escuro ? '#ffffff' : '#0a0a0a',
    '--apagado': ajusta(neutro(escuro ? 64 : 33)),
    '--cor': destaque, '--cor-forte': corForte, '--cor-suave': corSuave, '--cor-texto': textoSobre(destaque), '--tinta': tinta,
    '--vermelho': alerta, '--perigo': alerta, '--perigo-forte': alerta, '--perigo-texto': textoSobre(alerta), '--perigo-suave': comAlfa(c.alerta.toLowerCase(), escuro ? '26' : '14'),
    '--aviso': escuro ? destaque : tinta, '--aviso-suave': corSuave,
    '--brilho-cor': escuro ? `0 8px 26px -12px rgba(${r}, ${g}, ${b}, 0.55)` : `0 8px 22px -12px rgba(${r}, ${g}, ${b}, 0.7)`,
  };
}

/**
 * As variáveis CSS de cor do tema num modo. Só cores: fontes, `--raio`, `--sombra` e `--fundo-dialogo` ficam de cada app.
 * Inclui os nomes extras do painel e do cardápio (`--cor-60`, `--vermelho-suave`, `--botao-tema`, `--logo-escuro`).
 */
export function variaveisDoTema(e: EscolhaTema, modo: 'claro' | 'escuro'): VariaveisTema {
  const pers = personalizadaValida(e);
  const base = pers ? personalizada(pers, modo) : TABELAS[e.paleta === 'bandana' ? 'bandana' : 'origem'][modo];
  const v: Record<string, string> = { ...FIXAS[modo], ...base };
  v['--cor-60'] = v['--cor-forte']!;
  v['--vermelho-suave'] = v['--perigo-suave']!;
  v['--botao-tema'] = v['--superficie-2']!;
  v['--logo-escuro'] = v['--texto']!;
  return v as VariaveisTema;
}

export { PALETAS } from './paletas';
export { contraste } from './cores';
