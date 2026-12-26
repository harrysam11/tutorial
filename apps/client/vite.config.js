import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export default {
  resolve: {
    alias: {
      "react-native": "react-native-web",
      "expo-crypto": resolve(here, "src/web/expo-crypto.ts"),
      "expo-document-picker": resolve(here, "src/web/expo-document-picker.ts"),
      "expo-file-system": resolve(here, "src/web/expo-file-system.ts")
    },
    extensions: [".web.tsx", ".web.ts", ".tsx", ".ts", ".jsx", ".js", ".json"]
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV || "production")
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2022",
    chunkSizeWarningLimit: 900
  },
  server: { host: "0.0.0.0" },
  preview: { host: "0.0.0.0" }
};