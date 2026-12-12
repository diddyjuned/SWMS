import { createSerwistRoute } from "@serwist/turbopack";

// Revision shell offline: naikkan string ini setiap kali halaman offline
// atau service worker berubah agar cache lama tidak tertahan.
const revision = "stage8-v1";

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    additionalPrecacheEntries: [{ url: "/~offline", revision }],
    swSrc: "src/app/sw.ts",
    useNativeEsbuild: true,
  });
