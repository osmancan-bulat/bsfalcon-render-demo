import type { NextConfig } from "next";
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Opciones de desarrollador: siempre definida ("0" por defecto) para que el valor se fije al compilar y la demo
  // publicada no incluya ni el selector ni el diccionario de revisión en turco.
  env: {
    NEXT_PUBLIC_CAPITEL_DEV_OPTIONS: process.env.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1" ? "1" : "0",
    NEXT_PUBLIC_CAPITEL_DEMO_LOGIN: process.env.NEXT_PUBLIC_CAPITEL_DEMO_LOGIN === "0" ? "0" : "1",
  },
  // Sin caché persistente de webpack: el equipo de desarrollo tiene poco disco libre.
  webpack: (cfg) => {
    cfg.cache = false;
    return cfg;
  },
};
export default config;
