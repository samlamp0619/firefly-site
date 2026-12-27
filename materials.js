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

  /* 素材都是自己做的静帧，直接下载原图。
     file 留空就显示「还没有下载」，填上就出现下载按钮。
     filename 是下载到本地时的文件名，统一用「投稿日期-曲目」，
     下载下来按名字排就是时间序，找起来方便。 */
  const MATERIALS = [
    {
      title: "DEMON'S SHOT",
      cover: "assets/materials/demonshot.jpg",
      file: "assets/materials/demonshot.jpg",
      filename: "01-02-DEMON'S SHOT.jpg",
      tags: ["背景", "翻唱用"],
      note: "01-02 投稿",
    },
    {
      title: "我想长大是个谎言",
      cover: "assets/materials/woxiangzhangda.jpg",
      file: "assets/materials/woxiangzhangda.jpg",
      filename: "12-31-我想长大是个谎言.jpg",
      tags: ["背景", "翻唱用"],
      note: "12-31 投稿",
    },
    {
      title: "Dream of firefly",
      cover: "assets/materials/dreamoffirefly.jpg",
      file: "assets/materials/dreamoffirefly.jpg",
      filename: "12-18-Dream of firefly.jpg",
      tags: ["背景", "翻唱用"],
      note: "12-18 投稿",
    },
    {
      title: "白月光与朱砂痣",
      cover: "assets/materials/baiyueguang.jpg",
      file: "assets/materials/baiyueguang.jpg",
      filename: "12-11-白月光与朱砂痣.jpg",
      tags: ["背景", "翻唱用"],
      note: "12-11 投稿",
    },
    {
      title: "譬如我",
      cover: "assets/materials/piruwo.jpg",
      file: "assets/materials/piruwo.jpg",
      filename: "12-04-譬如我.jpg",
      tags: ["背景", "翻唱用"],
      note: "12-04 投稿",
    },
  ];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function fileNameOf(m) {
    if (m.filename) return m.filename;
    const parts = String(m.file || "").split("/");
    return parts[parts.length - 1] || "素材";
  }

  function card(m) {
    const tags = (m.tags || []).map(t => "<span>" + esc(t) + "</span>").join("");
    const hasFile = !!m.file;
    /* 下载后的文件名：把扩展名对齐到原文件，避免「.png」存成 jpg */
    const ext = (String(m.file || "").match(/\.(\w+)$/) || [])[1] || "";
    let dlName = fileNameOf(m);
    if (ext && !new RegExp("\\." + ext + "$", "i").test(dlName)) {
      dlName = dlName.replace(/\.\w+$/, "") + "." + ext;
    }

    /* 封面点开看大图；没有文件时不可点 */
    const cover = m.cover
      ? '<a class="material-cover" href="' + esc(m.cover) + '" target="_blank" rel="noopener noreferrer" title="点开看大图">'
      : '<div class="material-cover is-locked">';

    const coverInner =
      '<img src="' + esc(m.cover) + '" alt="' + esc(m.title) + ' 视频素材" loading="lazy" decoding="async" />' +
      (m.note ? '<span class="material-note">' + esc(m.note) + "</span>" : "") +
      (hasFile ? '<span class="material-hint">点开看大图</span>' : "");

    const coverClose = m.cover ? "</a>" : "</div>";

    const action = hasFile
      ? '<a class="material-download" href="' + esc(m.file) + '" download="' + esc(dlName) + '">' +
          '<span aria-hidden="true">↓</span> 下载原图</a>'
      : '<span class="material-link is-off">还没有下载</span>';

    return '<article class="material-card glass reveal">' +
        cover + coverInner + coverClose +
        '<div class="material-body">' +
          "<h3>" + esc(m.title) + "</h3>" +
          /* desc 是可选的，没写就不占那一行 */
          (m.desc ? '<p class="material-desc">' + esc(m.desc) + "</p>" : "") +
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
