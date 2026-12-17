import { obterImovel } from "@/lib/handlers";
import { notFound } from "next/navigation";
import { ErroApi } from "@/lib/http";

export const dynamic = "force-dynamic";

// S3.1: ficha mínima. A S3.2 completa com temas, condição explicada, indicadores e o link oficial.
export default async function Ficha({ params }: { params: Promise<{ cod: string }> }) {
  const { cod } = await params;
  try {
    const f = await obterImovel(cod);
    return (
      <>
        <h1>{f.municipio} / {f.uf}</h1>
        <p className="mono">{f.cod_car_norm}</p>
        <p>Condição: {f.condicao_norm}. Área: {f.area_ha} ha (presumido).</p>
        <p><a href="/">Nova busca</a></p>
      </>
    );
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
