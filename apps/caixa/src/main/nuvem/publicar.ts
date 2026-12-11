// O cardápio que o caixa publica na nuvem (`cardapio_publicado.dados`): só o que o site do cliente precisa, nunca custo,
// estoque, Wi-Fi nem os tokens das mesas.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import {
  aberturaDoBalcao, FUSO_DA_LOJA, horaCurta, variaveisDoTema, type CardapioPublico, type DiaDaSemana, type EntregaConfig, type HorarioBalcao, type HorarioDoDia, type Modo,
  type VariaveisTema,
} from '@origem/core';
import { cardapioPublico, configDaMinhaLoja, temaDaLojaNoBanco, type SqlDriver } from '@origem/db';
import { arquivoDaFoto } from '../fotos';
import { arquivoDoLogo, tipoDoLogo } from '../marca';
import type { RemotoLoja } from './remoto';

/** O nome da loja no site (a loja ainda não tem cadastro com nome). */
export const NOME_DA_LOJA_ONLINE = 'Origem Porções';

/** O tema como o site pinta: as variáveis dos dois modos e os logos por URL pública. */
export interface TemaPublico {
  versao: string | null; versaoModo: string | null; modo: Modo | null;
  variaveis: { claro: VariaveisTema; escuro: VariaveisTema };
  logos: { claro: string | null; escuro: string | null };
  logoMenu: { claro: number; escuro: number };
  login: { mostrarLogo: boolean; mensagem: string };
}

/** O jsonb publicado (o formato que a 0009 lê: `precos`, `esgotados`, `pedidoMinimoCentavos`, `entrega`, `retirada`). */
export interface DadosPublicados {
  loja: { nome: string; endereco: string };
  cardapio: CardapioPublico;
  /** o preço de uma unidade de cada produto que se pode pedir, já com a promoção valendo agora (sem acréscimos) */
  precos: Record<string, number>;
  esgotados: string[];
  pedidoMinimoCentavos: number;
  entrega: EntregaConfig;
  /** a retirada vale sempre que a loja online está ligada */
  retirada: boolean;
  tema: TemaPublico | null;
  /** o horário da semana, para o topo do site ("Seg a Sex 18h às 02h · Sáb 24 horas") */
  horarioTexto: string;
  /** aberto: a hora em que o balcão fecha hoje ('HH:MM'; null no dia todo). Muda com a hora: a versão muda junto */
  fechaAs: string | null;
  /** fechado: quando abre ('hoje às 18:00', 'amanhã às 18:00', 'seg às 18:00'; null sem abertura na semana) */
  abreEm: string | null;
  /** a URL pública da foto de cada produto que tem foto */
  fotos: Record<string, string>;
}

const NOMES_DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const textoDoDia = (d: HorarioDoDia): string =>
  d.modo === 'fechado' ? 'fechado' : d.modo === 'dia_todo' ? '24 horas' : `${horaCurta(d.inicio)} às ${horaCurta(d.fim)}`;

/** O horário da semana em uma linha, juntando os dias seguidos iguais ("Seg a Sex 18h às 02h"). */
export function textoDoHorario(h: HorarioBalcao): string {
  const textos = ([0, 1, 2, 3, 4, 5, 6] as DiaDaSemana[]).map((d) => textoDoDia(h[d]));
  if (textos.every((t) => t === textos[0])) return `Todos os dias, ${textos[0]}`;
  const grupos: { de: number; ate: number; texto: string }[] = [];
  textos.forEach((texto, dia) => {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.texto === texto) ultimo.ate = dia;
    else grupos.push({ de: dia, ate: dia, texto });
  });
  return grupos.map((g) => `${NOMES_DIAS[g.de]}${g.ate > g.de ? ` a ${NOMES_DIAS[g.ate]}` : ''} ${g.texto}`).join(' · ');
}

const produtosDoCardapio = (c: CardapioPublico) => c.departamentos.flatMap((d) => d.categorias.flatMap((x) => x.produtos));

/** Os produtos do cardápio (os à venda e as partes dos combos) que têm foto. */
export function produtosComFoto(c: CardapioPublico): string[] {
  return [...new Set([...produtosDoCardapio(c), ...c.componentes].filter((p) => p.temFoto).map((p) => p.id))];
}

