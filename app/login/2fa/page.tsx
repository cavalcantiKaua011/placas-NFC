import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { obterSessao } from '@/lib/auth';
import { destinoSeguro } from '@/lib/destino-login';
import { Logo } from '@/components/ui/Logo';
import { sair } from '@/app/painel/actions';
import { CadastrarTotp, VerificarTotp } from './Totp';

export const metadata = { title: 'Verificação em duas etapas', robots: { index: false } };
export const dynamic = 'force-dynamic';

/**
 * Segundo fator do painel (TOTP). A pessoa chega aqui já com a senha certa (sessão aal1):
 * - se já cadastrou o app autenticador, digita o código;
 * - se ainda não, cadastra agora (QR Code). Sem isso o painel não abre.
 */
export default async function DoisFatoresPage(props: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await props.searchParams;
  const destino = destinoSeguro(next);
  const sessao = await obterSessao();

  if (sessao.estado === 'anonimo' || sessao.estado === 'sem-config') redirect('/login');
  if (sessao.estado === 'admin' || sessao.estado === 'proibido') redirect(destino);

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10">
      <div className="relative w-full max-w-sm">
        <Logo className="mb-6" />
        <div className="card p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden />
            <h1 className="text-lg font-semibold tracking-tight">
              {sessao.estado === 'mfa-cadastrar' ? 'Ative a verificação em duas etapas' : 'Verificação em duas etapas'}
            </h1>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {sessao.estado === 'mfa-cadastrar' ? (
              <>
                O painel controla o destino de todas as plaquinhas, por isso exige um código do celular além da senha.
                Conta: <span className="text-zinc-200">{sessao.email}</span>.
              </>
            ) : (
              <>
                Digite o código do aplicativo autenticador da conta <span className="text-zinc-200">{sessao.email}</span>.
              </>
            )}
          </p>
          {sessao.estado === 'mfa-cadastrar' ? (
            <CadastrarTotp destino={destino} />
          ) : (
            <VerificarTotp fatorId={sessao.fatorId} destino={destino} />
          )}
          <form action={sair} className="mt-4">
            <button type="submit" className="btn-secondary h-9 w-full">Sair</button>
          </form>
        </div>
      </div>
    </main>
  );
}
