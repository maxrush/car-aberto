import type { NextConfig } from "next";

const config: NextConfig = {
  // hyparquet e seus descompressores são ESM puro; ficam fora do bundle do servidor.
  async rewrites() {
    return [{ source: "/api-docs", destination: "/api-docs.html" }];
  },
  serverExternalPackages: ["hyparquet", "hyparquet-compressors"],
};
export default config;
