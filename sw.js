// Service worker: makes the app installable and lets it open without internet.
// - The page itself: network first (so every deploy shows up right away), saved copy when offline.
// - Fonts and the Firebase / Excel libraries: saved copy first, refreshed in the background.
// - Database and login traffic is never cached (Firebase handles that itself).
const APP_CACHE = 'warehouse-app-v1';
const APP_SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
const CACHEABLE_HOSTS = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
// Libraries the page needs to start; saved at install so the app opens offline right after the first visit
const LIBRARY_URLS = [
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-database-compat.js',
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth-compat.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Hebrew:wght@400;500;600;700&display=swap'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(APP_CACHE)
            .then(cache => cache.addAll(APP_SHELL).then(() =>
                // Best effort: a library that can't be saved now is saved the next time the page loads it
                Promise.allSettled(LIBRARY_URLS.map(libraryUrl =>
                    fetch(new Request(libraryUrl, { mode: 'no-cors' })).then(response => cache.put(libraryUrl, response))
                ))
            ))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(cacheNames => Promise.all(cacheNames.filter(cacheName => cacheName !== APP_CACHE).map(cacheName => caches.delete(cacheName))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const requestUrl = new URL(request.url);

    // The page: try the network, fall back to the saved copy
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then(response => {
                    const responseCopy = response.clone();
                    caches.open(APP_CACHE).then(cache => cache.put('./', responseCopy));
                    return response;
                })
                .catch(() => caches.match('./').then(savedPage => savedPage || caches.match('index.html')))
        );
        return;
    }

    // Static files on this site and the libraries the page loads: saved copy first, refresh in the background
    const isSameOrigin = requestUrl.origin === self.location.origin;
    if (!isSameOrigin && !CACHEABLE_HOSTS.includes(requestUrl.hostname)) return;
    event.respondWith(
        caches.open(APP_CACHE).then(cache =>
            cache.match(request).then(savedResponse => {
                const networkFetch = fetch(request)
                    .then(response => {
                        if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
                        return response;
                    })
                    .catch(() => savedResponse);
                return savedResponse || networkFetch;
            })
        )
    );
});