/** Monta o jsonb do cardápio online, sem as URLs das fotos e dos logos (quem envia os arquivos preenche). */
export function montarPublicacao(db: SqlDriver, lojaId: string, agora: string): DadosPublicados {
  const config = configDaMinhaLoja(db, lojaId);
  const cardapio = cardapioPublico(db, lojaId, 'online', agora);
  const precos: Record<string, number> = {};
  for (const p of produtosDoCardapio(cardapio)) precos[p.id] = p.promocao?.precoCentavos ?? p.precoCentavos;
  const esgotados = [...new Set([...produtosDoCardapio(cardapio), ...cardapio.componentes].filter((p) => p.esgotado).map((p) => p.id))].sort();
  const t = temaDaLojaNoBanco(db, lojaId);
  return {
    loja: { nome: NOME_DA_LOJA_ONLINE, endereco: config.online.enderecoRetirada },
    cardapio, precos, esgotados,
    pedidoMinimoCentavos: config.online.pedidoMinimoCentavos,
    entrega: config.online.entrega,
    retirada: config.lojaOnlineLigada,
    tema: {
      versao: t.versao, versaoModo: t.versaoModo, modo: t.modo,
      variaveis: { claro: variaveisDoTema(t, 'claro'), escuro: variaveisDoTema(t, 'escuro') },
      logos: { claro: null, escuro: null }, logoMenu: t.logoMenu, login: t.login,
    },
    horarioTexto: textoDoHorario(config.balcao.horario),
    ...aberturaDoBalcao(config.balcao.horario, agora, FUSO_DA_LOJA),
    fotos: {},
  };
}

/** A versão do publicado: o resumo do conteúdo (muda quando qualquer coisa muda). */
export const versaoDe = (dados: DadosPublicados): string => createHash('sha256').update(JSON.stringify(dados)).digest('hex').slice(0, 16);

/** O hash de cada arquivo, lido de novo só quando o arquivo muda (data ou tamanho). */
export type CacheDeHash = Map<string, { mtimeMs: number; size: number; hash: string }>;

function lerComHash(arquivo: string, cache: CacheDeHash): { bytes: () => Buffer; hash: string } {
  const s = statSync(arquivo);
  const ja = cache.get(arquivo);
  if (ja && ja.mtimeMs === s.mtimeMs && ja.size === s.size) return { bytes: () => readFileSync(arquivo), hash: ja.hash };
  const bytes = readFileSync(arquivo);
  const hash = createHash('sha256').update(bytes).digest('hex');
  cache.set(arquivo, { mtimeMs: s.mtimeMs, size: s.size, hash });
  return { bytes: () => bytes, hash };
}

/**
 * Publica o cardápio: envia as fotos dos produtos (`<produtoId>.jpg`) e os logos que mudaram, põe as URLs públicas no
 * jsonb e grava. `enviadas` lembra o hash já enviado de cada arquivo: o que não mudou não sobe de novo. Com a mesma
 * versão de `ultimaVersao` (nada mudou), não grava. Devolve a versão.
 */
export async function publicarCardapio(
  r: RemotoLoja, db: SqlDriver, lojaId: string, agora: string,
  o: {
    pastaFotos?: string; pastaMarca?: string; hashes: CacheDeHash; enviadas: Map<string, { hash: string; url: string }>;
    ultimaVersao?: string | null;
  },
): Promise<string> {
  const dados = montarPublicacao(db, lojaId, agora);
  const enviar = async (nome: string, arquivo: string, tipo: 'image/jpeg' | 'image/png'): Promise<string> => {
    const { bytes, hash } = lerComHash(arquivo, o.hashes);
    const ja = o.enviadas.get(nome);
    if (ja?.hash === hash) return ja.url;
    const url = await r.enviarFoto(nome, bytes(), hash, tipo);
    o.enviadas.set(nome, { hash, url });
    return url;
  };
  if (o.pastaFotos !== undefined) {
    for (const id of produtosComFoto(dados.cardapio)) {
      const arquivo = arquivoDaFoto(o.pastaFotos, id);
      if (arquivo) dados.fotos[id] = await enviar(id, arquivo, 'image/jpeg');
    }
  }
  if (o.pastaMarca !== undefined && dados.tema) {
    const t = temaDaLojaNoBanco(db, lojaId);
    for (const lado of ['claro', 'escuro'] as const) {
      const arquivo = arquivoDoLogo(o.pastaMarca, t.logos[lado]);
      if (arquivo) dados.tema.logos[lado] = await enviar(`logo-${lado}`, arquivo, tipoDoLogo(arquivo) === 'image/png' ? 'image/png' : 'image/jpeg');
    }
  }
  const versao = versaoDe(dados);
  if (versao !== o.ultimaVersao) await r.publicar(lojaId, versao, dados);
  return versao;
}
