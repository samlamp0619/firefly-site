/* 视频素材栏目
 * ============================================================
 * 存放自制的视频素材，翻唱投稿和剪辑都能用。
 *
 * 加一条素材：往 MATERIALS 里 push 一项，把封面图丢进
 * assets/materials/，然后改 link（网盘 / B站 / 直链都行）。
 * 页面会自动分页（每页 6 张，桌面 3 列两行）、支持搜索和
 * 标签筛选，追加进数组即可，不用改别处。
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

  /* ---------- 控件与状态 ---------- */
  const PAGE_SIZE = 6; /* 桌面 3 列 × 2 行，首屏正好完整两行 */

  const searchInput = document.getElementById("material-search");
  const clearBtn = document.getElementById("material-search-clear");
  const countEl = document.getElementById("material-count");
  const tagbar = document.getElementById("material-tagbar");
  const tools = document.getElementById("material-tools");
  const pager = document.getElementById("material-pager");
  const prevBtn = document.getElementById("material-prev");
  const nextBtn = document.getElementById("material-next");
  const pageInfo = document.getElementById("material-pageinfo");

  const state = { query: "", tag: null, page: 1 };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

  /* ---------- 筛选 ---------- */
  /* 搜索范围：曲名 / 标签 / 备注，忽略大小写和首尾空格 */
  function haystack(m) {
    return [m.title, m.note, (m.tags || []).join(" ")]
      .filter(Boolean).join(" ").toLowerCase();
  }

  function filtered() {
    const q = state.query.trim().toLowerCase();
    return MATERIALS.filter(m => {
      if (state.tag && !(m.tags || []).includes(state.tag)) return false;
      return !q || haystack(m).includes(q);
    });
  }

  /* ---------- reveal 动效 ----------
     main.js 只在启动时观察一遍页面上的 .reveal，之后重渲染
     （翻页 / 换搜索）出来的卡片它管不到，不处理会一直透明。
     这里自己给素材卡片配一个观察器，行为与原动效一致。 */
  const revealIO = ("IntersectionObserver" in window && !reduceMotion)
    ? new IntersectionObserver((entries) => {
        entries.forEach(en => {
          if (en.isIntersecting) {
            en.target.classList.add("visible");
            revealIO.unobserve(en.target);
          }
        });
      }, { threshold: 0.12 })
    : null;

  function revealCards() {
    const cards = grid.querySelectorAll(".material-card");
    if (!revealIO) {
      cards.forEach(c => c.classList.add("visible"));
      return;
    }
    cards.forEach(c => revealIO.observe(c));
  }

  /* ---------- 渲染 ---------- */
  function render() {
    const list = filtered();
    const total = list.length;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > pageCount) state.page = pageCount; /* 搜索变短后页码不越界 */
    const start = (state.page - 1) * PAGE_SIZE;

    /* 结果计数 */
    if (!MATERIALS.length) {
      countEl.textContent = "";
    } else if (state.query.trim() || state.tag) {
      countEl.textContent = "找到 " + total + " 条 · 共 " + MATERIALS.length + " 条";
    } else {
      countEl.textContent = "共 " + MATERIALS.length + " 条素材";
    }

    /* 网格：只渲染当页卡片，封面图自带 loading="lazy" */
    if (!MATERIALS.length) {
      grid.innerHTML = '<p class="material-empty">素材还在做，做好就放上来。</p>';
    } else if (!total) {
      grid.innerHTML = '<p class="material-empty">没有匹配的素材。' +
        '<button type="button" class="material-clear-filters" data-action="clear-filters">' +
        "清空搜索 / 筛选</button></p>";
    } else {
      grid.innerHTML = list.slice(start, start + PAGE_SIZE).map(card).join("");
    }
    revealCards();

    /* 分页：多于一页才显示 */
    if (total && pageCount > 1) {
      pager.hidden = false;
      pageInfo.textContent = "第 " + state.page + " / " + pageCount + " 页";
      prevBtn.disabled = state.page <= 1;
      nextBtn.disabled = state.page >= pageCount;
    } else {
      pager.hidden = true;
    }
  }

  /* ---------- 标签筛选 ----------
     自动生成，但只在标签真有区分度时才出现：某个标签只覆盖
     一部分素材，点它才筛得掉东西；如果每条素材的标签都一样，
     筛选没有意义，就整个不显示。素材变多、标签分化后自动出现。 */
  function buildTagbar() {
    if (!tagbar) return;
    if (!MATERIALS.length) { tagbar.hidden = true; return; }
    const counts = new Map();
    MATERIALS.forEach(m => (m.tags || []).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    const distinct = [...counts.entries()].filter(([, n]) => n < MATERIALS.length);
    if (!distinct.length) { tagbar.hidden = true; return; }
    tagbar.innerHTML = distinct.map(([t, n]) =>
      '<button type="button" class="material-tagchip" data-tag="' + esc(t) + '" ' +
      'aria-pressed="false">' + esc(t) + "<em>" + n + "</em></button>"
    ).join("");
    tagbar.hidden = false;
  }

  function syncTagChips() {
    if (!tagbar) return;
    tagbar.querySelectorAll(".material-tagchip").forEach(c => {
      c.setAttribute("aria-pressed", String(c.getAttribute("data-tag") === state.tag));
    });
  }

  function clearAllFilters() {
    state.query = "";
    state.tag = null;
    state.page = 1;
    if (searchInput) searchInput.value = "";
    if (clearBtn) clearBtn.hidden = true;
    syncTagChips();
  }

  /* ---------- 事件 ---------- */
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      if (clearBtn) clearBtn.hidden = !searchInput.value;
      state.page = 1; /* 换查询就回到第一页 */
      render();
    });
  }

  if (clearBtn && searchInput) {
    clearBtn.addEventListener("click", () => {
      clearAllFilters();
      render();
      searchInput.focus(); /* 焦点留在搜索框 */
    });
  }

  if (tagbar) {
    tagbar.addEventListener("click", (e) => {
      const chip = e.target.closest(".material-tagchip");
      if (!chip) return;
      const t = chip.getAttribute("data-tag");
      state.tag = state.tag === t ? null : t; /* 再点一次取消筛选 */
      syncTagChips();
      state.page = 1;
      render();
    });
  }

  /* 空结果里的「清空搜索 / 筛选」入口 */
  grid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='clear-filters']");
    if (!btn) return;
    clearAllFilters();
    render();
    if (searchInput) searchInput.focus();
  });

  /* 翻页。按钮在网格外，重渲染不碰它们，焦点自然留在按钮上；
     网格开头若已被滚出视野，就滚回来（fixed 导航的遮挡由 CSS
     的 scroll-margin-top 让位）。 */
  function goPage(delta) {
    const pageCount = Math.max(1, Math.ceil(filtered().length / PAGE_SIZE));
    const next = state.page + delta;
    if (next < 1 || next > pageCount) return;
    state.page = next;
    render();
    if (grid.getBoundingClientRect().top < 0) {
      grid.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
    }
  }

  if (prevBtn) prevBtn.addEventListener("click", () => goPage(-1));
  if (nextBtn) nextBtn.addEventListener("click", () => goPage(1));

  /* 没有素材时搜索/计数没有意义，收起来 */
  if (!MATERIALS.length && tools) tools.hidden = true;

  buildTagbar();
  render();
})();