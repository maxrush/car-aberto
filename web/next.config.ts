import type { NextConfig } from "next";

const config: NextConfig = {
  // hyparquet e seus descompressores são ESM puro; ficam fora do bundle do servidor.
  async rewrites() {
    return [{ source: "/api-docs", destination: "/api-docs.html" }];
  },
  // Gancho de teste do mapa: sempre definido ("0" em produção), para o bloco ser removido do pacote na minificação.
  env: { NEXT_PUBLIC_DEBUG_MAPA: process.env.NEXT_PUBLIC_DEBUG_MAPA === "1" ? "1" : "0" },
  serverExternalPackages: ["hyparquet", "hyparquet-compressors"],
};
export default config;
