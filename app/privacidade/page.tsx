import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';

export const metadata = { title: 'Política de privacidade' };
export const dynamic = 'force-static';

// Encarregado pelo tratamento de dados pessoais (LGPD, art. 41). Preencher antes de publicar.
const ENCARREGADO = { nome: 'Rogério Moreira', contato: '[PREENCHER]' };
const ATUALIZADA_EM = 'dezembro de 2026';

export default function PrivacidadePage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 md:py-16">
      <Link href="/" className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted hover:text-zinc-200">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar ao site
      </Link>
      <Logo className="mb-6" />
      <h1 className="text-2xl font-semibold tracking-tight">Política de privacidade</h1>
      <p className="mt-1 text-sm text-muted">Atualizada em {ATUALIZADA_EM}.</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-300">
        <section>
          <h2 className="mb-2 text-base font-semibold text-zinc-100">Quem somos</h2>
          <p>
            Esta política vale para as plaquinhas NFC/QR Code e para o painel que controla para onde cada plaquinha
            leva. Ela explica quais dados pessoais tratamos, para quê e por quanto tempo, conforme a Lei Geral de
            Proteção de Dados (Lei 13.709/2018).
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-zinc-100">Quem compra a plaquinha (cliente)</h2>
          <p>
            Guardamos o nome do estabelecimento, o nome do responsável, o WhatsApp e eventuais observações da venda.
            Usamos esses dados só para configurar a plaquinha, trocar o destino quando o cliente pedir e prestar
            suporte. Base legal: execução de contrato (art. 7º, V). Os dados ficam enquanto a plaquinha estiver ativa
            e são apagados a pedido, salvo o que a lei obrigar a manter.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-zinc-100">Quem lê a plaquinha (visitante)</h2>
          <p>
            Ao ler a plaquinha, a pessoa é levada ao destino escolhido pelo estabelecimento (avaliação no Google,
            WhatsApp, Instagram ou site). Não pedimos cadastro, não usamos cookies nesse caminho e não guardamos o
            endereço IP. Registramos apenas a data e a hora da leitura, o tipo de aparelho (celular ou computador) e
            um código embaralhado do IP que muda todo dia e não permite identificar a pessoa; ele serve só para não
            contar a mesma leitura várias vezes. Base legal: legítimo interesse (art. 7º, IX), para mostrar ao
            estabelecimento quantas leituras a plaquinha teve. Esses registros são apagados após 24 meses.
          </p>
          <p className="mt-2">
            Depois do redirecionamento, vale a política de privacidade do site de destino (Google, Meta etc.).
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-zinc-100">Onde os dados ficam</h2>
          <p>
            Os dados ficam em banco de dados do Supabase e o site é hospedado na Vercel, com conexão criptografada
            (HTTPS). O acesso ao painel é restrito aos administradores, com senha e verificação em duas etapas. Não
            vendemos nem compartilhamos dados pessoais para publicidade.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-zinc-100">Seus direitos</h2>
          <p>
            Você pode pedir confirmação de que tratamos seus dados, acesso, correção, exclusão, informação sobre
            compartilhamento e revogação do consentimento, quando ele for a base do tratamento (art. 18). Também pode
            reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-zinc-100">Encarregado (contato)</h2>
          <p>
            Encarregado pelo tratamento de dados: <strong className="text-zinc-100">{ENCARREGADO.nome}</strong>
            <br />
            Contato: <strong className="text-zinc-100">{ENCARREGADO.contato}</strong>
          </p>
          <p className="mt-2">Respondemos aos pedidos em até 15 dias.</p>
        </section>
      </div>
    </main>
  );
}
