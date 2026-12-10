import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { temaPadrao, variaveisDoTema } from '@origem/core';

const css = readFileSync(new URL('../src/estilo.css', import.meta.url), 'utf8');

describe('estilo do garçom', () => {
  it('usa as variáveis do tema: sem o verde e o vermelho fixos de antes', () => {
    expect(css).not.toContain('#1f6f3f');
    expect(css).not.toContain('#a00');
    expect(css).toContain("[data-theme='dark']");
  });

  it('as 4 cores de status do mapa continuam as mesmas', () => {
    for (const cor of ['#2e7d32', '#1565c0', '#ef6c00', '#b71c1c']) expect(css).toContain(`--status: ${cor}`);
  });

  it('os padrões do :root e do [data-theme=dark] são os da paleta Origem', () => {
    const bloco = (seletor: string): Record<string, string> => {
      const m = css.match(new RegExp(`${seletor.replace(/[[\]'.]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
      expect(m, seletor).not.toBeNull();
      return Object.fromEntries([...m![1]!.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1]!, x[2]!.trim()]));
    };
    for (const [seletor, modo] of [[':root', 'claro'], [":root[data-theme='dark']", 'escuro']] as const) {
      const no_css = bloco(seletor);
      const esperado = variaveisDoTema(temaPadrao(), modo);
      expect(Object.keys(no_css).length).toBeGreaterThan(15);
      for (const [nome, valor] of Object.entries(no_css)) expect(esperado[nome as `--${string}`], `${modo} ${nome}`).toBe(valor);
    }
  });
});
