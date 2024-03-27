import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The server reads PORT from the .env in the repository root, so the proxy
// reads the same file. Nothing from it reaches the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  return {
    plugins: [react()],
    server: {
      proxy: { "/api": `http://127.0.0.1:${env.PORT || 3001}` },
    },
  };
});
