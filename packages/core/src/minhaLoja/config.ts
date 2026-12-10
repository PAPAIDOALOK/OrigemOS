import { ErroComando } from '../comanda/comandos';
import type { Evento } from '../comanda/tipos';
import { horaValida, horarioPadrao, type HorarioBalcao } from './horario';

/** Taxa e área de entrega (a tela do print; nada é cobrado nesta etapa). */
export interface EntregaConfig {
  /** 'faixa': até X km = R$; 'fixa_km': uma taxa fixa mais um valor por km */
  modo: 'faixa' | 'fixa_km';
  faixas: { ateKm: number; taxaCentavos: number }[];
  fixaCentavos: number; porKmCentavos: number;
  mostrarNaLojaOnline: boolean;
  raioKm: number;
  pino: { lat: number; lng: number } | null;
  /** a taxa já foi definida (o aviso amarelo some) */
  taxaDefinida: boolean;
}

export interface ConfigMinhaLoja {
  balcao: {
    horario: HorarioBalcao;
    cartaz: { titulo: string; subtitulo: string };
    wifi: { rede: string; senha: string } | null;
    aceitarPedidos: boolean;
    /** o cardápio do celular (balcão e mesas) mostra o produto esgotado, marcado (padrão ligado) */
    mostrarEsgotados: boolean;
  };
  mesas: { aceitarPedidos: boolean };
  enderecoImpresso: string;
  lojaOnlineLigada: boolean;
  online: { pedidoMinimoCentavos: number; mostrarEsgotados: boolean; entrega: EntregaConfig };
}

type Parcial<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Parcial<T[K]> } : T;
/** O que um comando de configuração traz: só os campos que mudam (objetos juntam com o anterior; listas e `null` trocam). */
export type ParcialMinhaLoja = Parcial<ConfigMinhaLoja>;

export function configPadrao(): ConfigMinhaLoja {
  return {
    balcao: {
      horario: horarioPadrao(), cartaz: { titulo: 'Peça pelo celular', subtitulo: 'Aponte a câmera e peça aqui no balcão' },
      wifi: null, aceitarPedidos: true, mostrarEsgotados: true,
    },
    mesas: { aceitarPedidos: true },
    enderecoImpresso: '',
    lojaOnlineLigada: false,
    online: {
      pedidoMinimoCentavos: 0, mostrarEsgotados: true,
      entrega: {
        modo: 'faixa', faixas: [], fixaCentavos: 0, porKmCentavos: 0, mostrarNaLojaOnline: false, raioKm: 5, pino: null, taxaDefinida: false,
      },
    },
  };
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Junta `p` em `base`: objetos juntam campo a campo; listas, `null` e valores simples trocam. Campo `undefined` não muda nada. */
function juntar<T>(base: T, p: unknown): T {
  if (p === undefined) return base;
  if (ehObjeto(p) && ehObjeto(base)) {
    const saida: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(p)) saida[k] = juntar(saida[k], v);
    return saida as T;
  }
  return structuredClone(p) as T;
}

/** A configuração: o padrão com as definições parciais juntadas na ordem em que foram gravadas (a última vale). */
export function configMinhaLoja(eventos: readonly Evento[]): ConfigMinhaLoja {
  let c = configPadrao();
  for (const e of eventos) if (e.tipo === 'minha_loja_configurada') c = juntar(c, e.parcial);
  return c;
}

/** O que só o gerente muda: Wi-Fi, horário, aceitar pedidos (balcão e mesas) e a taxa e área de entrega. */
export function pedeGerente(p: ParcialMinhaLoja): boolean {
  return p.balcao?.wifi !== undefined || p.balcao?.horario !== undefined || p.balcao?.aceitarPedidos !== undefined
    || p.mesas?.aceitarPedidos !== undefined || p.online?.entrega !== undefined;
}

const MSG = 'Confira os dados da loja';

