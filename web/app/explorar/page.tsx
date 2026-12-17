import { CONDICOES as TEXTO_CONDICAO } from "@/lib/condicoes";
import { UFS } from "@/lib/codigo";
import { formatarBytes, listarMunicipios, previa } from "@/lib/explorar";
import { LIMITE_MAXIMO, LIMITE_MAXIMO_GEOJSON, LIMITE_PADRAO, limiteDe, medirBytes } from "@/lib/exportar";
import { filtros } from "@/lib/handlers";
import { ErroApi } from "@/lib/http";

export const dynamic = "force-dynamic";
export const metadata = { title: "Explorar e baixar | CAR Aberto" };

type Q = Record<string, string | undefined>;

export default async function Explorar({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const uf = (q.uf ?? "").toUpperCase();
  const usp = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
  const municipios = UFS.has(uf) ? await listarMunicipios(uf) : [];

  let resultado: Awaited<ReturnType<typeof previa>> | null = null;
  let erro: string | null = null;
  let real: { formato: string; bytes: number; estimado: number | null; ms: number } | null = null;
  let limite = LIMITE_PADRAO;
  let msPrevia = 0;
  if (uf) {
    try {
      const filtro = filtros(usp);
      limite = limiteDe(usp);
      const t0 = performance.now();
      resultado = await previa(filtro, undefined, limite);
      msPrevia = Math.round(performance.now() - t0);
      const medir = q.medir === "csv" || q.medir === "geojson" ? q.medir : null;
      if (medir) limiteDe(usp, medir); // GeoJSON com limite acima do teto não é gerado aqui
      if (medir) {
        const t = Date.now();
        const bytes = await medirBytes(filtro, medir, limite);
        real = { formato: medir, bytes, estimado: medir === "csv" ? resultado.tamanho_estimado_bytes.csv : resultado.tamanho_estimado_bytes.geojson, ms: Date.now() - t };
      }
    }
    catch (e) { if (e instanceof ErroApi) erro = `${e.message} ${e.detalhe ?? ""}`; else throw e; }
  }
  const v = (k: string) => q[k] ?? "";
  const sel = (k: string, valor: string) => v(k) === valor;

  return (
    <>
      <h1>Explorar e baixar</h1>
      <p>Escolha uma UF e filtros. O contador e o tamanho aparecem antes de qualquer download.</p>
      <form method="get" action="/explorar" className="filtros">
        <label>UF
          <select name="uf" defaultValue={uf}>
            <option value="">Selecione…</option>
            {[...UFS].sort().map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label>Município
          <select name="mun" defaultValue={v("mun")} disabled={!municipios.length}>
            <option value="">{municipios.length ? "Todos da UF" : "Escolha a UF e clique em Aplicar"}</option>
            {municipios.map((m) => <option key={m.codigo_ibge} value={m.codigo_ibge}>{m.municipio} ({m.total_imoveis.toLocaleString("pt-BR")})</option>)}
          </select>
        </label>
        <label>Tipo
          <select name="tipo" defaultValue={v("tipo")}>
            <option value="">Todos</option>
            <option value="IRU">IRU: Imóvel Rural</option>
            <option value="AST">AST: Assentamento</option>
            <option value="PCT">PCT: Povos e Comunidades Tradicionais</option>
          </select>
        </label>
        <label>Situação
          <select name="status" defaultValue={v("status")}>
            <option value="">Todas</option>
            <option value="AT">AT: Ativo</option><option value="PE">PE: Pendente</option>
            <option value="SU">SU: Suspenso</option><option value="CA">CA: Cancelado</option>
          </select>
        </label>
        <label>Condição
          <select name="condicao" defaultValue={v("condicao")}>
            <option value="">Todas</option>
            {Object.entries(TEXTO_CONDICAO).filter(([k]) => k !== "outro").map(([k, c]) => <option key={k} value={k}>{c.nome}</option>)}
          </select>
        </label>
        <label>Área mínima (ha)<input name="area_min" inputMode="decimal" defaultValue={v("area_min")} /></label>
        <label>Área máxima (ha)<input name="area_max" inputMode="decimal" defaultValue={v("area_max")} /></label>
        <label>Módulos fiscais, mínimo<input name="mf_min" inputMode="decimal" defaultValue={v("mf_min")} /></label>
        <label>Módulos fiscais, máximo<input name="mf_max" inputMode="decimal" defaultValue={v("mf_max")} /></label>
        <label>Analisado desde<input name="analisado_desde" type="date" defaultValue={v("analisado_desde")} /></label>
        <label>Possível déficit de RL (preliminar)
          <select name="deficit_rl" defaultValue={v("deficit_rl")}>
            <option value="">Tanto faz</option><option value="true">Sim</option><option value="false">Não</option>
          </select>
        </label>
        <label>Solicitou adesão ao PRA
          <select name="pra" defaultValue={v("pra")}>
            <option value="">Tanto faz</option><option value="true">Sim</option><option value="false">Não</option>
          </select>
        </label>
        <label>Máximo de linhas no arquivo (até {LIMITE_MAXIMO.toLocaleString("pt-BR")}; GeoJSON até {LIMITE_MAXIMO_GEOJSON.toLocaleString("pt-BR")})<input name="limite" inputMode="numeric" defaultValue={v("limite") || LIMITE_PADRAO} /></label>
        <div><button type="submit">Aplicar</button> <a href="/explorar">Limpar</a></div>
      </form>

      {erro && <div className="erro" role="alert">{erro}</div>}
      {!uf && <p className="dica">Comece escolhendo uma UF: a busca lê uma UF por vez.</p>}
      {resultado && (
        <section aria-live="polite">
          <h2>Resultado</h2>
          <p className="grande"><strong>{resultado.total.toLocaleString("pt-BR")}</strong> imóveis</p>
          <table className="ficha">
            <tbody>
              <tr><th scope="row">Linhas no arquivo</th><td>{resultado.exportados.toLocaleString("pt-BR")}{resultado.exportados < resultado.total ? ` de ${resultado.total.toLocaleString("pt-BR")} (limite de linhas)` : ""}</td></tr>
              <tr><th scope="row">Tamanho estimado em CSV</th><td>{formatarBytes(resultado.tamanho_estimado_bytes.csv)}</td></tr>
              <tr><th scope="row">Tamanho estimado em GeoJSON</th><td>{resultado.tamanho_estimado_bytes.geojson === null ? "Indisponível (sem geometria coletada para esta UF)" : formatarBytes(resultado.tamanho_estimado_bytes.geojson)}</td></tr>
              <tr><th scope="row">Base inteira (CSV da fonte)</th><td>{formatarBytes(resultado.comparacao.base_nacional_csv_bytes)}</td></tr>
              <tr><th scope="row">Seu recorte em relação à base</th><td>{(resultado.comparacao.fracao_csv * 100).toLocaleString("pt-BR", { maximumSignificantDigits: 2 })}%{resultado.comparacao.vezes_menor_csv ? ` (cerca de ${resultado.comparacao.vezes_menor_csv.toLocaleString("pt-BR")} vezes menor)` : ""}</td></tr>
            </tbody>
          </table>
          <p className="dica">Estimativa a partir de {resultado.amostra} linhas reais do recorte, calculada em {msPrevia.toLocaleString("pt-BR")} ms.</p>
          {resultado.avisos.map((a) => <div className="aviso" key={a}>{a}</div>)}

          <h2>Baixar</h2>
          {(() => {
            const p = new URLSearchParams(usp); p.delete("medir");
            const dl = (fmt: string) => `/api/v1/exportar?${new URLSearchParams([...p.entries(), ["formato", fmt]])}`;
            const med = (fmt: string) => `/explorar?${new URLSearchParams([...p.entries(), ["medir", fmt]])}`;
            const geoNaUf = resultado.tamanho_estimado_bytes.geojson !== null;
            const temGeo = geoNaUf && limite <= LIMITE_MAXIMO_GEOJSON;
            return (
              <p>
                <a className="botao" href={dl("csv")}>Baixar CSV</a>{" "}
                {temGeo && <a className="botao" href={dl("geojson")}>Baixar GeoJSON</a>}{" "}
                {geoNaUf && !temGeo && <span className="dica">GeoJSON: reduza o máximo de linhas para até {LIMITE_MAXIMO_GEOJSON.toLocaleString("pt-BR")} (limite de tempo da geração).</span>}{" "}
                <span className="dica">Medir o tamanho real: <a href={med("csv")}>CSV</a>{temGeo && <>, <a href={med("geojson")}>GeoJSON</a></>} (gera o arquivo sem baixar)</span>
              </p>
            );
          })()}
          {real && (
            <table className="ficha" aria-label="Tamanho real">
              <tbody>
                <tr><th scope="row">Tamanho real em {real.formato === "csv" ? "CSV" : "GeoJSON"}</th><td><strong>{formatarBytes(real.bytes)}</strong> ({real.bytes.toLocaleString("pt-BR")} bytes, gerado em {(real.ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s)</td></tr>
                {real.estimado !== null && <tr><th scope="row">Estimativa errou em</th><td>{(Math.abs(real.estimado - real.bytes) / real.bytes * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</td></tr>}
                <tr><th scope="row">Base inteira</th><td>{formatarBytes(resultado.comparacao.base_nacional_csv_bytes)}: este arquivo é {(real.bytes / resultado.comparacao.base_nacional_csv_bytes * 100).toLocaleString("pt-BR", { maximumSignificantDigits: 2 })}% dela</td></tr>
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}
