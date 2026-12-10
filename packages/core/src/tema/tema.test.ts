import { describe, expect, it } from 'vitest';
import { ErroComando } from '../comanda/comandos';
import type { Evento } from '../comanda/tipos';
import { contraste } from './cores';
import {
  avisoDoTema, PALETAS, temaDaLoja, temaPadrao, validarParcialTema, variaveisDoTema, type EscolhaTema, type ParcialTema,
} from './tema';

/** as variáveis de cor do :root (escuro) de apps/caixa/src/renderer/src/estilo.css */
const ORIGEM_ESCURO = {
  '--fundo': '#0a0a0a', '--superficie': '#151515', '--superficie-2': '#1e1e1e', '--controle': '#111111', '--borda': '#2a2a2a',
  '--borda-forte': '#3a3a3a', '--texto': '#ffffff', '--apagado': '#a3a3a3', '--cor': '#ffc400', '--cor-forte': '#f2a900',
  '--cor-suave': '#ffc40022', '--cor-texto': '#0a0a0a', '--tinta': '#ffc400', '--vermelho': '#e3262f', '--sucesso': '#34d399',
  '--sucesso-suave': '#34d39922', '--perigo': '#ff5a5f', '--perigo-forte': '#e3262f', '--perigo-suave': '#e3262f26',
  '--perigo-texto': '#ffffff', '--aviso': '#ffc400', '--aviso-suave': '#ffc40022', '--info': '#60a5fa', '--info-suave': '#60a5fa22',
  '--papel': '#ffffff', '--papel-texto': '#0a0a0a', '--brilho-cor': '0 8px 26px -12px rgba(255, 196, 0, 0.55)',
  // nomes extras do painel e do cardápio
  '--cor-60': '#f2a900', '--vermelho-suave': '#e3262f26', '--botao-tema': '#1e1e1e', '--logo-escuro': '#ffffff',
};
/** o bloco [data-theme='light'] */
const ORIGEM_CLARO = {
  '--fundo': '#f5f5f5', '--superficie': '#ffffff', '--superficie-2': '#f0f0f0', '--controle': '#ffffff', '--borda': '#e2e2e2',
  '--borda-forte': '#cfcfcf', '--texto': '#0a0a0a', '--apagado': '#555555', '--cor': '#ffc400', '--cor-forte': '#f2a900',
  '--cor-suave': '#ffc40033', '--cor-texto': '#0a0a0a', '--tinta': '#c8102e', '--vermelho': '#d81f2a', '--sucesso': '#047857',
  '--sucesso-suave': '#04785714', '--perigo': '#c8102e', '--perigo-forte': '#d81f2a', '--perigo-suave': '#d81f2a14',
  '--perigo-texto': '#ffffff', '--aviso': '#8a5a00', '--aviso-suave': '#ffc40033', '--info': '#1d4ed8', '--info-suave': '#1d4ed814',
  '--papel': '#ffffff', '--papel-texto': '#0a0a0a', '--brilho-cor': '0 8px 22px -12px rgba(242, 169, 0, 0.7)',
  '--cor-60': '#f2a900', '--vermelho-suave': '#d81f2a14', '--botao-tema': '#f0f0f0', '--logo-escuro': '#0a0a0a',
};

const PARES: [string, string][] = [
  ['--texto', '--fundo'], ['--texto', '--superficie'], ['--apagado', '--superficie'],
  ['--tinta', '--fundo'], ['--tinta', '--superficie'], ['--cor-texto', '--cor'],
];
function confereContraste(e: EscolhaTema): void {
  for (const modo of ['claro', 'escuro'] as const) {
    const v = variaveisDoTema(e, modo);
    for (const [a, b] of PARES) {
      expect(contraste(v[a as '--texto']!, v[b as '--texto']!), `${JSON.stringify(e.personalizada ?? e.paleta)} ${modo} ${a}/${b}`).toBeGreaterThanOrEqual(4.5);
    }
  }
}

function confereTextoDoPerigo(e: EscolhaTema): void {
  for (const modo of ['claro', 'escuro'] as const) {
    const v = variaveisDoTema(e, modo);
    expect(contraste(v['--perigo-texto']!, v['--perigo-forte']!), `${e.paleta} ${modo}`).toBeGreaterThanOrEqual(4.5);
  }
}

const semente = (n: number) => () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hexAleatorio = (r: () => number) => '#' + [r(), r(), r()].map((x) => Math.floor(x * 256).toString(16).padStart(2, '0')).join('');

describe('temaPadrao', () => {
  it('é a Origem, sem modo salvo e sem logos', () => {
    expect(temaPadrao()).toEqual({
      paleta: 'origem', personalizada: null, modo: null, logos: { claro: null, escuro: null, cupom: null },
      logoMenu: { claro: 100, escuro: 100 }, logoCupom: 55, login: { mostrarLogo: true, mensagem: '' },
    });
  });
  it('as paletas prontas têm nome e amostra', () => {
    expect(PALETAS.map((p) => [p.id, p.nome])).toEqual([['origem', 'Origem'], ['bandana', 'Bandana Azul']]);
    for (const p of PALETAS) expect(p.amostra.length).toBeGreaterThan(2);
  });
});

