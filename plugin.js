/**
 * Bulk Sub-page Assigner — Thymer App Plugin (workspace-wide)
 * Version: 1.0.0
 *
 * Opens a native Thymer panel (custom panel type).
 *
 * In the panel you:
 *
 *   1. Pick a PARENT note from any collection that has Sub-pages enabled.
 *   2. See a filterable, checkbox list of candidate CHILDREN in that collection.
 *   3. Check rows to assign (or reparent); checked rows that are already children
 *      show “unassign parent” and Apply clears that link. Unchecked rows are unchanged.
 *
 * Uses `record.setSubPageOf(parentGuid)` and `record.getSubPageOf()`.
 *
 */
class Plugin extends AppPlugin {

  onLoad() {
    this._registered = [];
    this._PANEL_TYPE = "tspa-assign-subpages";

    try { this.ui.injectCSS(this._css()); } catch (e) { /* ok */ }

    try {
      this.ui.registerCustomPanelType(this._PANEL_TYPE, (panel) => {
        try {
          this._mountAssignerInPanel(panel);
        } catch (err) {
          console.error("[Bulk Sub-page Assigner] panel mount failed:", err);
          const el = panel.getElement();
          if (el) {
            el.textContent = "Couldn't load the assigner — see console.";
          }
        }
      });
    } catch (e) {
      console.warn("[Bulk Sub-page Assigner] registerCustomPanelType failed:", e);
    }

    const open = () => this._openAssignerPanel().catch(err => {
      console.error("[Bulk Sub-page Assigner]", err);
      this._flash("Couldn't open the picker — see console for details.");
    });

    try {
      this._registered.push(this.ui.addSidebarItem({
        label: "Assign sub-pages",
        icon: "ti-list",
        tooltip: "Bulk-assign children to a parent note",
        onClick: open,
      }));
    } catch (e) { console.warn("[Bulk Sub-page Assigner] sidebar add failed:", e); }

    try {
      this._registered.push(this.ui.addCommandPaletteCommand({
        label: "Assign sub-pages…",
        icon: "ti-list",
        onSelected: open,
      }));
    } catch (e) { console.warn("[Bulk Sub-page Assigner] cmdpal add failed:", e); }

    try {
      this._registered.push(this.ui.addStatusBarItem({
        icon: "ti-list",
        tooltip: "Bulk-assign sub-pages",
        onClick: open,
      }));
    } catch (e) { console.warn("[Bulk Sub-page Assigner] statusbar add failed:", e); }
  }

  onUnload() {
    for (const r of (this._registered || [])) {
      try { r.remove?.(); } catch (_) {}
    }
    this._registered = [];
  }

  // ---- main flow --------------------------------------------------------

  async _openAssignerPanel() {
    const collections = await this.data.getAllCollections();
    const recordIndex = [];

    for (const collection of collections) {
      try {
        if (typeof collection.hasSubPages === "function" && !collection.hasSubPages()) continue;
        const records = await collection.getAllRecords();
        const collGuid = collection.getGuid();
        const collName = collection.getName() || "";
        for (const r of records) {
          const title = r.getName() || "(untitled)";
          const fullTitle = `${collName} / ${title}`;
          recordIndex.push({
            guid: r.guid,
            title,
            fullTitle,
            titleLower: title.toLowerCase(),
            fullTitleLower: fullTitle.toLowerCase(),
            collectionGuid: collGuid,
            collectionName: collName,
            record: r,
          });
        }
      } catch (e) {
        console.warn("[Bulk Sub-page Assigner] failed to load collection:", e);
      }
    }

    if (recordIndex.length === 0) {
      this._flash(
        "No collections with Sub-pages enabled. Open a collection's settings " +
        "and enable Sub-pages first."
      );
      return;
    }

    const recordMap = new Map();
    recordIndex.forEach(r => recordMap.set(r.guid, r));

    recordIndex.sort((a, b) =>
      (a.collectionName || "").localeCompare(b.collectionName || "")
      || a.title.localeCompare(b.title)
    );

    this._tspaOpenPayload = { allRecords: recordIndex, recordMap };

    let panel = null;
    try {
      panel = await this.ui.createPanel();
    } catch (e) {
      console.warn("[Bulk Sub-page Assigner] createPanel failed:", e);
    }

    if (!panel) {
      this._flash("Couldn't open a Thymer panel.");
      return;
    }

    try {
      panel.navigateToCustomType(this._PANEL_TYPE);
    } catch (e) {
      console.warn("[Bulk Sub-page Assigner] navigateToCustomType failed:", e);
      try { this.ui.closePanel(panel); } catch (_) {}
      this._flash("Couldn't navigate to the assigner panel.");
    }
  }

