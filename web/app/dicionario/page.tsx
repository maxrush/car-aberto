import dicionario from "@/data/dicionario.json";
import { CONDICOES } from "@/lib/condicoes";
import { formatarBytes } from "@/lib/explorar";

export const metadata = { title: "Dicionário de dados | CAR Aberto" };

type Campo = { campo: string; tabelas: string[]; tipo: string; exemplo?: string; fonte: string; origem?: string; descricao: string };
const campos = dicionario as Campo[];
const ROTULO_TABELA: Record<string, string> = { atributos: "atributos", geometria: "geometria" };

export default function Dicionario() {
  const porFonte = ["CSV", "WFS", "CSV e WFS", "derivado"].map((f) => ({ fonte: f, n: campos.filter((c) => c.fonte === f).length })).filter((x) => x.n);
  return (
    <>
      <h1>Dicionário de dados</h1>
      <p>
        {campos.length} campos publicados, em duas tabelas: <strong>atributos</strong> (um registro por imóvel, vindo do CSV &ldquo;Temas Ambientais&rdquo;)
        e <strong>geometria</strong> (contorno do imóvel, vindo do WFS do Sicar, hoje só DF, SP e AC). Origem dos campos:{" "}
        {porFonte.map((x) => `${x.n} ${x.fonte === "derivado" ? "derivados pelo projeto" : `do ${x.fonte}`}`).join(", ")}.
      </p>
      <div className="aviso">
        Unidades de área presumidas em hectares e sistema de referência das coordenadas do CSV: a confirmar na documentação oficial.
        Os campos &ldquo;derivados&rdquo; são cálculos do CAR Aberto, e não informação da fonte.
      </div>

      <h2 id="campos">Campos</h2>
      <div className="tabela-rolavel">
        <table className="ficha dicionario">
          <thead>
            <tr><th>Campo e tipo</th><th>Tabela</th><th>Fonte</th><th>Descrição</th><th>Exemplo</th></tr>
          </thead>
          <tbody>
            {campos.map((c) => (
              <tr key={c.campo} id={c.campo}>
                <td><a href={`#${c.campo}`} className="mono"><code>{c.campo}</code></a><br /><small className="mono">{c.tipo}</small></td>
                <td>{c.tabelas.map((t) => ROTULO_TABELA[t] ?? t).join(", ")}</td>
                <td>{c.fonte}{c.origem ? <><br /><small>{c.origem}</small></> : null}</td>
                <td>{c.descricao}</td>
                <td className="exemplo mono">{c.exemplo ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="condicao_norm">Condição agrupada (<code>condicao_norm</code>)</h2>
      <p>A fonte traz 30 textos diferentes de condição do cadastro (na versão atual dos dados). O CAR Aberto os agrupa nas categorias abaixo (tabela de mapeamento versionada no projeto). O agrupamento é nosso, não oficial.</p>
      <table className="ficha">
        <tbody>
          {Object.entries(CONDICOES).filter(([k]) => k !== "outro").map(([k, c]) => (
            <tr key={k}><th scope="row"><code>{k}</code></th><td><strong>{c.nome}</strong><br />{c.explicacao}</td></tr>
          ))}
        </tbody>
      </table>

      <h2 id="possivel_deficit_rl">Como é calculado o possível déficit de reserva legal</h2>
      <div className="aviso">Indicador <strong>preliminar</strong>, baseado em dados declaratórios. Não substitui análise ambiental.</div>
      <ul>
        <li><code>possivel_deficit_rl</code> é verdadeiro quando o imóvel tem <strong>mais de 4 módulos fiscais</strong> e a reserva legal declarada é <strong>menor que 20%</strong> da área do imóvel.</li>
        <li>Reserva legal declarada = reserva legal proposta + averbada + aprovada e não averbada (soma das três colunas da fonte).</li>
        <li>Fica nulo (&ldquo;sem informação&rdquo;) quando falta área, módulos fiscais ou as colunas de reserva legal.</li>
        <li>O piso de 20% é conservador: não distingue biomas (na Amazônia Legal o exigido é maior) e a fonte não traz a área de RL a recompor.</li>
      </ul>

      <p className="medidas">Dicionário em JSON: {campos.length} campos, {formatarBytes(Buffer.byteLength(JSON.stringify(dicionario)))}.</p>

      <h2>Mais detalhes</h2>
      <p>A versão em texto, com a distribuição dos valores de cada campo, está em <code>docs/dicionario.md</code> no repositório. Para a API, veja <a href="/api-docs">/api-docs</a>.</p>
    </>
  );
}
