import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
    base: "./",
    plugins: [react()],
    build: {
        rollupOptions: {
            input: {
                index: resolve(__dirname, "app.html")
            }
        }
    },
    server: {
        port: 5173
    }
});
