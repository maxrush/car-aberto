import { CONDICOES } from "@/lib/condicoes";
import Mapa from "./carregar";

export const metadata = { title: "Mapa | CAR Aberto" };


const TILES_PADRAO = "https://huggingface.co/datasets/maxrush/car-aberto/resolve/main/2026-12/tiles";

export default function PaginaMapa() {
  const tilesBase = process.env.NEXT_PUBLIC_CAR_TILES_BASE ?? TILES_PADRAO;
  const nomes = Object.fromEntries(Object.entries(CONDICOES).map(([k, v]) => [k, v.nome]));
  return (
    <>
      <h1>Mapa dos imóveis</h1>
      <p>Do Brasil ao imóvel: no zoom baixo, um ponto por município; ao aproximar, os polígonos (hoje só DF, SP e AC), coloridos pela condição do cadastro. Clique num polígono para abrir a ficha.</p>
      <Mapa tilesBase={tilesBase} nomesCondicao={nomes} />
    </>
  );
}
