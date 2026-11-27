// Uso: pnpm tsx scripts/importar-saipos.ts <arquivo.xlsx> <saida.json> <lojaId>
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as XLSX from 'xlsx';

XLSX.set_fs(fs);
import { importarExportSaipos } from '../packages/core/src/importar';

const [arquivo, saida, lojaId] = process.argv.slice(2);
if (!arquivo || !saida || !lojaId) {
  console.error('Uso: pnpm tsx scripts/importar-saipos.ts <arquivo.xlsx> <saida.json> <lojaId>');
  process.exit(1);
}

const wb = XLSX.readFile(arquivo);
const nomeAba = wb.SheetNames[0];
const aba = nomeAba ? wb.Sheets[nomeAba] : undefined;
if (!aba) { console.error('Planilha sem abas'); process.exit(1); }
const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, { defval: '', raw: false });

const r = importarExportSaipos(linhas, [], {
  lojaId, aparelho: 'importador', agora: new Date().toISOString(), novoId: () => randomUUID(),
});
fs.writeFileSync(saida, JSON.stringify(r.novos, null, 2) + '\n', 'utf8');

const pesaveis = linhas
  .filter((l) => String(l['Pesável'] ?? '').trim().toLowerCase() === 'sim')
  .map((l) => `${String(l['Descrição'] ?? '').trim()} (${String(l['Tipo'] ?? '').trim()})`);

console.log(`Linhas de dados: ${linhas.length}`);
console.log(`Produtos: ${r.resumo.produtos}`);
console.log(`Categorias: ${r.resumo.categorias}`);
console.log(`Grupos: ${r.resumo.grupos}`);
console.log(`Opções: ${r.resumo.opcoes}`);
console.log(`Ignoradas: ${r.ignoradas.length}`);
for (const i of r.ignoradas) console.log(`  linha ${i.linha}: ${i.motivo}`);
console.log(`Pesáveis (revisar): ${pesaveis.length}`);
for (const p of pesaveis) console.log(`  ${p}`);
if (linhas.length === 1000) {
  console.log('AVISO: a planilha tem exatamente 1000 linhas de dados; a Saipos pode ter cortado a exportação em 1000 linhas.');
}
console.log(`Gravado em ${saida}`);
