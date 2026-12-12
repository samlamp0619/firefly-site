// 与 App 共用发布清单，不在网页或二维码里固定 APK 版本。
(() => {
  const card = document.getElementById('android-app');
  if (!card || window.SamLampUI || window.__slApp) return;
  const version = card.querySelector('#android-version');
  const link = card.querySelector('#android-download');
  const retry = card.querySelector('#android-retry');
  const details = card.querySelector('details');
  const hash = card.querySelector('#android-hash');

  async function refresh() {
    retry.hidden = link.hidden = details.hidden = true;
    version.textContent = '正在获取版本…';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch('/android/version.json', {
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal
      });
      if (!res.ok) throw new Error('版本服务不可用');
      const data = await res.json();
      const { packageName, versionCode, versionName, size, sha256, url } = data;
      const apk = `/android/SamLamp-${versionCode}.apk`;
      if (packageName !== 'top.samlamp.beta' || !Number.isSafeInteger(versionCode) ||
          versionCode < 1 || versionCode > 2100000000 ||
          typeof versionName !== 'string' || !/^[\w.+-]{1,48}$/.test(versionName) ||
          !Number.isSafeInteger(size) || size < 1 || size > 150000000 ||
          typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256) ||
          (url !== apk && url !== `https://samlamp.top${apk}`)) {
        throw new Error('更新清单格式无效');
      }
      link.href = apk;
      link.download = `SamLamp-${versionName}.apk`;
      hash.textContent = sha256;
      version.textContent = `${versionName} · ${(size / 1048576).toFixed(2)} MiB`;
      link.hidden = details.hidden = false;
    } catch {
      version.textContent = '暂时无法获取版本';
      retry.hidden = false;
    } finally {
      clearTimeout(timer);
    }
  }

  retry.addEventListener('click', refresh);
  refresh();
})();
