"use client";
import dynamic from "next/dynamic";

// MapLibre usa o navegador (WebGL): só carrega no cliente.
const Mapa = dynamic(() => import("./mapa"), { ssr: false, loading: () => <p>Carregando o mapa…</p> });
export default Mapa;
