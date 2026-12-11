import { XMLParser } from 'fast-xml-parser';
import { normalizarTelefone, type Endereco } from './cliente';

export interface ItemNota {
  numero: number;
  codigo: string;
  /** cEAN com dígito válido (8/12/13/14); 'SEM GTIN' ou inválido → null. */
  ean: string | null;
  descricao: string;
  unidade: string;
  quantidade: number;
  custoCentavos: number;
}

export interface EmitenteNota {
  /** CNPJ do emitente (14 dígitos); nota de produtor rural traz o CPF (11 dígitos) aqui; vazio se a nota não traz documento. */
  cnpj: string;
  nome: string;
  fantasia: string | null;
  telefone: string;
  endereco: Endereco | null;
}

export interface NotaLida {
  chave: string;
  numero: string;
  serie: string;
  emitidaEm: string;
  emitente: EmitenteNota;
  destinatarioCnpj: string | null;
  itens: ItemNota[];
  totalCentavos: number;
  duplicatas: { numero: string; vencimento: string; valorCentavos: number }[];
}

const ERRO = 'Este arquivo não é uma NF-e';

type No = Record<string, unknown>;

/** Dígito verificador GS1 (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function eanValido(codigo: string): boolean {
  if (!/^\d+$/.test(codigo) || ![8, 12, 13, 14].includes(codigo.length)) return false;
  const d = codigo.split('').map(Number);
  const dv = d.pop()!;
  let soma = 0;
  for (let i = 0; i < d.length; i++) {
    const posDireita = d.length - i; // 1 = dígito mais perto do verificador
    soma += d[i]! * (posDireita % 2 === 1 ? 3 : 1);
  }
  return (10 - (soma % 10)) % 10 === dv;
}

/**
 * O código de barras para comparar: sem espaços e sem os zeros da frente. Um UPC-A de 12 dígitos e o mesmo código
 * escrito como EAN-13 com 0 na frente (ou como GTIN-14) viram o mesmo texto.
 */
export function gtinNormal(codigo: string): string {
  return codigo.trim().replace(/^0+/, '');
}

/** Os dois códigos são o mesmo GTIN? Só números comparam sem os zeros da frente; outro texto compara como está. */
export function mesmoGtin(a: string, b: string): boolean {
  const x = a.trim();
  const y = b.trim();
  if (!/^\d+$/.test(x) || !/^\d+$/.test(y)) return x === y;
  return gtinNormal(x) === gtinNormal(y);
}

const lista = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const obj = (v: unknown): No | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as No) : undefined);
const texto = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/** "450.00" → 45000, lendo o texto (sem multiplicar float). */
function centavos(v: unknown): number {
  const s = texto(v);
  if (!s) return 0;
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return 0;
  const frac = (m[3] ?? '').padEnd(2, '0');
  const inteiro = Number(m[2] || '0') * 100 + Number(frac.slice(0, 2));
  const arredonda = frac.length > 2 && Number(frac[2]) >= 5 ? 1 : 0;
  return (m[1] ? -1 : 1) * (inteiro + arredonda);
}

/** Primeira ocorrência da tag em qualquer nível abaixo do nó (ex.: vIPI dentro de IPITrib). */
function achar(no: unknown, tag: string): unknown {
  const o = obj(no);
  if (!o) return undefined;
  if (tag in o) return o[tag];
  for (const filho of Object.values(o)) {
    const r = achar(filho, tag);
    if (r !== undefined) return r;
  }
  return undefined;
}

function endereco(e: No | undefined): Endereco | null {
  if (!e) return null;
  return {
    cep: texto(e.CEP),
    rua: texto(e.xLgr),
    numero: texto(e.nro),
    complemento: texto(e.xCpl),
    bairro: texto(e.xBairro),
    cidade: texto(e.xMun),
    uf: texto(e.UF),
    referencia: '',
  };
}

export function lerNfe(xml: string): NotaLida {
  let raiz: No | undefined;
  try {
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false });
    raiz = obj(parser.parse(xml));
  } catch {
    throw new Error(ERRO);
  }
  const proc = obj(raiz?.nfeProc);
  const nfe = obj(proc?.NFe) ?? obj(raiz?.NFe);
  const inf = obj(nfe?.infNFe);
  if (!inf) throw new Error(ERRO);

  const chaveProt = texto(obj(obj(proc?.protNFe)?.infProt)?.chNFe);
  const chave = chaveProt || texto(inf['@_Id']).replace(/^NFe/, '');
  if (!/^\d{44}$/.test(chave)) throw new Error(ERRO);

  const ide = obj(inf.ide) ?? {};
  const emit = obj(inf.emit) ?? {};
  const dest = obj(inf.dest);
  const total = obj(obj(inf.total)?.ICMSTot) ?? {};
  const totalCentavos = centavos(total.vNF);

  const dets = lista(inf.det).map((d) => obj(d) ?? {});
  const bases = dets.map((d) => {
    const p = obj(d.prod) ?? {};
    return (
      centavos(p.vProd) - centavos(p.vDesc) + centavos(p.vFrete) + centavos(p.vSeg) + centavos(p.vOutro) +
      centavos(achar(d.imposto, 'vIPI')) + centavos(achar(d.imposto, 'vICMSST'))
    );
  });
  const vProds = dets.map((d) => centavos(obj(d.prod)?.vProd));
  const somaVProd = vProds.reduce((s, v) => s + v, 0);
  const resto = totalCentavos - bases.reduce((s, v) => s + v, 0);

  // Rateio do que não está nas linhas (frete do total etc.) proporcional ao vProd; última linha fecha o total.
  let distribuido = 0;
  const itens: ItemNota[] = dets.map((d, i) => {
    const p = obj(d.prod) ?? {};
    let parte: number;
    if (i === dets.length - 1) parte = resto - distribuido;
    else parte = somaVProd > 0 ? Math.round((resto * vProds[i]!) / somaVProd) : 0;
    distribuido += parte;
    const cean = texto(p.cEAN);
    return {
      numero: Number(texto(d['@_nItem'])) || i + 1,
      codigo: texto(p.cProd),
      ean: eanValido(cean) ? cean : null,
      descricao: texto(p.xProd),
      unidade: texto(p.uCom),
      quantidade: Number(texto(p.qCom)) || 0,
      custoCentavos: bases[i]! + parte,
    };
  });

  const duplicatas = lista(obj(inf.cobr)?.dup).map((x) => {
    const dup = obj(x) ?? {};
    return { numero: texto(dup.nDup), vencimento: texto(dup.dVenc), valorCentavos: centavos(dup.vDup) };
  });

  return {
    chave,
    numero: texto(ide.nNF),
    serie: texto(ide.serie),
    emitidaEm: texto(ide.dhEmi),
    emitente: {
      cnpj: texto(emit.CNPJ) || texto(emit.CPF),
      nome: texto(emit.xNome),
      fantasia: texto(emit.xFant) || null,
      telefone: normalizarTelefone(texto(obj(emit.enderEmit)?.fone)),
      endereco: endereco(obj(emit.enderEmit)),
    },
    destinatarioCnpj: texto(dest?.CNPJ) || null,
    itens,
    totalCentavos,
    duplicatas,
  };
}