describe('variaveisDoTema', () => {
  it('Origem escura reproduz o :root do caixa', () => {
    expect(variaveisDoTema(temaPadrao(), 'escuro')).toEqual(ORIGEM_ESCURO);
  });
  it('Origem clara reproduz o [data-theme=light] do caixa', () => {
    expect(variaveisDoTema(temaPadrao(), 'claro')).toEqual(ORIGEM_CLARO);
  });
  it('só variáveis de cor (nada de fonte, raio, sombra)', () => {
    for (const e of [temaPadrao(), { ...temaPadrao(), paleta: 'bandana' as const }]) {
      for (const k of Object.keys(variaveisDoTema(e, 'escuro'))) expect(k).not.toMatch(/fonte|raio|^--sombra$|dialogo/);
    }
  });
  it('as cores de status e o papel não mudam com a paleta', () => {
    const fixos = ['--sucesso', '--info', '--papel', '--papel-texto', '--sucesso-suave', '--info-suave'];
    const p: EscolhaTema = { ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque: '#2f5fd0', alerta: '#ff00ff', tomFundo: '#123456' } };
    for (const modo of ['claro', 'escuro'] as const) {
      const base = variaveisDoTema(temaPadrao(), modo);
      for (const outra of [p, { ...temaPadrao(), paleta: 'bandana' as const }]) {
        const v = variaveisDoTema(outra, modo);
        for (const k of fixos) expect(v[k as '--papel']).toBe(base[k as '--papel']);
      }
    }
  });
  it('a personalizada usa o destaque e o alerta escolhidos', () => {
    const e: EscolhaTema = { ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque: '#2f5fd0', alerta: '#e3262f', tomFundo: '#101820' } };
    const v = variaveisDoTema(e, 'escuro');
    expect(v['--cor']).toBe('#2f5fd0');
    expect(v['--cor-suave']).toBe('#2f5fd022');
    expect(variaveisDoTema(e, 'claro')['--cor-suave']).toBe('#2f5fd033');
    expect(v['--brilho-cor']).toContain('47, 95, 208');
    expect(v['--aviso']).toBe(v['--cor']);
    expect(variaveisDoTema(e, 'claro')['--aviso']).toBe(variaveisDoTema(e, 'claro')['--tinta']);
    expect(v['--texto']).toBe('#ffffff');
    expect(variaveisDoTema(e, 'claro')['--texto']).toBe('#0a0a0a');
  });
});

describe('contraste das paletas', () => {
  it('Origem e Bandana Azul passam nos 6 pares, nos dois modos', () => {
    confereContraste(temaPadrao());
    confereContraste({ ...temaPadrao(), paleta: 'bandana' });
    confereTextoDoPerigo(temaPadrao());
    confereTextoDoPerigo({ ...temaPadrao(), paleta: 'bandana' });
  });
  it('personalizada incompleta ou inválida cai na Origem, sem erro', () => {
    for (const personalizada of [null, { destaque: '#2f5fd0' }, { destaque: '#2f5fd0', alerta: 'x', tomFundo: '#101010' }]) {
      const e = { ...temaPadrao(), paleta: 'personalizada', personalizada } as unknown as EscolhaTema;
      expect(variaveisDoTema(e, 'escuro')).toEqual(ORIGEM_ESCURO);
      expect(variaveisDoTema(e, 'claro')).toEqual(ORIGEM_CLARO);
      expect(avisoDoTema(e)).toBeNull();
    }
  });
  it('200 personalizadas sorteadas (semente fixa) passam', () => {
    const r = semente(20261210);
    for (let i = 0; i < 200; i++) {
      const e: EscolhaTema = { ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque: hexAleatorio(r), alerta: hexAleatorio(r), tomFundo: hexAleatorio(r) } };
      confereContraste(e);
      confereTextoDoPerigo(e);
    }
  });
  it('cores extremas passam', () => {
    const extremas = ['#ffffff', '#000000', '#808080'];
    for (const d of extremas) for (const a of extremas) for (const t of extremas) {
      confereContraste({ ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque: d, alerta: a, tomFundo: t } });
    }
    confereContraste({ ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque: '#123456', alerta: '#e3262f', tomFundo: '#123456' } });
    confereContraste({ ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque: '#ffc400', alerta: '#ffc400', tomFundo: '#ffc400' } });
  });
});

describe('avisoDoTema', () => {
  const com = (destaque: string, alerta: string): EscolhaTema => ({ ...temaPadrao(), paleta: 'personalizada', personalizada: { destaque, alerta, tomFundo: '#101010' } });
  it('avisa quando destaque e alerta têm matiz parecido (< 30°)', () => {
    expect(avisoDoTema(com('#e3262f', '#ff3b30'))).toBe('Destaque e alerta muito parecidos: os avisos de erro podem passar despercebidos');
  });
  it('não avisa quando são diferentes', () => {
    expect(avisoDoTema(com('#2f5fd0', '#e3262f'))).toBeNull();
    expect(avisoDoTema(temaPadrao())).toBeNull();
    expect(avisoDoTema({ ...temaPadrao(), paleta: 'bandana' })).toBeNull();
  });
});

