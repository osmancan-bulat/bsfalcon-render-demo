import type { NextConfig } from "next";
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Sin caché persistente de webpack: el equipo de desarrollo tiene poco disco libre.
  webpack: (cfg) => {
    cfg.cache = false;
    return cfg;
  },
};
export default config;