  // ---- panel UI ---------------------------------------------------------

  _mountAssignerInPanel(panel) {
    const root = panel.getElement();
    if (!root) return;

    // Let .tspa-fill-host / .tspa-app resolve height: many panel hosts are block-level only.
    try {
      root.style.display = "flex";
      root.style.flexDirection = "column";
      root.style.flex = "1 1 0%";
      root.style.minHeight = "0";
      root.style.height = "100%";
    } catch (_) {}

    try { panel.setTitle("Assign sub-pages"); } catch (_) {}

    const payload = this._tspaOpenPayload;
    if (!payload || !payload.allRecords?.length) {
      root.innerHTML = `<style>${this._tspaEmbeddedPanelCss()}</style>
        <div class="tspa-fill-host"><div class="tspa-app"><p class="tspa-panel-empty">No data to show. Open the assigner from the sidebar again.</p></div></div>`;
      return;
    }

    const { allRecords, recordMap } = payload;

    const dd = document.createElement("div");
    dd.className = "tspa-dd-layer";
    dd.setAttribute("role", "listbox");
    dd.hidden = true;
    document.body.appendChild(dd);

    root.innerHTML = `<style>${this._tspaEmbeddedPanelCss()}</style>
      <div class="tspa-fill-host">
      <div class="tspa-app">
        <section class="tspa-sec" aria-labelledby="tspa-h-parent">
          <h2 class="tspa-h" id="tspa-h-parent">Parent</h2>
          <div class="tspa-pick" id="tspa-pick">
            <label class="tspa-sr" for="tspa-parent-q">Search parents</label>
            <input type="text" id="tspa-parent-q" class="tspa-inp" placeholder="Type to search…" autocomplete="off" spellcheck="false" />
          </div>
          <div class="tspa-sel" id="tspa-sel" hidden>
            <span class="tspa-chip" id="tspa-chip"></span>
            <button type="button" class="tspa-btn tspa-btn--ghost" id="tspa-change">Change</button>
          </div>
          <div class="tspa-parent-bar" id="tspa-parent-bar">
            <button type="button" class="tspa-btn" id="tspa-close-early">Close</button>
          </div>
        </section>
        <section class="tspa-sec tspa-sec--scroll" id="tspa-kids" hidden aria-labelledby="tspa-h-kids">
          <div class="tspa-kids-head">
            <h2 class="tspa-h" id="tspa-h-kids">Children</h2>
            <p class="tspa-sub">Same collection as parent. Checked rows are assigned (or reparented); checked rows already under this parent are unassigned on Apply.</p>
            <div class="tspa-tools">
              <label class="tspa-sr" for="tspa-filter">Filter</label>
              <input type="text" id="tspa-filter" class="tspa-inp tspa-inp--grow" placeholder="Filter by title…" autocomplete="off" spellcheck="false" />
              <span class="tspa-meta" id="tspa-count">0 selected</span>
            </div>
            <div class="tspa-act">
              <span class="tspa-stat" id="tspa-stat"></span>
              <div class="tspa-act-btns">
                <button type="button" class="tspa-btn" id="tspa-close">Close</button>
                <button type="button" class="tspa-btn tspa-btn--pri" id="tspa-apply" disabled>Apply</button>
              </div>
            </div>
          </div>
          <div class="tspa-tablewrap">
            <table class="tspa-tbl">
              <thead>
                <tr>
                  <th class="tspa-td-cb"><input type="checkbox" id="tspa-all" title="All visible" /></th>
                  <th>Title</th>
                  <th class="tspa-td-st">Status</th>
                </tr>
              </thead>
              <tbody id="tspa-tbody"></tbody>
            </table>
            <p class="tspa-none" id="tspa-none" hidden>No rows match.</p>
          </div>
        </section>
      </div>
      </div>`;

    const app = root.querySelector(".tspa-app");
    if (!app) return;
    const parentSearch = app.querySelector("#tspa-parent-q");
    const pickEl = app.querySelector("#tspa-pick");
    const selEl = app.querySelector("#tspa-sel");
    const chipEl = app.querySelector("#tspa-chip");
    const changeBtn = app.querySelector("#tspa-change");
    const kidsEl = app.querySelector("#tspa-kids");
    const filterInput = app.querySelector("#tspa-filter");
    const tbody = app.querySelector("#tspa-tbody");
    const noneEl = app.querySelector("#tspa-none");
    const selectAllCb = app.querySelector("#tspa-all");
    const countLabel = app.querySelector("#tspa-count");
    const statusLine = app.querySelector("#tspa-stat");
    const applyBtn = app.querySelector("#tspa-apply");
    const closeBtn = app.querySelector("#tspa-close");
    const closeEarlyBtn = app.querySelector("#tspa-close-early");
    const parentBar = app.querySelector("#tspa-parent-bar");

    this._wirePanelKeyboard(app, () => app.querySelector("#tspa-apply"));

    const parentQueryNorm = () => String(parentSearch.value).toLowerCase().replace(/\s+/g, " ").trim();
    const hitsForQuery = (q) => {
      if (!q) return [];
      const qCompact = q.replace(/\s/g, "");
      return allRecords
        .filter(r => {
          const ft = r.fullTitleLower.replace(/\s/g, "");
          return r.fullTitleLower.includes(q) || (qCompact.length && ft.includes(qCompact));
        })
        .slice(0, 16);
    };

    let highlightIdx = -1;

    const positionDd = () => {
      if (dd.hidden) return;
      const r = parentSearch.getBoundingClientRect();
      const pad = 6;
      const maxH = Math.max(100, window.innerHeight - r.bottom - pad - 8);
      dd.style.left = `${Math.max(8, r.left)}px`;
      dd.style.top = `${r.bottom + pad}px`;
      dd.style.width = `${Math.max(200, r.width)}px`;
      dd.style.maxHeight = `${maxH}px`;
    };

    const hideDd = () => {
      dd.hidden = true;
      dd.innerHTML = "";
      highlightIdx = -1;
    };

    const renderDd = () => {
      const q = parentQueryNorm();
      dd.innerHTML = "";
      if (!q) {
        hideDd();
        return;
      }
      const hits = hitsForQuery(q);
      if (!hits.length) {
        const p = document.createElement("div");
        p.className = "tspa-dd-note";
        p.textContent = "No matches";
        dd.appendChild(p);
        dd.hidden = false;
        positionDd();
        return;
      }
      hits.forEach((rec, i) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "tspa-dd-opt" + (i === highlightIdx ? " tspa-dd-opt--on" : "");
        row.textContent = rec.fullTitle;
        row.addEventListener("mousedown", (e) => { e.preventDefault(); choose(rec); });
        dd.appendChild(row);
      });
      dd.hidden = false;
      positionDd();
    };