describe('validarParcialTema', () => {
  const recusa = (p: unknown) => expect(() => validarParcialTema(p as ParcialTema)).toThrow(new ErroComando('Confira o tema'));
  it('aceita um parcial correto', () => {
    const p: ParcialTema = {
      paleta: 'personalizada', personalizada: { destaque: '#2f5fd0', alerta: '#e3262f', tomFundo: '#101820' }, modo: 'sistema',
      logoMenu: { claro: 50, escuro: 150 }, logoCupom: 100, login: { mostrarLogo: false, mensagem: 'Bem-vindo' }, logos: { claro: 'abc', cupom: null },
    };
    expect(validarParcialTema(p)).toEqual(p);
    expect(validarParcialTema({ logoCupom: 20 })).toEqual({ logoCupom: 20 });
  });
  it('recusa cor fora de #rrggbb', () => {
    for (const c of ['#fff', 'ffc400', '#ffc40g', '#ffc40022', 'red', '']) {
      recusa({ personalizada: { destaque: c, alerta: '#e3262f', tomFundo: '#101820' } });
    }
    recusa({ personalizada: { alerta: 12, destaque: '#2f5fd0', tomFundo: '#101820' } });
    recusa({ personalizada: { destaque: '#2f5fd0', alerta: '#e3262f', tomFundo: null } });
    // as três cores são obrigatórias
    recusa({ personalizada: { destaque: '#2f5fd0' } });
    recusa({ personalizada: { destaque: '#2f5fd0', alerta: '#e3262f' } });
    recusa({ personalizada: {} });
    expect(validarParcialTema({ personalizada: null })).toEqual({ personalizada: null });
  });
  it('recusa tamanhos de logo fora da faixa', () => {
    recusa({ logoMenu: { claro: 49 } });
    recusa({ logoMenu: { escuro: 151 } });
    recusa({ logoCupom: 19 });
    recusa({ logoCupom: 101 });
    recusa({ logoCupom: 55.5 });
    expect(validarParcialTema({ logoMenu: { claro: 50 } })).toEqual({ logoMenu: { claro: 50 } });
  });
  it('recusa mensagem com 61 letras e apara espaços', () => {
    recusa({ login: { mensagem: 'a'.repeat(61) } });
    expect(validarParcialTema({ login: { mensagem: 'a'.repeat(60) } })).toEqual({ login: { mensagem: 'a'.repeat(60) } });
    expect(validarParcialTema({ login: { mensagem: '  Olá    mundo  ' } })).toEqual({ login: { mensagem: 'Olá mundo' } });
  });
  it('recusa paleta, modo e tipos desconhecidos', () => {
    recusa({ paleta: 'snoop' });
    recusa({ modo: 'noite' });
    recusa({ login: { mostrarLogo: 'sim' } });
    recusa({ logos: { claro: 5 } });
    recusa('tema');
    recusa(null);
  });
});

describe('temaDaLoja', () => {
  const ev = (configId: string, parcial: ParcialTema): Evento => ({ tipo: 'tema_configurado', configId, gerenteId: 'g1', parcial } as unknown as Evento);
  it('sem eventos é o padrão, sem versão', () => {
    expect(temaDaLoja([])).toEqual({ ...temaPadrao(), versao: null, versaoModo: null });
  });
  it('vale o último, campo a campo', () => {
    const t = temaDaLoja([
      ev('c1', { paleta: 'bandana', logoCupom: 40, login: { mensagem: 'Oi' } }),
      ev('c2', { logoCupom: 60, login: { mostrarLogo: false }, logoMenu: { claro: 80 } }),
    ]);
    expect(t.paleta).toBe('bandana');
    expect(t.logoCupom).toBe(60);
    expect(t.login).toEqual({ mostrarLogo: false, mensagem: 'Oi' });
    expect(t.logoMenu).toEqual({ claro: 80, escuro: 100 });
    expect(t.versao).toBe('c2');
  });
  it('versaoModo só muda quando o modo muda de fato', () => {
    expect(temaDaLoja([ev('c1', { paleta: 'bandana' })]).versaoModo).toBeNull();
    const a = temaDaLoja([ev('c1', { modo: 'escuro' })]);
    expect(a.modo).toBe('escuro');
    expect(a.versaoModo).toBe('c1');
    const b = temaDaLoja([ev('c1', { modo: 'escuro' }), ev('c2', { modo: 'escuro', logoCupom: 30 })]);
    expect(b.versaoModo).toBe('c1');
    expect(b.versao).toBe('c2');
    const c = temaDaLoja([ev('c1', { modo: 'escuro' }), ev('c2', { modo: 'claro' }), ev('c3', { paleta: 'origem' })]);
    expect(c.versaoModo).toBe('c2');
  });
  it('ignora eventos de outros tipos', () => {
    const outro = { tipo: 'minha_loja_configurada', configId: 'x', gerenteId: null, parcial: {} } as unknown as Evento;
    expect(temaDaLoja([outro]).versao).toBeNull();
  });
});
