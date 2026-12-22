import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ command, isPreview, mode }) => {
  const hostedDev = command === "build" && mode === "ec2";
  const apiTarget = mode === "ec2" ? "http://127.0.0.1:4501" : "http://127.0.0.1:4500";
  return {
    ...(((command === "serve" && !isPreview) || hostedDev) && {
      define: {
        "import.meta.env.VITE_REACT_APP_API_URL": hostedDev ? "window.location.origin" : JSON.stringify("http://127.0.0.1:5173"),
        "import.meta.env.VITE_VAPID_PUBLIC_KEY": JSON.stringify(""),
        "import.meta.env.VITE_EMAILJS_USER_ID": JSON.stringify(""),
      },
    }),
    plugins: [
      react(),
      VitePWA({
        disable: hostedDev,
        registerType: "autoUpdate",
        includeAssets: ["favicon.ico", "logo.png", "robots.txt"],
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.js",
        injectRegister: "auto",
        manifest: {
          name: "Agrowtrack Dashboard",
          short_name: "Agrowtrack",
          description: "Agrowtein IoT Dashboard for Users",
          start_url: "/",
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#03856d",
          icons: [
            {
              src: "icons/android-chrome-192x192.png",
              sizes: "192x192",
              type: "image/png",
            },
            {
              src: "icons/android-chrome-512x512.png",
              sizes: "512x512",
              type: "image/png",
            },
            {
              src: "icons/android-chrome-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable",
            },
          ],
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
          type: "module",
        },
      }),
    ],

    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: {
        "/uploads/": apiTarget,
        "/api/": {
          target: apiTarget,
          changeOrigin: false,
          secure: false,
          cookieDomainRewrite: "",
          timeout: 120000, // 2 minutes
          proxyTimeout: 120000, // 2 minutes
        },
      },
    },
  };
});
