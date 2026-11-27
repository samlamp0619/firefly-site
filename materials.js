/* 视频素材栏目
 * ============================================================
 * 存放自制的视频素材，翻唱投稿和剪辑都能用。
 *
 * 加一条素材：往 MATERIALS 里 push 一项，把封面图丢进
 * assets/materials/，然后改 link（网盘 / B站 / 直链都行）。
 *
 * 视频文件不托管在本站 —— EdgeOne 静态托管不适合放大文件，
 * 这里只放封面和说明，点开跳到外部链接。
 * ============================================================
 */
(() => {
  "use strict";

  const grid = document.getElementById("material-grid");
  if (!grid) return;

  const MATERIALS = [
    {
      title: "譬如我",
      cover: "assets/materials/piruwo.jpg",
      desc: "1920×1080 · 干净无字幕",
      tags: ["背景", "翻唱用"],
      note: "12-04 发稿",
      link: "",            // 填上就变成可点；空着显示「还没有下载」
    },
  ];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function card(m) {
    const tags = (m.tags || []).map(t => "<span>" + esc(t) + "</span>").join("");

    const cover = m.link
      ? '<a class="material-cover" href="' + esc(m.link) + '" target="_blank" rel="noopener noreferrer">'
      : '<div class="material-cover is-locked">';

    const coverInner =
      '<img src="' + esc(m.cover) + '" alt="' + esc(m.title) + ' 视频素材" loading="lazy" decoding="async" />' +
      (m.link ? '<span class="material-play" aria-hidden="true">▶</span>' : "") +
      (m.note ? '<span class="material-note">' + esc(m.note) + "</span>" : "");

    const coverClose = m.link ? "</a>" : "</div>";

    const action = m.link
      ? '<a class="material-link" href="' + esc(m.link) + '" target="_blank" rel="noopener noreferrer">下载 / 播放 →</a>'
      : '<span class="material-link is-off">还没有下载</span>';

    return '<article class="material-card glass reveal">' +
        cover + coverInner + coverClose +
        '<div class="material-body">' +
          "<h3>" + esc(m.title) + "</h3>" +
          '<p class="material-desc">' + esc(m.desc || "") + "</p>" +
          (tags ? '<div class="material-tags">' + tags + "</div>" : "") +
          action +
        "</div>" +
      "</article>";
  }

  function render() {
    if (!MATERIALS.length) {
      grid.innerHTML = '<p class="material-empty">素材还在做，做好就放上来。</p>';
      return;
    }
    grid.innerHTML = MATERIALS.map(card).join("");
  }

  render();
})();
