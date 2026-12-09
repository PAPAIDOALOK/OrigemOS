// O cartaz do balcão e a folha de QRs das mesas (Minha loja › Balcão): o HTML (funções puras) que o main imprime em PDF A4
// (`relatorioPdf.ts`, janela escondida sem scripts) ou fotografa em PNG. Papel branco, paleta do Origem em variáveis.

const escapar = (t: string): string =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * O texto do QR do Wi-Fi (`WIFI:T:WPA;S:<rede>;P:<senha>;;`). A rede e a senha escapam `\`, `;`, `,`, `:` e `"` com uma
 * barra invertida (o `\` primeiro, para não escapar duas vezes).
 */
export function textoWifi(rede: string, senha: string): string {
  const esc = (t: string): string => t.replace(/[\\;,:"]/g, (c) => `\\${c}`);
  return `WIFI:T:WPA;S:${esc(rede)};P:${esc(senha)};;`;
}

/** A marca do Origem, só com variáveis do tema do papel. */
const LOGO = '<svg class="logo" viewBox="0 0 220 64" role="img" aria-label="Origem"><circle cx="32" cy="32" r="27" class="logo-marca"/>'
  + '<circle cx="32" cy="32" r="12" fill="none" stroke-width="6" class="logo-furo"/>'
  + '<text x="68" y="44"><tspan class="logo-escuro">orig</tspan><tspan class="logo-cor">em</tspan></text></svg>';

const BASE = `
:root { --papel: #ffffff; --texto: #0a0a0a; --apagado: #555555; --borda: #d9d9d9; --cor: #ffc400; --cor-texto: #0a0a0a; --vermelho: #e3262f; }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--papel); color: var(--texto); font: 16px/1.4 'Montserrat', 'Inter', 'Segoe UI', Arial, sans-serif; }
.logo { width: 220px; height: 64px; }
.logo text { font: 800 54px 'Montserrat', 'Inter', Arial, sans-serif; letter-spacing: -2px; }
.logo-marca { fill: var(--cor); }
.logo-furo { stroke: var(--cor-texto); }
.logo-escuro { fill: var(--texto); }
.logo-cor { fill: var(--vermelho); }
img.qr { display: block; image-rendering: pixelated; }
`;

export interface DadosCartaz {
  titulo: string; subtitulo: string;
  /** o QR do cardápio do balcão (data URL) */
  qrBalcao: string;
  /** o QR do Wi-Fi (data URL) e o nome da rede; sem eles o cartaz sai só com o QR do cardápio */
  qrWifi: string | null; rede: string | null;
}

/** O cartaz A4: a logo, o título, os dois QRs (Wi-Fi e cardápio; só o do cardápio sem Wi-Fi) e o subtítulo. */
export function htmlCartaz(d: DadosCartaz): string {
  const bloco = (rotulo: string, qr: string, nota: string): string =>
    `<div class="qr-bloco"><p class="qr-rotulo">${escapar(rotulo)}</p><img class="qr" src="${qr}" alt="${escapar(rotulo)}">${nota ? `<p class="qr-nota">${escapar(nota)}</p>` : ''}</div>`;
  const doisQrs = d.qrWifi !== null;
  const qrs = (doisQrs ? bloco('1. Conecte no Wi-Fi', d.qrWifi!, d.rede ?? '') : '')
    + bloco(doisQrs ? '2. Peça aqui' : 'Peça aqui', d.qrBalcao, '');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cartaz do balcão</title><style>${BASE}
.folha { width: 210mm; height: 297mm; padding: 18mm 14mm; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; overflow: hidden; }
.folha .logo { width: 300px; height: 87px; }
h1 { margin: 0; font-size: 44px; line-height: 1.1; font-weight: 800; max-width: 170mm; }
.qrs { display: flex; justify-content: center; gap: 14mm; }
.qr-bloco { display: flex; flex-direction: column; align-items: center; gap: 4mm; padding: 8mm; border: 3px solid var(--cor); border-radius: 8mm; }
.qr-rotulo { margin: 0; font-size: 22px; font-weight: 800; }
.qr-nota { margin: 0; color: var(--apagado); font-size: 15px; max-width: 70mm; overflow-wrap: anywhere; }
img.qr { width: ${doisQrs ? '70mm' : '110mm'}; height: ${doisQrs ? '70mm' : '110mm'}; }
.sub { margin: 0; font-size: 30px; font-weight: 700; max-width: 170mm; }
.faixa { width: 100%; height: 6mm; background: var(--cor); border-radius: 3mm; }
</style></head><body><main class="folha">${LOGO}<h1>${escapar(d.titulo)}</h1><div class="qrs">${qrs}</div><p class="sub">${escapar(d.subtitulo)}</p><div class="faixa"></div></main></body></html>`;
}

export interface MesaParaImprimir { nome: string; qrDataUrl: string }
export const QRS_POR_FOLHA = 6;

/** Os QRs das mesas em A4, 6 por folha (2 colunas por 3 linhas): "Mesa N" e "Aponte a câmera e peça". */
export function htmlQrsMesas(mesas: readonly MesaParaImprimir[]): string {
  const folhas: MesaParaImprimir[][] = [];
  for (let i = 0; i < mesas.length; i += QRS_POR_FOLHA) folhas.push(mesas.slice(i, i + QRS_POR_FOLHA));
  const celula = (m: MesaParaImprimir): string =>
    `<div class="mesa"><p class="mesa-nome">${escapar(m.nome)}</p><img class="qr" src="${m.qrDataUrl}" alt="${escapar(m.nome)}"><p class="mesa-nota">Aponte a câmera e peça</p></div>`;
  const corpo = folhas.map((f) => `<section class="folha">${f.map(celula).join('')}</section>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>QRs das mesas</title><style>${BASE}
.folha { width: 210mm; height: 297mm; padding: 10mm; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, 1fr); gap: 6mm; page-break-after: always; overflow: hidden; }
.folha:last-child { page-break-after: auto; }
.mesa { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3mm; border: 2px solid var(--borda); border-radius: 5mm; text-align: center; }
.mesa-nome { margin: 0; font-size: 28px; font-weight: 800; }
.mesa-nota { margin: 0; color: var(--apagado); font-size: 16px; font-weight: 600; }
img.qr { width: 56mm; height: 56mm; }
</style></head><body>${corpo}</body></html>`;
}

export const nomeDoPdfCartaz = 'Cartaz do balcão.pdf';
export const nomeDoPngCartaz = 'Cartaz do balcão.png';
export const nomeDoPdfQrsMesas = 'QRs das mesas.pdf';
