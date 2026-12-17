// O pacote jsdom não traz tipos; só o pedaço usado em test/dom-no-node.ts.
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string, opcoes?: { url?: string; pretendToBeVisual?: boolean });
    readonly window: Window & typeof globalThis;
  }
}
