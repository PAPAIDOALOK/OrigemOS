import { useState, type FormEvent } from 'react';
import { Logo } from '@origem/ui';
import type { Central } from '../central';
import { msg } from '../formato';

/** E-mail e senha pelo Supabase Auth; quem não está em `donos` vê "Esta conta não é de dono". */
export function Entrar({ central, aviso, aoEntrar }: { central: Central; aviso?: string | null; aoEntrar: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(aviso ?? null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setOcupado(true);
    try {
      aoEntrar(await central.entrar(email, senha));
    } catch (x) {
      setErro(msg(x));
      setSenha('');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="entrada">
      <section className="lado-form">
        <div className="coluna">
          <Logo className="logo-compacto" />
          <h1>Central do dono</h1>
          <p className="lead">Entre com a conta de dono</p>
          <form className="formulario" onSubmit={enviar} noValidate>
            <label htmlFor="email">E-mail</label>
            <div className="controle">
              <input id="email" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <label htmlFor="senha">Senha</label>
            <div className="controle">
              <input id="senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </div>
            {erro && <p className="erro" role="alert">{erro}</p>}
            <button type="submit" className="enviar" disabled={ocupado || email.trim() === '' || senha === ''}>Entrar</button>
          </form>
        </div>
      </section>
    </div>
  );
}
