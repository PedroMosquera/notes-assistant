import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// same PORT as the server, read from the root .env
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  return {
    plugins: [react()],
    server: {
      proxy: { "/api": `http://127.0.0.1:${env.PORT || 3001}` },
    },
  };
});
