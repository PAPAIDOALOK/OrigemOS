/** CSV dos Exportar (Produtos do Estoque, Relatórios): separado por ";" e com vírgula decimal, como o Excel em português abre. */

/** centavos → "12,50" (sem "R$") */
export const valorCsv = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

/** o campo entre aspas quando tem ";", aspas ou quebra de linha */
export const campoCsv = (t: string): string => (/[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

/** As linhas (a primeira é o cabeçalho) em CSV: campos escapados, ";" entre eles e CRLF entre as linhas. */
export const montarCsv = (linhas: readonly (readonly string[])[]): string => linhas.map((l) => l.map(campoCsv).join(';')).join('\r\n');

/** Baixa um texto como CSV por um link no documento. `bom: false` tira a marca do UTF-8 (para programas que não a leem). */
export function baixarArquivo(nome: string, texto: string, { bom = true }: { bom?: boolean } = {}): void {
  const url = URL.createObjectURL(new Blob(bom ? ['﻿', texto] : [texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a); // fora do documento, alguns navegadores ignoram o clique
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // revogar na hora pode cortar o download
}
