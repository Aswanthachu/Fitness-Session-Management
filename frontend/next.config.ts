import { resolve } from "node:path";
import type { NextConfig } from "next";

const baseConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: { position: "bottom-right" },
  output: "standalone",
  outputFileTracingRoot: resolve(process.cwd(), "..")
};

export default baseConfig;