/** Confere (e apara os textos de) o que o comando traz; recusa o que não faz sentido. */
export function validarParcial(p: ParcialMinhaLoja): ParcialMinhaLoja {
  if (!ehObjeto(p)) throw new ErroComando(MSG);
  const c = structuredClone(p) as ParcialMinhaLoja;
  const texto = (v: unknown, max: number, vazioOk = true): string => {
    const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : null;
    if (t === null || t.length > max || (!vazioOk && t === '')) throw new ErroComando(MSG);
    return t;
  };
  const inteiro = (v: unknown): number => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new ErroComando(MSG);
    return v;
  };
  const booleano = (v: unknown): boolean => {
    if (typeof v !== 'boolean') throw new ErroComando(MSG);
    return v;
  };
  const b = c.balcao;
  if (b?.cartaz) {
    if (b.cartaz.titulo !== undefined) b.cartaz.titulo = texto(b.cartaz.titulo, 60);
    if (b.cartaz.subtitulo !== undefined) b.cartaz.subtitulo = texto(b.cartaz.subtitulo, 120);
  }
  if (b?.wifi) {
    const rede = texto(b.wifi.rede, 32, false);
    const senha = typeof b.wifi.senha === 'string' ? b.wifi.senha : null;
    if (senha === null || senha.length > 63) throw new ErroComando(MSG);
    b.wifi = { rede, senha };
  }
  if (b?.aceitarPedidos !== undefined) booleano(b.aceitarPedidos);
  if (b?.mostrarEsgotados !== undefined) booleano(b.mostrarEsgotados);
  if (b?.horario) {
    for (const d of Object.values(b.horario)) {
      if (d === undefined) continue;
      if (d.modo !== undefined && !['fechado', 'dia_todo', 'horario'].includes(d.modo)) throw new ErroComando(MSG);
      if (d.inicio !== undefined && !horaValida(d.inicio)) throw new ErroComando('Confira o horário (HH:MM)');
      if (d.fim !== undefined && !horaValida(d.fim)) throw new ErroComando('Confira o horário (HH:MM)');
    }
    if (Object.keys(b.horario).some((k) => !['0', '1', '2', '3', '4', '5', '6'].includes(k))) throw new ErroComando(MSG);
  }
  if (c.mesas?.aceitarPedidos !== undefined) booleano(c.mesas.aceitarPedidos);
  if (c.enderecoImpresso !== undefined) c.enderecoImpresso = texto(c.enderecoImpresso, 200);
  if (c.lojaOnlineLigada !== undefined) booleano(c.lojaOnlineLigada);
  if (c.online?.pedidoMinimoCentavos !== undefined) inteiro(c.online.pedidoMinimoCentavos);
  if (c.online?.mostrarEsgotados !== undefined) booleano(c.online.mostrarEsgotados);
  const e = c.online?.entrega;
  if (e) {
    if (e.modo !== undefined && e.modo !== 'faixa' && e.modo !== 'fixa_km') throw new ErroComando(MSG);
    for (const k of ['fixaCentavos', 'porKmCentavos'] as const) if (e[k] !== undefined) inteiro(e[k]);
    if (e.raioKm !== undefined && (typeof e.raioKm !== 'number' || !(e.raioKm > 0) || e.raioKm > 200)) throw new ErroComando(MSG);
    if (e.faixas !== undefined) {
      if (!Array.isArray(e.faixas) || e.faixas.some((f) => typeof f?.ateKm !== 'number' || !(f.ateKm > 0) || inteiro(f.taxaCentavos) < 0)) throw new ErroComando(MSG);
    }
    if (e.pino !== undefined && e.pino !== null) {
      const { lat, lng } = e.pino as { lat?: unknown; lng?: unknown };
      if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) throw new ErroComando(MSG);
    }
    for (const k of ['mostrarNaLojaOnline', 'taxaDefinida'] as const) if (e[k] !== undefined) booleano(e[k]);
  }
  return c;
}