    const onWinReposition = () => positionDd();
    window.addEventListener("resize", onWinReposition);
    window.addEventListener("scroll", onWinReposition, true);

    const onDocDown = (e) => {
      const t = e.target;
      if (dd.contains(t) || t === parentSearch) return;
      hideDd();
    };
    document.addEventListener("mousedown", onDocDown, true);

    const teardown = () => {
      window.removeEventListener("resize", onWinReposition);
      window.removeEventListener("scroll", onWinReposition, true);
      document.removeEventListener("mousedown", onDocDown, true);
      try { dd.remove(); } catch (_) {}
    };

    const closePanel = () => {
      teardown();
      try { this.ui.closePanel(panel); } catch (e) { console.warn(e); }
    };

    let parent = null;
    let rowData = [];

    const choose = (r) => {
      if (!r || !r.guid) return;
      parent = r;
      chipEl.textContent = r.fullTitle;
      pickEl.hidden = true;
      selEl.hidden = false;
      hideDd();
      kidsEl.hidden = false;
      if (parentBar) parentBar.hidden = true;
      applyBtn.disabled = false;
      buildChildren();
      setTimeout(() => filterInput.focus(), 0);
    };

    const clearParent = () => {
      parent = null;
      chipEl.textContent = "";
      selEl.hidden = true;
      pickEl.hidden = false;
      kidsEl.hidden = true;
      if (parentBar) parentBar.hidden = false;
      applyBtn.disabled = true;
      parentSearch.value = "";
      hideDd();
      parentSearch.focus();
      rowData = [];
    };

