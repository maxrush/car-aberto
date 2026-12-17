import { formatarBytes } from "@/lib/explorar";
import { manifest } from "@/lib/fonte";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ erro?: string; cod?: string }> }) {
  const { erro, cod } = await searchParams;
  const t0 = performance.now();
  let base: { versao: string; imoveis: number; comGeometria: number; ufs: string[]; csv: number; parquet: number } | null = null;
  try {
    const m = await manifest();
    base = {
      versao: m.versao, imoveis: m.contagens.imoveis_atributos, comGeometria: m.contagens.imoveis_com_geometria,
      ufs: m.contagens.ufs_com_geometria, csv: m.fontes.temas_ambientais_csv.bytes,
      parquet: (m.arquivos as { bytes: number }[]).reduce((a, x) => a + x.bytes, 0),
    };
  } catch { /* sem manifesto: a busca segue funcionando, só não mostra os números */ }
  const ms = Math.round(performance.now() - t0);
  return (
    <>
      <h1>Consulte um imóvel do CAR pelo código</h1>
      <p>Camada leve sobre os dados públicos do Cadastro Ambiental Rural: ficha do imóvel, filtros e exportação sem baixar a base inteira.</p>
      <form className="busca" action="/buscar" method="get">
        <input name="cod" defaultValue={cod ?? ""} placeholder="DF-5300108-0000AE7221F4458582BE077E36495213" aria-label="Código do imóvel no CAR" autoFocus />
        <button type="submit">Buscar</button>
      </form>
      <p className="dica">
        Formato <span className="mono">UF-IBGE-HASH</span>. Aceita minúsculas, sem hífens, e o hash sem os zeros à esquerda.
      </p>
      {erro && <div className="erro" role="alert">{erro}</div>}
      {base && (
        <p className="medidas">
          Versão {base.versao}: {base.imoveis.toLocaleString("pt-BR")} imóveis ({base.comGeometria.toLocaleString("pt-BR")} com geometria, em {base.ufs.map((u) => u.toUpperCase()).join(", ")}).
          CSV da fonte: {formatarBytes(base.csv)}; publicado aqui em Parquet: {formatarBytes(base.parquet)}, lido só nos trechos necessários. Números lidos em {ms} ms.
        </p>
      )}
    </>
  );
}
