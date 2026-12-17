export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ erro?: string; cod?: string }> }) {
  const { erro, cod } = await searchParams;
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
    </>
  );
}
