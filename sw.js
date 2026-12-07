/* ==========================================================
 * Service Worker（V7）：让主页能「装进桌面」，断网也能打开
 *
 * 策略：网络优先，缓存兜底。
 *   - 在线时永远走网络，改完页面立刻能看到（也不怕本地测试被缓存骗）
 *   - 只有请求真的失败（断网 / 超时）才回落到缓存
 *   - 只管本站同源的 GET；跨域一律不碰
 *     （AI 接口、Supabase、统计上报都是跨域，缓存它们只会出幽灵数据）
 *
 * 缓存里存什么：任何同源 GET 成功的响应都会顺手存一份，
 * 所以不用维护一张「要缓存哪些文件」的清单 —— 以后新增 js/css 也自动跟上。
 * 安装时只额外预存一份「第一屏」。
 *
 * 改了策略或想强制刷新所有人的缓存：把 CACHE 的版本号 +1，旧的会在 activate 里删掉。
 * ========================================================== */

const CACHE = 'home-shell-v1';

/* 装进桌面后第一屏要用到的东西，安装时先存一份 */
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/img/icon-192.png',
  './assets/img/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* 一个个加：万一某个文件还没部署，也不要整批安装失败（那样 SW 就装不上了） */
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;

  /* 只处理 GET；POST（上报、AI 请求）绝对不能拦 */
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  /* 跨域直接放行：这些是接口，缓存了会返回过期数据 */
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req).then(function (res) {
      /* 只存干净的成功响应（同源 basic），不存 opaque / 出错页 */
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(function (cache) {
          cache.put(req, copy);
        }).catch(function () {});
      }
      return res;
    }).catch(function () {
      /* 网络挂了才看缓存 */
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        /* 导航请求（离线直接打开 / 刷新）兜底到首页 */
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
