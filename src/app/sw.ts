/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import {
  CacheFirst,
  NetworkOnly,
  Serwist,
  type RouteMatchCallback,
  type RuntimeCaching,
} from "serwist";
import { ExpirationPlugin } from "serwist";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const isApiRequest: RouteMatchCallback = ({ url }) =>
  url.pathname.startsWith("/api/");
const isLoginPage: RouteMatchCallback = ({ url }) =>
  url.pathname === "/login";

// Foto produk katalog (bucket publik item-photos): cache terbatas agar
// gambar yang pernah dibuka tetap tampil offline tanpa tumbuh tak terbatas.
const isItemPhoto: RouteMatchCallback = ({ url }) =>
  url.pathname.includes("/item-photos/");

// API privat (termasuk /api/sync & /api/offline-data) dan halaman login
// tidak pernah di-cache. Halaman aplikasi lain memakai defaultCache
// (NetworkFirst) sehingga halaman yang pernah dibuka tersedia offline.
const runtimeCaching: RuntimeCaching[] = [
  { matcher: isApiRequest, handler: new NetworkOnly() },
  { matcher: isLoginPage, handler: new NetworkOnly() },
  {
    matcher: isItemPhoto,
    handler: new CacheFirst({
      cacheName: "item-photos",
      plugins: [
        new ExpirationPlugin({
          maxEntries: 200,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        }),
      ],
    }),
  },
  ...defaultCache,
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching,
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();

// Background Sync sebagai peningkatan progresif: bangunkan halaman yang
// terbuka agar mesin sinkronisasi di client mengirim outbox. Sinkronisasi
// tidak bergantung pada event ini (juga berjalan saat aplikasi dibuka,
// online kembali, terlihat, atau tombol Sinkron Sekarang ditekan).
self.addEventListener("sync", (event) => {
  const syncEvent = event as SyncEvent;
  if (syncEvent.tag === "swms-sync") {
    syncEvent.waitUntil(
      (async () => {
        const clients = await self.clients.matchAll({
          includeUncontrolled: true,
        });
        for (const client of clients) {
          client.postMessage({ type: "SWMS_SYNC" });
        }
      })(),
    );
  }
});
