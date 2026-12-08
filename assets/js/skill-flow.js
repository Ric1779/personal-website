(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const TOP_GAP = 36;
  const BAND_GAP = 64;
  const ROW_GAP = 40;
  const CELL_MIN = 200;
  const JITTER_X = 0.08;
  const JITTER_Y = 22;
  const ARROW_GAP = 5;
  const LEAVE_MS = 160;

  const roots = document.querySelectorAll("[data-skill-flow]");
  if (!roots.length) return;

  function parseItems(root) {
    const script = root.parentElement?.querySelector(
      "[data-branched-menu-items]",
    );
    if (!script) return [];
    try {
      const data = JSON.parse(script.textContent.trim());
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  // Seeded per label so the scattered layout is the same on every load.
  function jitterFor(label) {
    let h = 2166136261;
    for (let i = 0; i < label.length; i++) {
      h ^= label.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h >>>= 0;
    return {
      x: ((h & 0xffff) / 0xffff) * 2 - 1,
      y: (h >>> 16) / 0xffff,
    };
  }

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  function svg(tag, className) {
    const el = document.createElementNS(SVG_NS, tag);
    if (className) el.setAttribute("class", className);
    return el;
  }

  function init(root) {
    const items = parseItems(root);
    if (!items.length) return;

    const wires = svg("svg", "skill-flow__wires");
    wires.setAttribute("aria-hidden", "true");
    const topRow = document.createElement("div");
    topRow.className = "skill-flow__top";
    const stage = document.createElement("div");
    stage.className = "skill-flow__stage";
    root.append(wires, topRow, stage);

    // path[d] is the open node at depth d; bands[d] holds its children.
    const path = [];
    const bands = [];
    let active = null;

    function makeNode(item, depth, variant) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `skill-node skill-node--${variant}`;
      const label = document.createElement("span");
      label.textContent = item.label;
      btn.appendChild(label);

      const node = {
        item,
        depth,
        kids: item.children || [],
        button: btn,
        jitter: jitterFor(item.value ?? item.label),
      };
      if (node.kids.length) btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("click", () => select(node));
      return node;
    }

    const topNodes = items.map((item) => {
      const node = makeNode(item, 0, "top");
      topRow.appendChild(node.button);
      return node;
    });

    function leave(band) {
      const els = [
        ...band.nodes.map((n) => n.button),
        ...band.wires.map((w) => w.group),
      ];
      els.forEach((el) => {
        el.style.setProperty("--sf-from", getComputedStyle(el).opacity);
        el.setAttribute("data-leaving", "");
        if (el.tagName === "BUTTON") el.tabIndex = -1;
      });
      setTimeout(() => els.forEach((el) => el.remove()), LEAVE_MS);
    }

    function closeFrom(depth) {
      path.length = depth;
      bands.splice(depth).forEach(leave);
    }

    function openBand(parent) {
      path.push(parent);
      const band = { parent, nodes: [], wires: [] };
      parent.kids.forEach((item, i) => {
        const node = makeNode(item, parent.depth + 1, "child");
        node.button.style.setProperty("--i", i);
        node.button.setAttribute("data-enter", "");
        stage.appendChild(node.button);

        const group = svg("g", "skill-flow__wire");
        group.style.setProperty("--i", i);
        const line = svg("path", "skill-flow__wire-line");
        line.setAttribute("pathLength", "1");
        const head = svg("path", "skill-flow__wire-head");
        group.append(line, head);
        wires.appendChild(group);

        band.nodes.push(node);
        band.wires.push({ group, line, head });
      });
      bands.push(band);
    }

    function select(node) {
      const reopen = node.kids.length > 0 && path[node.depth] !== node;
      closeFrom(node.depth);
      if (reopen) openBand(node);
      active = node;
      paint();
      layout();
    }

    function paint() {
      const all = topNodes.concat(...bands.map((b) => b.nodes));
      all.forEach((node) => {
        const open = path[node.depth] === node;
        node.button.toggleAttribute("data-open", open);
        if (node.kids.length) {
          node.button.setAttribute("aria-expanded", String(open));
        }
        const isActive = node === active;
        node.button.toggleAttribute("data-active", isActive);
        if (isActive) node.button.setAttribute("aria-current", "true");
        else node.button.removeAttribute("aria-current");
      });

      bands.forEach((band, b) => {
        const next = path[b + 1];
        band.nodes.forEach((node, i) => {
          const { group } = band.wires[i];
          const dim = Boolean(next) && node !== next;
          group.toggleAttribute("data-path", node === next);
          group.toggleAttribute("data-dim", dim);
          node.button.toggleAttribute("data-dim", dim);
        });
      });
    }

    // offsetLeft/offsetTop ignore the pop-in transform, unlike getBoundingClientRect.
    function boxOf(el) {
      let x = 0;
      let y = 0;
      for (let e = el; e && e !== root; e = e.offsetParent) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    }

    function layout() {
      const W = stage.clientWidth;
      if (!W) return;
      const cols = Math.max(2, Math.floor(W / CELL_MIN));
      const cellW = W / cols;
      let y = bands.length ? TOP_GAP : 0;
      let bottom = 0;

      bands.forEach((band, b) => {
        if (b) y += BAND_GAP;
        const rows = Math.ceil(band.nodes.length / cols);
        const perRow = Math.ceil(band.nodes.length / rows);

        for (let r = 0; r < rows; r++) {
          const row = band.nodes.slice(r * perRow, (r + 1) * perRow);
          // Brick offset puts each row's cards over the gaps of the row above,
          // so arrows to lower rows pass between cards.
          const shift = (r % 2 ? 1 : -1) * cellW * 0.25;
          const start = (W - row.length * cellW) / 2 + shift;
          let rowH = 0;

          row.forEach((node, j) => {
            const { offsetWidth: w, offsetHeight: h } = node.button;
            const maxLeft = Math.max(0, W - w);
            const { x: ax, y: ay } = node.item;

            // Absolute "x"/"y" (px from the top-left of the area under the
            // top row) take the card out of the flow, so no other card moves.
            if (ax != null && ay != null) {
              node.button.style.left = `${clamp(Number(ax), 0, maxLeft)}px`;
              node.button.style.top = `${Number(ay)}px`;
              bottom = Math.max(bottom, Number(ay) + h);
              return;
            }

            const cx =
              start + (j + 0.5) * cellW + node.jitter.x * cellW * JITTER_X;
            const dy = node.jitter.y * JITTER_Y;
            node.button.style.left = `${clamp(cx - w / 2, 0, maxLeft)}px`;
            node.button.style.top = `${y + dy}px`;
            rowH = Math.max(rowH, dy + h);
          });
          y += rowH + (r < rows - 1 ? ROW_GAP : 0);
        }
      });

      stage.style.height = `${Math.max(y, bottom)}px`;
      drawWires();
    }

    function drawWires() {
      bands.forEach((band) => {
        const p = boxOf(band.parent.button);
        const pcx = p.x + p.w / 2;
        const y1 = p.y + p.h;

        band.nodes.forEach((node, i) => {
          // Optional per-node "arrow": { from, to, bend } in the shortcode JSON.
          // from/to: -1 (left edge) to 1 (right edge) of the parent/child card.
          const arrow = node.item.arrow || {};
          const c = boxOf(node.button);
          const x2 =
            c.x + c.w / 2 + clamp(Number(arrow.to) || 0, -1, 1) * (c.w / 2);
          const y2 = c.y - ARROW_GAP;
          const x1 =
            arrow.from != null
              ? pcx + clamp(Number(arrow.from), -1, 1) * (p.w / 2)
              : pcx + clamp((x2 - pcx) * 0.2, -p.w * 0.3, p.w * 0.3);
          // bend: one number, or [start, end] for an asymmetric curve.
          const bend = [].concat(arrow.bend ?? 0.5).map(Number);
          const k1 = Math.max(24, (y2 - y1) * bend[0]);
          const k2 = Math.max(24, (y2 - y1) * (bend[1] ?? bend[0]));
          const { line, head } = band.wires[i];
          line.setAttribute(
            "d",
            `M${x1} ${y1} C${x1} ${y1 + k1} ${x2} ${y2 - k2} ${x2} ${y2}`,
          );
          head.setAttribute(
            "d",
            `M${x2 - 5} ${y2 - 6} L${x2} ${y2} L${x2 + 5} ${y2 - 6}`,
          );
        });
      });
    }

    new ResizeObserver(() => layout()).observe(topRow);
    document.fonts?.ready.then(layout);
    paint();
  }

  roots.forEach(init);
})();