    parentSearch.addEventListener("input", () => { highlightIdx = -1; renderDd(); });
    parentSearch.addEventListener("focus", () => { renderDd(); });
    parentSearch.addEventListener("keydown", (e) => {
      const q = parentQueryNorm();
      const hits = hitsForQuery(q).slice(0, 16);
      const n = hits.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!n) return;
        highlightIdx = Math.min(n - 1, highlightIdx + 1);
        renderDd();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!n) return;
        highlightIdx = Math.max(0, highlightIdx - 1);
        renderDd();
      } else if (e.key === "Enter" && highlightIdx >= 0 && hits[highlightIdx]) {
        e.preventDefault();
        choose(hits[highlightIdx]);
      } else if (e.key === "Escape") {
        hideDd();
      }
    });
    changeBtn.addEventListener("click", clearParent);

    const buildChildren = () => {
      const candidates = allRecords.filter(r =>
        r.guid !== parent.guid && r.collectionGuid === parent.collectionGuid
      );

      rowData = candidates.map(r => {
        let currentParent = null;
        try { currentParent = r.record.getSubPageOf?.() || null; } catch (_) {}
        const currentParentGuid = currentParent ? currentParent.guid : null;
        const isAlready = currentParentGuid === parent.guid;

        let parentInfo = "";
        const parentMeta = currentParent ? recordMap.get(currentParent.guid) : null;

        if (isAlready) {
          parentInfo = "✓ already a child";
        } else if (parentMeta) {
          parentInfo = `child of: ${parentMeta.fullTitle}`;
        } else if (currentParent) {
          parentInfo = `child of: ${currentParent.getName?.() || "(unknown)"}`;
        }

        return {
          ...r,
          checked: false,
          isAlreadyChild: isAlready,
          currentParentGuid,
          parentInfo,
        };
      });

      rowData.sort((a, b) => {
        if (a.isAlreadyChild !== b.isAlreadyChild) return a.isAlreadyChild ? -1 : 1;
        return a.title.localeCompare(b.title);
      });

      filterInput.value = "";
      renderList();
    };

    const childFilterNorm = () => filterInput.value.toLowerCase().replace(/\s+/g, " ").trim();
    const rowMatchesFilter = (r) => {
      const f = childFilterNorm();
      if (!f) return true;
      const fCompact = f.replace(/\s/g, "");
      const ft = r.fullTitleLower.replace(/\s/g, "");
      return r.fullTitleLower.includes(f) || (fCompact.length && ft.includes(fCompact));
    };

    const paintStatusCell = (cell, rd) => {
      cell.classList.remove("tspa-ok", "tspa-warn", "tspa-unassign-pend", "tspa-assign-pend");
      cell.replaceChildren();
      if (rd.isAlreadyChild && rd.checked) {
        cell.classList.add("tspa-unassign-pend");
        const row = document.createElement("span");
        row.className = "tspa-status-ico-row";
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "tspa-status-tri");
        svg.setAttribute("viewBox", "0 0 8 10");
        svg.setAttribute("width", "8");
        svg.setAttribute("height", "10");
        svg.setAttribute("aria-hidden", "true");
        const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        poly.setAttribute("points", "0,0 8,5 0,10");
        poly.setAttribute("fill", "currentColor");
        svg.appendChild(poly);
        row.appendChild(svg);
        row.appendChild(document.createTextNode(" unassign parent"));
        cell.appendChild(row);
        return;
      }
      if (rd.checked && !rd.isAlreadyChild) {
        cell.classList.add("tspa-assign-pend");
        const row = document.createElement("span");
        row.className = "tspa-status-ico-row";
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "tspa-status-go");
        svg.setAttribute("viewBox", "0 0 12 12");
        svg.setAttribute("width", "12");
        svg.setAttribute("height", "12");
        svg.setAttribute("aria-hidden", "true");
        const circ = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circ.setAttribute("cx", "6");
        circ.setAttribute("cy", "6");
        circ.setAttribute("r", "5");
        circ.setAttribute("fill", "none");
        circ.setAttribute("stroke", "currentColor");
        circ.setAttribute("stroke-width", "1.25");
        const tri = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        tri.setAttribute("points", "4.2,3.8 8.8,6 4.2,8.2");
        tri.setAttribute("fill", "currentColor");
        svg.appendChild(circ);
        svg.appendChild(tri);
        row.appendChild(svg);
        row.appendChild(document.createTextNode(" assign parent"));
        cell.appendChild(row);
        return;
      }
      cell.textContent = rd.parentInfo;
      if (rd.isAlreadyChild) cell.classList.add("tspa-ok");
      else if (rd.currentParentGuid) cell.classList.add("tspa-warn");
    };

    const renderList = () => {
      tbody.innerHTML = "";
      const visible = rowData.filter(rowMatchesFilter);
      noneEl.hidden = visible.length !== 0;

      const frag = document.createDocumentFragment();
      for (const rd of visible) {
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td class="tspa-td-cb"><input type="checkbox" /></td>
          <td class="tspa-td-title"></td>
          <td class="tspa-td-status"></td>
        `;
        const cb = tr.querySelector("input");
        cb.checked = rd.checked;
        tr.querySelector(".tspa-td-title").textContent = rd.fullTitle;
        const statusCell = tr.querySelector(".tspa-td-status");
        paintStatusCell(statusCell, rd);

        cb.addEventListener("change", () => {
          rd.checked = cb.checked;
          paintStatusCell(statusCell, rd);
          updateCount();
          syncSelectAll();
        });
        tr.addEventListener("click", e => {
          if (e.target.tagName !== "INPUT") {
            cb.checked = !cb.checked;
            cb.dispatchEvent(new Event("change"));
          }
        });
        frag.appendChild(tr);
      }
      tbody.appendChild(frag);
      updateCount();
      syncSelectAll();
    };

    const updateCount = () => {
      const total = rowData.filter(r => r.checked).length;
      const pg = parent.guid;
      const willAssign = rowData.filter(r => r.checked && r.currentParentGuid !== pg).length;
      const willUnassign = rowData.filter(r => r.checked && r.currentParentGuid === pg).length;
      const parts = [`${total} selected`];
      if (willAssign) parts.push(`${willAssign} to assign`);
      if (willUnassign) parts.push(`${willUnassign} to unassign`);
      countLabel.textContent = parts.join("  ·  ");
    };

    const syncSelectAll = () => {
      const visible = rowData.filter(rowMatchesFilter);
      if (!visible.length) { selectAllCb.checked = false; selectAllCb.indeterminate = false; return; }
      const checkedCount = visible.filter(r => r.checked).length;
      selectAllCb.checked = checkedCount === visible.length;
      selectAllCb.indeterminate = checkedCount > 0 && checkedCount < visible.length;
    };

    selectAllCb.addEventListener("change", () => {
      const visible = rowData.filter(rowMatchesFilter);
      visible.forEach(r => { r.checked = selectAllCb.checked; });
      renderList();
    });
    filterInput.addEventListener("input", renderList);

    closeBtn.addEventListener("click", closePanel);
    if (closeEarlyBtn) closeEarlyBtn.addEventListener("click", closePanel);

    applyBtn.addEventListener("click", () => {
      if (!parent) return;
      applyBtn.disabled = true;
      statusLine.textContent = "Working…";

      const parentGuid = parent.guid;
      const toUnassign = rowData.filter(
        r => r.checked && r.currentParentGuid === parentGuid
      );
      const toAssign = rowData.filter(
        r => r.checked && r.currentParentGuid !== parentGuid
      );

      let ok = 0, fail = 0;
      const failures = [];

      for (const rd of toUnassign) {
        try {
          const success = rd.record.setSubPageOf(null);
          if (success) ok++;
          else { fail++; failures.push(`${rd.title}: setSubPageOf(null) rejected`); }
        } catch (err) { fail++; failures.push(`${rd.title}: ${err.message || err}`); }
      }
      for (const rd of toAssign) {
        try {
          const success = rd.record.setSubPageOf(parentGuid);
          if (success) ok++;
          else { fail++; failures.push(`${rd.title}: setSubPageOf rejected (cycle? sub-pages disabled?)`); }
        } catch (err) { fail++; failures.push(`${rd.title}: ${err.message || err}`); }
      }

      if (failures.length) console.warn("[Bulk Sub-page Assigner] Failures:", failures);

      if (fail === 0) {
        statusLine.textContent = `Done — updated ${ok} note${ok === 1 ? "" : "s"}.`;
        setTimeout(closePanel, 700);
      } else {
        statusLine.innerHTML =
          `<span class="tspa-warn">Done with errors</span>: ${ok} ok, ${fail} failed. See console.`;
        applyBtn.disabled = false;
      }
    });

    setTimeout(() => parentSearch.focus(), 0);
  }

  /**
   * Space: Thymer often handles Space at a higher level; stopPropagation from text
   * fields so typed spaces reach the input. Cmd/Ctrl+Enter: run Apply when enabled.
   */
  _wirePanelKeyboard(root, getApplyBtn) {
    root.addEventListener("keydown", (e) => {
      const t = e.target;
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        const btn = getApplyBtn();
        if (btn && !btn.disabled) {
          e.preventDefault();
          btn.click();
        }
        return;
      }
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return;
      if (!root.contains(t)) return;
      if (e.key === " " || e.code === "Space") {
        e.stopPropagation();
      }
    });
  }

  // ---- helpers ----------------------------------------------------------

  _flash(msg) {
    try {
      this.ui.addToaster({
        title: "Sub-page Assigner",
        message: msg,
        dismissible: true,
        autoDestroyTime: 4000,
      });
      return;
    } catch (_) { /* fall through to inline banner */ }

    const el = document.createElement("div");
    el.className = "tspa-flash";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  // ---- styles (thymer-tagrename pattern: panel UI CSS lives in <style> inside the panel) ----

  _tspaEmbeddedPanelCss() {
    return `
      .tspa-app * { box-sizing: border-box; }
      /* basis 0% so height follows the panel host, not the table’s content (else inner scroll never kicks in). */
      .tspa-fill-host {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        width: 100%;
        min-height: 0;
        height: 100%;
        max-height: 100%;
      }
      .tspa-app {
        width: 100%;
        max-width: 880px;
        margin: 0 auto;
        flex: 1 1 0%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        padding: 12px 16px 14px;
        font: inherit;
        line-height: 1.45;
        color: var(--theme-text-primary, var(--fg-1, #111));
        background: var(--theme-background-primary, var(--bg-panel, var(--bg-1, #fff)));
      }
      .tspa-panel-empty { margin: 0; color: var(--theme-text-secondary, var(--fg-2, #666)); }

      .tspa-dd-layer {
        position: fixed;
        z-index: 999999;
        margin: 0;
        padding: 4px 0;
        overflow-y: auto;
        list-style: none;
        background: var(--theme-background-primary, var(--bg-panel, var(--bg-1, #fff)));
        color: var(--theme-text-primary, var(--fg-1, #111));
        border: 1px solid var(--theme-border, var(--border-1, rgba(127,127,127,0.28)));
        border-radius: 10px;
        box-shadow: 0 16px 48px rgba(0,0,0,0.22);
        font: inherit;
      }
      .tspa-dd-layer[hidden] { display: none !important; }
      .tspa-dd-opt {
        display: block; width: 100%;
        padding: 9px 14px;
        border: none; background: transparent;
        text-align: left; font: inherit; font-size: 0.92rem;
        cursor: pointer; color: inherit;
      }
      .tspa-dd-opt:hover, .tspa-dd-opt--on { background: var(--bg-hover, rgba(127,127,127,0.12)); }
      .tspa-dd-note { padding: 10px 14px; font-size: 0.88rem; color: var(--theme-text-secondary, var(--fg-2, #666)); }

      .tspa-sr {
        position: absolute;
        left: 0; top: 0;
        width: 1px; height: 1px;
        padding: 0; margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap; border: 0;
      }
      .tspa-sec { flex-shrink: 0; padding-bottom: 8px; border-bottom: 1px solid var(--theme-border, rgba(127,127,127,0.15)); }
      /* Same flex chain as overlay dialog: section grows; only list scrolls. */
      .tspa-sec--scroll {
        flex: 1 1 0%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        border-bottom: none;
        padding-bottom: 0;
        overflow: hidden;
      }
      .tspa-sec--scroll[hidden] { display: none !important; }
      .tspa-kids-head {
        flex-shrink: 0;
      }

      .tspa-h { margin: 0 0 6px; font-size: 0.78rem; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--theme-text-secondary, var(--fg-2, #666)); }
      .tspa-sub { margin: 0 0 10px; font-size: 0.86rem; color: var(--theme-text-secondary, var(--fg-2, #666)); }

      .tspa-inp {
        width: 100%;
        padding: 9px 11px;
        border-radius: 8px;
        border: 1px solid var(--theme-border, var(--border-1, rgba(127,127,127,0.28)));
        background-color: var(--input-bg-color, var(--theme-background-secondary, rgba(127,127,127,0.08)));
        color: #fff;
        caret-color: #fff;
        font: inherit;
        font-size: 0.95rem;
        -webkit-appearance: none;
        appearance: none;
      }
      .tspa-inp::placeholder {
        color: rgba(255, 255, 255, 0.55);
      }
      .tspa-inp:focus {
        outline: 2px solid var(--theme-accent, var(--accent, #4f8cff));
        outline-offset: 0;
        border-color: transparent;
      }
      .tspa-inp--grow { flex: 1 1 180px; min-width: 140px; }

      .tspa-pick { position: relative; max-width: 100%; }
      .tspa-tools { position: relative; }
      .tspa-sel {
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        margin-top: 10px;
      }
      .tspa-sel[hidden] { display: none !important; }
      .tspa-pick[hidden] { display: none !important; }
      .tspa-chip {
        padding: 5px 11px;
        border-radius: 8px;
        font-size: 0.92rem; font-weight: 500;
        background: var(--accent-bg, rgba(96,165,250,0.18));
        color: var(--accent-fg, inherit);
      }

      .tspa-tools {
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        margin-bottom: 0;
      }
      .tspa-meta { font-size: 0.82rem; color: var(--theme-text-secondary, var(--fg-2, #666)); white-space: nowrap; }

      .tspa-parent-bar {
        flex-shrink: 0;
        margin-top: 14px;
        display: flex;
        justify-content: flex-start;
      }
      .tspa-act {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
        margin-top: 10px;
      }
      .tspa-act-btns {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        justify-content: flex-start;
      }

      .tspa-tablewrap {
        flex: 1 1 0%;
        min-height: 0;
        overflow: auto;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        border: 1px solid var(--theme-border, rgba(127,127,127,0.18));
        border-radius: 10px;
      }
      .tspa-tbl { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
      .tspa-tbl thead th {
        position: sticky; top: 0;
        z-index: 1;
        background: var(--theme-background-primary, var(--bg-panel, var(--bg-1, #fff)));
        text-align: left;
        padding: 8px 10px;
        font-size: 0.68rem;
        font-weight: 650;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--theme-text-secondary, var(--fg-2, #666));
        border-bottom: 1px solid var(--theme-border, rgba(127,127,127,0.15));
      }
      .tspa-td-cb { width: 38px; text-align: center; }
      .tspa-td-st {
        width: 34%;
        font-size: 0.84rem;
        color: var(--theme-text-secondary, var(--fg-2, #666));
      }
      .tspa-tbl td { padding: 8px 10px; border-bottom: 1px solid var(--theme-border, rgba(127,127,127,0.08)); }
      .tspa-tbl tbody tr { cursor: pointer; }
      .tspa-tbl tbody tr:hover { background: var(--bg-hover, rgba(127,127,127,0.06)); }
      .tspa-ok { color: var(--success, #2c8a2c); }
      .tspa-warn { color: var(--warning, #b07b00); }
      .tspa-unassign-pend { color: var(--warning, #b07b00); }
      .tspa-assign-pend { color: var(--success, #2c8a2c); }
      .tspa-status-ico-row {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        vertical-align: middle;
      }
      .tspa-status-tri {
        flex-shrink: 0;
        display: block;
        margin-top: 1px;
      }
      .tspa-status-go {
        flex-shrink: 0;
        display: block;
      }

      .tspa-none { margin: 0; padding: 28px; text-align: center; color: var(--theme-text-secondary, var(--fg-2, #666)); font-size: 0.9rem; }

      .tspa-stat {
        font-size: 0.84rem;
        color: var(--theme-text-secondary, var(--fg-2, #666));
        min-height: 1.25em;
      }

      .tspa-btn {
        padding: 8px 14px;
        border-radius: 8px;
        border: 1px solid var(--theme-border, rgba(127,127,127,0.28));
        background: var(--bg-button, transparent);
        color: inherit;
        font: inherit;
        font-size: 0.9rem;
        cursor: pointer;
      }
      .tspa-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .tspa-btn--ghost { background: transparent; }
      .tspa-btn--ghost:hover { background: var(--bg-hover, rgba(127,127,127,0.1)); }
      .tspa-btn--pri {
        border-color: var(--theme-accent, var(--accent, #4f8cff));
        background: var(--theme-accent, var(--accent, #4f8cff));
        color: #fff;
        font-weight: 550;
      }
      .tspa-btn--pri:hover:not(:disabled) { filter: brightness(1.06); }
    `;
  }

  _css() {
    return `
      .tspa-flash {
        position: fixed; bottom: 24px; left: 50%;
        transform: translateX(-50%);
        background: var(--bg-panel, #222); color: var(--fg-1, #fff);
        padding: 10px 16px; border-radius: 8px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.3);
        z-index: 100000; font-size: 0.92rem;
      }
    `;
  }
}
