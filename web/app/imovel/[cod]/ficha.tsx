import { CONDICOES } from "@/lib/condicoes";
import type { Ficha } from "@/lib/handlers";
import { ROTULOS, ROTULOS_DATAS, ROTULOS_FONTE, ROTULOS_TEMAS, STATUS, TIPOS } from "@/lib/rotulos";

export const URL_DEMONSTRATIVO = "https://consulta.car.gov.br/"; // só link; o CAR Aberto não acessa esse serviço

const SEM = <span style={{ color: "#5b6b61" }}>Sem informação</span>;
const num = (v: number | null | undefined, casas = 4) =>
  v === null || v === undefined ? SEM : v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const ha = (v: number | null | undefined) => (v === null || v === undefined ? SEM : <>{num(v)} ha <small>(presumido)</small></>);
const sn = (v: boolean | null | undefined, sim: string, nao: string) => (v === null || v === undefined ? SEM : v ? sim : nao);
const dia = (v: string | null) => (v ? new Date(v + "T00:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC" }) : SEM);

function Tabela({ titulo, linhas }: { titulo: string; linhas: [string, React.ReactNode][] }) {
  return (
    <>
      <h2>{titulo}</h2>
      <table className="ficha">
        <tbody>
          {linhas.map(([r, v]) => (
            <tr key={r}><th scope="row">{r}</th><td>{v}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function FichaView({ f, ms }: { f: Ficha; ms?: number }) {
  const cond = CONDICOES[f.condicao_norm] ?? CONDICOES.outro;
  return (
    <>
      <h1>{f.municipio} / {f.uf}</h1>
      <p className="mono">{f.cod_car_norm}</p>

      <Tabela titulo="Identificação" linhas={[
        [ROTULOS.cod_car_norm, <span className="mono" key="c">{f.cod_car_norm}</span>],
        [ROTULOS.uf, f.uf],
        [ROTULOS.municipio, f.municipio],
        [ROTULOS.codigo_ibge, f.codigo_ibge],
        [ROTULOS.tipo_imovel, f.tipo_imovel ? (TIPOS[f.tipo_imovel] ?? f.tipo_imovel) : SEM],
        [ROTULOS.status, f.status ? `${f.status}${STATUS[f.status] ? `: ${STATUS[f.status]}` : ""}` : SEM],
      ]} />

      <Tabela titulo="Condição do cadastro" linhas={[
        [ROTULOS.condicao, f.condicao ? f.condicao.replace(/\s+/g, " ") : SEM],
        [ROTULOS.condicao_norm, <><span className="selo">{cond.nome}</span><br />{cond.explicacao}<br /><small>Agrupamento feito pelo CAR Aberto, não pela fonte.</small></>],
      ]} />

      <Tabela titulo="Áreas e temas ambientais" linhas={[
        [ROTULOS.area_ha, ha(f.area_ha)],
        [ROTULOS.modulos_fiscais, num(f.modulos_fiscais)],
        ...Object.entries(ROTULOS_TEMAS).map(([k, r]) => [r, ha((f.temas as Record<string, number | null>)[k])] as [string, React.ReactNode]),
      ]} />

      <Tabela titulo="Indicadores" linhas={[
        [ROTULOS.adesao_pra, <>{sn(f.adesao_pra, "Sim", "Não")}<br /><small>Indica solicitação, não adesão concluída.</small></>],
        [ROTULOS.possivel_deficit_rl, <>{sn(f.possivel_deficit_rl, "Sim", "Não")}<br /><small>Indicador preliminar baseado em dados declaratórios: mais de 4 módulos fiscais e reserva legal declarada abaixo de 20% da área. Piso conservador, sem diferenciar biomas; não substitui análise ambiental.</small></>],
      ]} />

      <Tabela titulo="Datas" linhas={Object.entries(ROTULOS_DATAS).map(([k, r]) => [r, dia((f.datas as Record<string, string | null>)[k])] as [string, React.ReactNode])} />

      <Tabela titulo="Geometria, fonte e versão" linhas={[
        [ROTULOS.geometria_disponivel, f.geometria_disponivel ? "Sim" : <>Não <small>(a geometria só foi coletada para algumas UFs)</small></>],
        ...Object.entries(ROTULOS_FONTE).map(([k, r]) => [r, (f.fonte as Record<string, string>)[k]] as [string, React.ReactNode]),
        [ROTULOS.versao_dados, f.versao_dados],
      ]} />

      <div className="aviso">
        {f.avisos.map((a) => <div key={a}>{a}</div>)}
      </div>

      <p>
        Demonstrativo oficial: <a href={URL_DEMONSTRATIVO} target="_blank" rel="noopener noreferrer">consulta do Sicar</a>{" "}
        (abre em outro site; a emissão do demonstrativo oficial pode pedir captcha). O CAR Aberto não acessa esse serviço.
      </p>
      {ms !== undefined && <p className="medidas">Ficha montada em {ms} ms a partir dos dados da versão {f.versao_dados}.</p>}
      <p><a href="/">Nova busca</a></p>
    </>
  );
}
