"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { FetchSource, PMTiles, Protocol } from "pmtiles";
import { useEffect, useRef, useState } from "react";
import { BRASIL, COR_CONDICAO, UFS_COM_POLIGONO } from "@/lib/mapa";

type Props = { tilesBase: string; nomesCondicao: Record<string, string> };

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); // copiado no prebuild (scripts/copiar-swagger.mjs)

// Soma os bytes que cada leitura (Range) dos PMTiles traz. O navegador não informa o tamanho de recursos de outras origens.
const contagem = { bytes: 0, pedidos: 0 };
class FonteContada extends FetchSource {
  async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string) {
    const r = await super.getBytes(offset, length, signal, etag);
    contagem.bytes += r.data.byteLength;
    contagem.pedidos += 1;
    return r;
  }
}

const formatarMB = (b: number) => (b < 1e6 ? `${(b / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} KB` : `${(b / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`);

const ESTILO_BASE = "https://tiles.openfreemap.org/styles/positron";

export default function Mapa({ tilesBase, nomesCondicao }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(BRASIL.zoom);
  const [erro, setErro] = useState<string | null>(null);
  const [mapa, setMapa] = useState<maplibregl.Map | null>(null);
  const [cancelados, setCancelados] = useState(false);
  const [rede, setRede] = useState({ bytes: 0, pedidos: 0 });

  useEffect(() => {
    if (!el.current) return;
    const protocolo = new Protocol();
    contagem.bytes = 0; contagem.pedidos = 0;
    for (const uf of Object.keys(UFS_COM_POLIGONO)) {
      const url = `${tilesBase}/uf=${uf.toLowerCase()}.pmtiles`;
      protocolo.add(new PMTiles(new FonteContada(url)));
    }
    maplibregl.addProtocol("pmtiles", protocolo.tile);
    const m = new maplibregl.Map({ container: el.current, style: ESTILO_BASE, center: BRASIL.centro, zoom: BRASIL.zoom, maxZoom: 17, hash: true });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    m.on("zoom", () => setZoom(m.getZoom()));
    // Dados do CAR Aberto trazidos: leituras dos PMTiles + resumo por município (mesma origem). O mapa de fundo não entra.
    const medirRede = () => {
      const resumo = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((x) => x.name.includes("/api/v1/municipios/mapa"));
      setRede({ bytes: contagem.bytes + resumo.reduce((a, x) => a + (x.transferSize || 0), 0), pedidos: contagem.pedidos + resumo.length });
    };
    m.on("idle", medirRede);
    m.on("error", (e) => {
      const msg = String((e as any)?.error?.message ?? e);
      if (!/AbortError|aborted/i.test(msg)) setErro(msg);
    });

    m.on("load", () => {
      const corPorCondicao: any = ["match", ["get", "condicao_norm"], ...Object.entries(COR_CONDICAO).slice(0, -1).flat(), COR_CONDICAO.outro];

      // Resumo por município: abaixo do zoom em que os polígonos estão completos.
      m.addSource("municipios", { type: "geojson", data: "/api/v1/municipios/mapa" });
      const raio: any = ["interpolate", ["linear"], ["sqrt", ["get", "total_imoveis"]], 0, 3, 40, 8, 120, 16, 300, 26];
      const estiloCirculo = { "circle-radius": raio, "circle-color": "#1f6b45", "circle-opacity": 0.6, "circle-stroke-color": "#fff", "circle-stroke-width": 1 };
      m.addLayer({ id: "municipios", type: "circle", source: "municipios", maxzoom: 10, paint: estiloCirculo });
      // Entre 10 e 11, SP ainda não tem polígonos completos: mantém o resumo só para ela.
      m.addLayer({ id: "municipios-sp", type: "circle", source: "municipios", minzoom: 10, maxzoom: UFS_COM_POLIGONO.SP.zoomMinimo, filter: ["==", ["get", "uf"], "SP"], paint: estiloCirculo });

      // Imóveis de milhares de hectares se sobrepõem e escureciam o mapa: quanto maior a área, mais transparente o preenchimento.
      const opacidadePorArea: any = ["interpolate", ["linear"], ["coalesce", ["get", "area"], 0], 0, 0.55, 200, 0.4, 2000, 0.12, 20000, 0.04];
      for (const [uf, cfg] of Object.entries(UFS_COM_POLIGONO)) {
        const fonte = `imoveis-${uf}`;
        m.addSource(fonte, { type: "vector", url: `pmtiles://${tilesBase}/uf=${uf.toLowerCase()}.pmtiles` });
        m.addLayer({ id: `${fonte}-area`, type: "fill", source: fonte, "source-layer": "imoveis", minzoom: cfg.zoomMinimo, paint: { "fill-color": corPorCondicao, "fill-opacity": opacidadePorArea } });
        m.addLayer({ id: `${fonte}-linha`, type: "line", source: fonte, "source-layer": "imoveis", minzoom: cfg.zoomMinimo, paint: { "line-color": "#2b2b2b", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.2, 15, 1] } });
        m.on("mouseenter", `${fonte}-area`, () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", `${fonte}-area`, () => (m.getCanvas().style.cursor = ""));
        m.on("click", `${fonte}-area`, (e) => {
          const cod = e.features?.[0]?.properties?.cod_car_norm;
          if (cod) window.open(`/imovel/${encodeURIComponent(cod)}`, "_blank", "noopener");
        });
      }

      m.on("mouseenter", "municipios", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "municipios", () => (m.getCanvas().style.cursor = ""));
      m.on("click", "municipios", (e) => {
        const p = e.features?.[0]?.properties as any;
        if (!p) return;
        const cfg = UFS_COM_POLIGONO[p.uf];
        const corpo = document.createElement("div");
        const t = document.createElement("strong");
        t.textContent = `${p.municipio} / ${p.uf}`;
        const n = document.createElement("div");
        n.textContent = `${Number(p.total_imoveis).toLocaleString("pt-BR")} imóveis no CAR`;
        const a = document.createElement("a");
        a.href = `/explorar?uf=${p.uf}&mun=${p.codigo_ibge}`;
        a.textContent = "Filtrar e baixar este município";
        corpo.append(t, n, a);
        if (!cfg) { const aviso = document.createElement("small"); aviso.textContent = "Polígonos ainda só para DF, SP e AC."; corpo.append(document.createElement("br"), aviso); }
        new maplibregl.Popup({ closeButton: true }).setLngLat(e.lngLat).setDOMContent(corpo).addTo(m);
        if (cfg) m.easeTo({ center: e.lngLat, zoom: cfg.zoomMinimo + 0.5 });
      });
      // Gancho de teste: só existe em builds feitos com NEXT_PUBLIC_DEBUG_MAPA=1 (a variável é embutida no build; produção não a tem).
      if (process.env.NEXT_PUBLIC_DEBUG_MAPA === "1") (window as any).__mapaCar = m;
      setZoom(m.getZoom()); // o endereço pode trazer #zoom/lat/lon e abrir já aproximado
      setMapa(m);
    });
    return () => { m.remove(); maplibregl.removeProtocol("pmtiles"); };
  }, [tilesBase]);

  // Cadastros cancelados costumam ter geometrias enormes e sobrepostas (no DF, três passam de 38 mil ha) e escurecem o mapa.
  useEffect(() => {
    if (!mapa) return;
    const filtro: any = cancelados ? null : ["!=", ["get", "condicao_norm"], "cancelado"];
    for (const uf of Object.keys(UFS_COM_POLIGONO)) for (const sufixo of ["area", "linha"]) mapa.setFilter(`imoveis-${uf}-${sufixo}`, filtro);
  }, [mapa, cancelados]);

  const voar = (uf: string) => { const c = UFS_COM_POLIGONO[uf]; mapa?.flyTo({ center: c.centro, zoom: c.zoomInicial }); };
  const modo = zoom < 10 ? "resumo por município" : zoom < 11 ? "polígonos de DF e AC; SP ainda em resumo" : "polígonos dos imóveis";

  return (
    <div className="mapa-area">
      <div ref={el} className="mapa" aria-label="Mapa dos imóveis do CAR" />
      <div className="mapa-painel">
        <div className="mapa-botoes">
          <button type="button" onClick={() => mapa?.flyTo({ center: BRASIL.centro, zoom: BRASIL.zoom })}>Brasil</button>
          {Object.entries(UFS_COM_POLIGONO).map(([uf, c]) => <button type="button" key={uf} onClick={() => voar(uf)} title={c.nome}>{uf}</button>)}
        </div>
        <div className="dica">Zoom {zoom.toFixed(1)}: {modo}.</div>
        <div className="dica">Dados do CAR Aberto carregados: {formatarMB(rede.bytes)} em {rede.pedidos} pedidos (sem o mapa de fundo).</div>
        <label className="mapa-cancelados">
          <input type="checkbox" checked={cancelados} onChange={(e) => setCancelados(e.target.checked)} /> Mostrar cadastros cancelados
        </label>
        <ul className="legenda" aria-label="Legenda: condição do cadastro">
          {Object.entries(COR_CONDICAO).filter(([k]) => k !== "outro").map(([k, cor]) => (
            <li key={k}><span style={{ background: cor }} />{nomesCondicao[k] ?? k}</li>
          ))}
          <li><span style={{ background: "#1f6b45", borderRadius: "50%", opacity: 0.6 }} />Município (tamanho = nº de imóveis)</li>
        </ul>
      </div>
      {erro && <div className="erro" role="alert">Problema no mapa: {erro}</div>}
    </div>
  );
}
