// Gera o par de chaves Ed25519 que assina as licenças do Origem.
// Uso: pnpm central:chaves   (rode uma vez; guarde a chave privada em lugar seguro)
import { generateKeyPairSync } from 'node:crypto';

/** As chaves "cruas" de 32 bytes, em base64 comum. */
export function gerarChaves(): { publica: string; privada: string; privadaJwk: string } {
  const par = generateKeyPairSync('ed25519');
  const pub = par.publicKey.export({ format: 'jwk' });
  const priv = par.privateKey.export({ format: 'jwk' });
  const base64 = (b64url: string | undefined): string => Buffer.from(b64url ?? '', 'base64url').toString('base64');
  const privadaJwk = JSON.stringify({ kty: 'OKP', crv: 'Ed25519', d: priv.d, x: priv.x });
  return { publica: base64(pub.x), privada: base64(priv.d), privadaJwk };
}

// só imprime quando é rodado direto (e não quando importado por um teste)
if (process.argv[1] && /chaves\.[cm]?[jt]s$/.test(process.argv[1])) {
  const { publica, privada, privadaJwk } = gerarChaves();
  console.log(`
Par de chaves das licenças do Origem (Ed25519, 32 bytes em base64)

CHAVE PÚBLICA (vai dentro do programa)
${publica}

CHAVE PRIVADA (secreta: só a central pode ter)
${privada}

A mesma chave privada em formato JWK (é este que você cola no segredo da central)
${privadaJwk}

O que fazer agora
1. Chave pública: cole no programa, na constante de apps/caixa/src/main/central.ts
   (ou, para testar, no campo "chavePublica" do arquivo central.json da pasta de dados do caixa).
2. Chave privada: abra o painel do Supabase da central, em Edge Functions > Secrets, e crie o segredo
   LICENCA_CHAVE_PRIVADA com o JWK acima. Cole direto no painel: não digite em comando de terminal,
   para a chave não ficar no histórico do shell.
3. Não coloque a chave privada em arquivo do projeto, no GitHub, em mensagem ou em print.
   Guarde uma cópia no seu gerenciador de senhas: sem ela não dá para emitir licenças novas.
4. Se perder ou vazar a chave privada, é preciso gerar outro par e lançar uma versão nova do programa.
`);
}
