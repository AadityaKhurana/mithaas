import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@aws-sdk/credential-providers":
        "@aws-sdk/credential-providers/dist-es/index.browser.js",
    },
  },
  server: {
    fs: {
      allow: [".."],
    },
  },
  build: {
    target: "es2022",
  },
});
