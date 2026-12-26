export default {
  resolve: {
    alias: {
      "react-native": "react-native-web"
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