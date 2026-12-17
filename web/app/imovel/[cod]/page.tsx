import { obterImovel } from "@/lib/handlers";
import { notFound } from "next/navigation";
import { ErroApi } from "@/lib/http";
import { FichaView } from "./ficha";

export const dynamic = "force-dynamic";


export default async function Ficha({ params }: { params: Promise<{ cod: string }> }) {
  const { cod } = await params;
  try {
    const f = await obterImovel(cod);
    return <FichaView f={f} />;
  } catch (e) {
    if (!(e instanceof ErroApi)) throw e;
    if (e.status === 404) notFound();
    return (
      <>
        <h1>Código inválido</h1>
        <div className="erro" role="alert">{e.message} {e.detalhe}</div>
        <p><a href="/">Voltar à busca</a></p>
      </>
    );
  }
}
