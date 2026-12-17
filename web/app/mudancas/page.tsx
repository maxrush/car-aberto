import { UFS } from "@/lib/codigo";
import { listarMunicipios } from "@/lib/explorar";
import { ErroApi } from "@/lib/http";
import { obterMudancas, ROTULO_TIPO, TIPOS_MUDANCA, type Mudancas } from "@/lib/mudancas";
import { Contagens, dataBR, FaixaMetodo, formatarValor, n } from "./partes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mudanças | CAR Aberto" };

type Q = Record<string, string | undefined>;
export default async function Mudanca({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const usp = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
  let j: Mudancas | null = null;
  let erro: string | null = null;
  let ms = 0;
  try {
    const t0 = performance.now();
    j = await obterMudancas(usp);
    ms = Math.round(performance.now() - t0);
  } catch (e) {
    if (e instanceof ErroApi) erro = `${e.message} ${e.detalhe ?? ""}`;
    else throw e;
  }
  const uf = (q.uf ?? "").toUpperCase();
  const municipios = UFS.has(uf) ? await listarMunicipios(uf) : [];
  const v = (k: string) => q[k] ?? "";
  const nomeMun = new Map(municipios.map((m) => [m.codigo_ibge, m.municipio]));
  const ufsCobertas = j && Array.isArray(j.ufs_cobertas) ? j.ufs_cobertas : null;

  return (
    <>
      <h1>Mudanças entre cargas</h1>
      <p>O que mudou no CAR entre uma carga mensal e a seguinte: cadastros novos, retificações e alterações de área, situação e condição.</p>

      {erro ? <div className="erro" role="alert">{erro}</div> : null}
      {j ? <FaixaMetodo j={j} /> : null}

      <form method="get" action="/mudancas" className="filtros">
        <label>UF
          <select name="uf" defaultValue={uf}>
            <option value="">Todas</option>
            {[...UFS].sort().map((u) => <option key={u} value={u}>{u}{ufsCobertas && !ufsCobertas.includes(u) ? " (não coberta)" : ""}</option>)}
          </select>
        </label>
        <label>Município
          <select name="municipio" defaultValue={v("municipio")} disabled={!municipios.length}>
            <option value="">{municipios.length ? "Todos da UF" : "Escolha a UF e clique em Aplicar"}</option>
            {municipios.map((m) => <option key={m.codigo_ibge} value={m.codigo_ibge}>{m.municipio}</option>)}
          </select>
        </label>
        <label>Tipo (na lista)
          <select name="tipo" defaultValue={v("tipo")}>
            <option value="">Todos</option>
            {TIPOS_MUDANCA.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
          </select>
        </label>
        <label>Mês
          <input name="mes" defaultValue={v("mes")} placeholder={j?.mes ?? "AAAA-MM"} pattern="\d{4}-(0[1-9]|1[0-2])" size={8} />
        </label>
        <button type="submit">Aplicar</button>
      </form>

      {j ? (
        <>
          <h2>Contagem por tipo — {j.mes}{j.filtros.uf ? `, ${j.filtros.uf}` : ", todas as UFs cobertas"}{j.filtros.municipio ? `, ${nomeMun.get(j.filtros.municipio) ?? j.filtros.municipio}` : ""}</h2>
          {j.avisos.filter((a) => a.includes("não faz parte")).map((a) => <div className="aviso" key={a}>{a}</div>)}
          <Contagens j={j} />

          {j.por_uf ? (
            <>
              <h2>Por UF</h2>
              <table className="ficha">
                <thead><tr><th>UF</th>{TIPOS_MUDANCA.filter((t) => j.tipos_cobertos.includes(t)).map((t) => <th key={t}>{ROTULO_TIPO[t]}</th>)}<th>Total</th></tr></thead>
                <tbody>
                  {j.por_uf.map((r) => (
                    <tr key={r.uf}>
                      <td><a href={`/mudancas?uf=${r.uf}${q.mes ? `&mes=${q.mes}` : ""}`}>{r.uf}</a></td>
                      {TIPOS_MUDANCA.filter((t) => j.tipos_cobertos.includes(t)).map((t) => <td key={t}>{n(r.contagens[t])}</td>)}
                      <td><strong>{n(r.total)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}

          {j.por_municipio ? (
            <>
              <h2>Por município</h2>
              <div className="tabela-rolavel">
                <table className="ficha">
                  <thead><tr><th>Município</th>{TIPOS_MUDANCA.filter((t) => j.tipos_cobertos.includes(t)).map((t) => <th key={t}>{ROTULO_TIPO[t]}</th>)}<th>Total</th></tr></thead>
                  <tbody>
                    {(j.por_municipio as { codigo_ibge: number; municipio: string | null; total: number; contagens: Record<string, number> }[]).map((r) => (
                      <tr key={r.codigo_ibge}>
                        <td><a href={`/mudancas?uf=${j.filtros.uf}&municipio=${r.codigo_ibge}${q.mes ? `&mes=${q.mes}` : ""}`}>{r.municipio ?? r.codigo_ibge}</a></td>
                        {TIPOS_MUDANCA.filter((t) => j.tipos_cobertos.includes(t)).map((t) => <td key={t}>{n(r.contagens[t])}</td>)}
                        <td><strong>{n(r.total)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          <h2>Mudanças recentes {j.filtros.tipo ? `— ${ROTULO_TIPO[j.filtros.tipo]}` : ""}</h2>
          <p className="suave">Mostrando {n(j.itens_exibidos)} de {n(j.itens_total_filtro)}, do mais recente ao mais antigo. Datas em UTC.</p>
          <div className="tabela-rolavel">
            <table className="ficha lista-mudancas">
              <thead><tr><th>Data</th><th>Tipo</th><th>Imóvel</th><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
              <tbody>
                {j.itens.map((i, k) => (
                  <tr key={`${i.cod_car_norm}-${i.tipo_mudanca}-${i.campo}-${k}`}>
                    <td>{dataBR(i.data_evento)}</td>
                    <td>{ROTULO_TIPO[i.tipo_mudanca as keyof typeof ROTULO_TIPO] ?? i.tipo_mudanca}</td>
                    <td><a href={`/imovel/${i.cod_car_norm}`} className="mono"><code>{i.cod_car_norm}</code></a></td>
                    <td><small className="mono">{i.campo}</small></td>
                    <td>{formatarValor(i.valor_antes as string | null)}</td>
                    <td>{formatarValor(i.valor_depois as string | null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="suave">
            Arquivo gerado em {dataBR(j.gerado_em)}; leitura em {ms} ms. API: <a href={`/api/v1/mudancas?${usp.toString()}`}>/api/v1/mudancas</a>.
          </p>
        </>
      ) : null}
    </>
  );
}
