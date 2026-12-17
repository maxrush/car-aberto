import { ROTULO_TIPO, TIPOS_MUDANCA, type Mudancas } from "@/lib/mudancas";

export const n = (v: number) => v.toLocaleString("pt-BR");

export function dataBR(iso: string | null): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** Valores do changelog vêm como texto: data/hora ou número. */
export function formatarValor(v: string | null): string {
  if (v === null || v === undefined) return "—";
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return `${dataBR(v)} ${v.slice(11, 16)} UTC`.trim();
  const num = Number(v);
  return v !== "" && Number.isFinite(num) ? num.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) : v;
}

export function Contagens({ j }: { j: Mudancas }) {
  return (
    <table className="ficha" aria-label="Contagem por tipo de mudança">
      <tbody>
        {TIPOS_MUDANCA.map((t) => {
          const medido = j.tipos_cobertos.includes(t);
          return (
            <tr key={t}>
              <th scope="row">{ROTULO_TIPO[t]}</th>
              <td>{medido ? <strong>{n(j.contagens_por_tipo[t])}</strong> : <span title={j.tipos_nao_cobertos[t]}>não medido</span>}</td>
              <td className="suave">{medido ? "" : j.tipos_nao_cobertos[t]}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function FaixaMetodo({ j }: { j: Mudancas }) {
  const simulado = j.metodo === "simulado";
  return (
    <div className={simulado ? "aviso" : "nota"} role="note">
      <strong>Método: {simulado ? "simulado" : "real"}.</strong> {j.metodo_descricao}
      {j.janela ? <> Janela: {dataBR(j.janela.desde)} a {dataBR(j.janela.ate)} (início suposto; a confirmar).</> : null}
      {simulado ? <> Cobre só: {j.tipos_cobertos.map((t) => ROTULO_TIPO[t as keyof typeof ROTULO_TIPO] ?? t).join(", ").toLowerCase()}. UFs: {Array.isArray(j.ufs_cobertas) ? j.ufs_cobertas.join(", ") : j.ufs_cobertas}.</> : null}
    </div>
  );
}
