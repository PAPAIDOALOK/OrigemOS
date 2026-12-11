// Confere um código de barras EAN-8, UPC-A (12 dígitos) ou EAN-13: só dígitos e dígito verificador certo.
export function eanValido(codigo: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(codigo)) return false;
  const digitos = [...codigo].map(Number);
  const verificador = digitos.pop()!;
  // Da direita para a esquerda, sem o verificador, os pesos alternam 3 e 1.
  let soma = 0;
  digitos.reverse().forEach((d, i) => {
    soma += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (soma % 10)) % 10 === verificador;
}
