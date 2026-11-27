import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { importarExportSaipos, type Produto } from '@origem/core';

const dados = join(import.meta.dirname, '..', '..', '..', 'dados');

describe('cardápio real (dados/)', () => {
  it('reimportar a exportação Saipos sobre o cardápio semeado não ignora complementos nem muda nada', () => {
    const wb = XLSX.read(readFileSync(join(dados, 'saipos-codigos-de-integracao-2026-11-27.xlsx')));
    const aba = wb.Sheets[wb.SheetNames[0]!]!;
    const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, { defval: '', raw: false });
    const semeados = JSON.parse(readFileSync(join(dados, 'cardapio-origem.json'), 'utf8')) as Produto[];
    let n = 0;
    const r = importarExportSaipos(linhas, semeados, {
      lojaId: 'origem', aparelho: 'teste', agora: '2026-11-27T12:00:00.000Z', novoId: () => `n${++n}`,
    });
    expect(r.ignoradas.filter((i) => i.motivo === 'Complemento sem produto')).toEqual([]);
    expect(r.novos).toEqual([]);
    expect(r.atualizados).toEqual([]);
  });
});
