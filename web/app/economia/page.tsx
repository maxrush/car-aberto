import { ErroApi } from "@/lib/http";
import { COD_EXEMPLO, MUN_EXEMPLO, medirEconomia, type Economia } from "@/lib/economia";
import { formatarBytes } from "@/lib/explorar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Economia de dados | CAR Aberto" };

type Q = Record<string, string | undefined>;
const x = (f: number) => `${f.toLocaleString("pt-BR", { maximumSignificantDigits: 3 })}×`;

export default async function Economia({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  let e: Economia | null = null;
  let erro: string | null = null;
  const t0 = performance.now();
  try {
    e = await medirEconomia({ cod: q.cod, uf: q.uf, mun: q.mun });
  } catch (err) {
    if (err instanceof ErroApi) erro = `${err.message} ${err.detalhe ?? ""}`;
    else throw err;
  }
  const ms = Math.round(performance.now() - t0);

  return (
    <>
      <h1>Economia de dados</h1>
      <p>
        Quanto a API entrega para responder a uma pergunta, comparado ao que seria preciso baixar da fonte oficial para chegar à mesma resposta.
        {e ? <> A base completa em CSV tem <strong>{formatarBytes(e.csv_nacional_bytes)}</strong>.</> : null}
      </p>
      <div className="aviso" role="note">
        Isto <strong>não é um contador do uso do site</strong>: não há banco de dados, e portanto não há como somar acessos. Cada linha abaixo é uma operação-modelo,
        medida agora (&ldquo;ao vivo&rdquo;) ou registrada de uma medição anterior (&ldquo;registrada&rdquo;). A comparação mostra o que a API poupa de quem só precisa de um recorte.
      </div>

      <form method="get" action="/economia" className="filtros">
        <label>Código do imóvel
          <input name="cod" defaultValue={q.cod ?? ""} placeholder={COD_EXEMPLO} />
        </label>
        <label>UF do município
          <input name="uf" defaultValue={q.uf ?? ""} placeholder={MUN_EXEMPLO.uf} maxLength={2} />
        </label>
        <label>Município (IBGE)
          <input name="mun" defaultValue={q.mun ?? ""} placeholder={MUN_EXEMPLO.mun} />
        </label>
        <button type="submit">Medir</button>
      </form>

      {erro ? <div className="erro" role="alert">{erro}</div> : null}

      {e ? (
        <>
          {e.cenarios.map((c) => (
            <section key={c.id} id={c.id}>
              <h2>{c.titulo}</h2>
              <p>{c.descricao}</p>
              <table className="ficha">
                <tbody>
                  <tr><th scope="row">{c.rotulo_servido}</th><td><strong>{formatarBytes(c.servido_bytes)}</strong> <span className="suave">({c.ao_vivo ? "ao vivo" : "registrada"})</span></td></tr>
                  {c.lido_da_fonte_bytes !== null ? <tr><th scope="row">Lido dos arquivos de dados</th><td>{formatarBytes(c.lido_da_fonte_bytes)}</td></tr> : null}
                  {c.tempo_ms !== null ? <tr><th scope="row">Tempo</th><td>{c.tempo_ms.toLocaleString("pt-BR")} ms</td></tr> : null}
                  {c.referencias.map((r) => (
                    <tr key={r.nome}><th scope="row">Alternativa: {r.nome}</th><td>{formatarBytes(r.bytes)} — <strong>{x(r.fator)}</strong> maior</td></tr>
                  ))}
                </tbody>
              </table>
              {c.nota ? <p className="suave">{c.nota}</p> : null}
            </section>
          ))}
          <h2 id="metodologia">Metodologia</h2>
          <ul>
            <li><strong>Entregue:</strong> bytes do corpo da resposta (JSON ou CSV), em UTF-8, antes de qualquer compressão do servidor.</li>
            <li><strong>Lido dos arquivos:</strong> soma dos intervalos de bytes (HTTP Range) pedidos aos Parquet. Não inclui o rodapé do arquivo (metadados), lido uma vez por instância do servidor.</li>
            <li><strong>Alternativas:</strong> tamanho do CSV nacional (do manifesto), dos Parquet publicados (do manifesto) e do GeoJSON que o WFS devolveu na coleta (soma das páginas, em <code>referencias.json</code>, gerado por <code>car_etl.referencias</code>). Para o WFS, é o custo de baixar a UF inteira; o WFS também aceita filtros por imóvel, então para uma ficha isolada ele não seria tão caro quanto o CSV.</li>
            <li>Unidades decimais (1 GB = 10⁹ bytes). Detalhes e limitações em <code>docs/medicoes.md</code>.</li>
          </ul>
          <p className="suave">Versão dos dados {e.versao_dados}; referências geradas em {e.referencias_geradas_em.slice(0, 10).split("-").reverse().join("/")}; página montada em {ms.toLocaleString("pt-BR")} ms.</p>
        </>
      ) : null}
    </>
  );
}
