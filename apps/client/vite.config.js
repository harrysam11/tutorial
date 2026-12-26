export default {
  resolve: {
    alias: {
      "react-native": "react-native-web"
    },
    extensions: [".web.tsx", ".web.ts", ".tsx", ".ts", ".jsx", ".js", ".json"]
  },
  define: {
    "process.env.EXPO_PUBLIC_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || ""),
    "process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ""),
    "process.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL || ""),
    "process.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(process.env.VITE_SUPABASE_PUBLISHABLE_KEY || ""),
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV || "production")
  },
  esbuild: { jsx: "automatic" },
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2022",
    chunkSizeWarningLimit: 900
  },
  server: { host: "0.0.0.0" },
  preview: { host: "0.0.0.0" }
};