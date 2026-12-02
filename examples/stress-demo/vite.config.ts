import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import componentMessages from "../../test-project/src/messages";
import chatMessages from "../../test-project/src/chatMessages";

export default defineConfig({
  define: {
    __STRESS_BUILTINS_ZH_CN__: JSON.stringify({
      ...componentMessages["zh-CN"],
      ...chatMessages["zh-CN"],
    }),
  },
  plugins: [react()],
  server: {
    port: 4174,
    strictPort: true,
  },
  build: { outDir: "dist" },
});
