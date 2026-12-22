import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  serverExternalPackages: ["onnxruntime-node", "@huggingface/tokenizers"],
  partialPrefetching: true,
};

export default nextConfig;
