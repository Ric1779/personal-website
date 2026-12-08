(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const TOP_GAP = 36;
  const BAND_GAP = 64;
  const ROW_GAP = 40;
  const CELL_MIN = 200;
  const JITTER_X = 0.08;
  const JITTER_Y = 22;
  const ARROW_GAP = 5;
  const REVEAL_PAD = 24;
  // Keep in sync with --sf-back-* and the stage height transition in
  // skill-flow.css.
  const STAGE_MS = 300;
  const BACK_STEP = 110;
  const BACK_POP = 120;
  const BACK_DRAW = 140;
  const BACK_PAUSE = 140;

  // Hover jelly, tuned like the back-to-top button (top-link-jelly.js).
  // Each card grows by about the 8px the 40px button does, so small cards
  // get the button's full 20% swell and wide ones don't balloon.
  const GROW_PX = 8;
  const SWELL_MIN = 0.05;
  const SWELL_MAX = 0.2;
  const BARGE = 6;
  const SHRINK = 0.03;
  const JELLY = 1;
  const BOUNCE = 0.25;
  const STAGGER = 22;
  const STIFFNESS = 580;

  const roots = document.querySelectorAll("[data-skill-flow]");
  if (!roots.length) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) =>
    new Promise((resolve) => setTimeout(resolve, reduce ? 0 : ms));

  const spring = (k, mass, bounceAmount) => ({
    k,
    c: 2 * Math.sqrt(k * mass) * (1 - bounceAmount),
    m: mass,
  });

  const springsFor = (k) => ({
    x: spring(k, 0.9, BOUNCE),
    sx: spring(
      k * (1 + 0.24 * JELLY),
      0.9 - 0.1 * JELLY,
      Math.min(0.85, BOUNCE + 0.3 * JELLY),
    ),
    sy: spring(k * (1 - 0.14 * JELLY), 0.9 + 0.05 * JELLY, BOUNCE),
  });

  function integrate(value, velocity, target, spec, dt) {
    const x0 = value - target;
    const w0 = Math.sqrt(spec.k / spec.m);
    const zeta = spec.c / (2 * Math.sqrt(spec.k * spec.m));
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      const exp = Math.exp(-zeta * w0 * dt);
      const cos = Math.cos(wd * dt);
      const sin = Math.sin(wd * dt);
      const B = (velocity + zeta * w0 * x0) / wd;
      const x = exp * (x0 * cos + B * sin);
      const v =
        exp *
        ((-zeta * w0 * x0 + B * wd) * cos + (-zeta * w0 * B - x0 * wd) * sin);
      return { value: target + x, velocity: v };
    }
    const accel = (-spec.k * x0 - spec.c * velocity) / spec.m;
    const nextVelocity = velocity + accel * dt;
    return { value: value + nextVelocity * dt, velocity: nextVelocity };
  }

  // Uses the individual translate/scale properties so the pop-in keyframes,
  // which animate transform, never fight the springs.
  function paintJelly(j) {
    j.el.style.translate = `${j.x.toFixed(3)}px 0`;
    j.el.style.scale = `${j.sx.toFixed(4)} ${j.sy.toFixed(4)}`;
  }

  function jellySettled(j) {
    return (
      Math.abs(j.x - j.tx) < 0.05 &&
      Math.abs(j.sx - j.ts) < 0.001 &&
      Math.abs(j.sy - j.ts) < 0.001 &&
      Math.abs(j.vx) < 0.05 &&
      Math.abs(j.vsx) < 0.001 &&
      Math.abs(j.vsy) < 0.001
    );
  }

  const moving = new Set();
  let raf = 0;
  let last = 0;

  function tick(now) {
    if (!last) last = now;
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;

    moving.forEach((j) => {
      const elapsed = now - j.started;
      if (elapsed >= j.delay) {
        const x = integrate(j.x, j.vx, j.tx, j.springs.x, dt);
        j.x = x.value;
        j.vx = x.velocity;
        const sx = integrate(j.sx, j.vsx, j.ts, j.springs.sx, dt);
        j.sx = sx.value;
        j.vsx = sx.velocity;
      }
      if (elapsed >= j.delay + 50 * JELLY) {
        const sy = integrate(j.sy, j.vsy, j.ts, j.springs.sy, dt);
        j.sy = sy.value;
        j.vsy = sy.velocity;
      }
      if (jellySettled(j)) {
        j.x = j.tx;
        j.sx = j.sy = j.ts;
        j.vx = j.vsx = j.vsy = 0;
        moving.delete(j);
      }
      paintJelly(j);
    });

    raf = moving.size ? requestAnimationFrame(tick) : 0;
    if (!raf) last = 0;
  }

  function createJelly(el) {
    return {
      el,
      x: 0,
      sx: 1,
      sy: 1,
      vx: 0,
      vsx: 0,
      vsy: 0,
      tx: 0,
      ts: 1,
      started: 0,
      delay: 0,
      springs: springsFor(STIFFNESS),
    };
  }

  function aim(j, x, scale, k = STIFFNESS, delay = 0) {
    j.tx = x;
    j.ts = scale;
    j.springs = springsFor(k);
    j.started = performance.now();
    j.delay = delay;
    if (reduce) {
      j.x = x;
      j.sx = j.sy = scale;
      j.vx = j.vsx = j.vsy = 0;
      paintJelly(j);
      return;
    }
    moving.add(j);
    if (!raf) raf = requestAnimationFrame(tick);
  }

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

  const swellOf = (el) =>
    clamp(GROW_PX / (el.offsetWidth || 1), SWELL_MIN, SWELL_MAX);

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
        jelly: createJelly(btn),
      };
      if (node.kids.length) btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("click", () => select(node));

      if (variant === "child") {
        const update = (fn) => () => {
          fn();
          swellChild(node);
        };
        btn.addEventListener(
          "pointerenter",
          update(() => (node.pointed = true)),
        );
        btn.addEventListener(
          "pointerleave",
          update(() => (node.pointed = node.muted = false)),
        );
        // Mouse clicks focus the button too; only keyboard focus counts as hover.
        btn.addEventListener(
          "focus",
          update(() => (node.focused = btn.matches(":focus-visible"))),
        );
        btn.addEventListener(
          "blur",
          update(() => (node.focused = false)),
        );
      }
      return node;
    }

    // The clicked card and its open ancestors keep their hover look, like the
    // navbar icon of the current page, so the selected path can be traced.
    const selected = (node) => node === active || path.includes(node);

    // A just-deselected card stays muted until the pointer leaves it, so the
    // click visibly turns the hover look off.
    function swellChild(node) {
      const hover = !node.muted && (node.pointed || node.focused);
      const on = Boolean(hover || selected(node));
      if (node.button.hasAttribute("data-on") === on) return;
      node.button.toggleAttribute("data-on", on);
      aim(node.jelly, 0, on ? 1 + swellOf(node.button) : 1);
    }

    const topNodes = items.map((item) => {
      const node = makeNode(item, 0, "top");
      topRow.appendChild(node.button);
      return node;
    });

    // Top row behaves like the navbar icons: the hovered card swells and
    // pushes its neighbours aside, which shrink slightly.
    let hovered = -1;

    const restTop = () => topNodes.findIndex(selected);

    function hoverTop(index) {
      if (index === hovered) return;
      hovered = index;
      const rtl = getComputedStyle(topRow).direction === "rtl";
      const target = topNodes[index]?.button;
      const swell = target ? swellOf(target) : 0;
      const push = target ? (target.offsetWidth * swell) / 2 + BARGE : 0;

      topNodes.forEach((node, i) => {
        const on = i === index;
        node.button.toggleAttribute("data-on", on);
        const far = index < 0 ? 0 : Math.abs(i - index);
        const dir = index < 0 ? 0 : Math.sign(i - index) * (rtl ? -1 : 1);
        const scale = index < 0 ? 1 : on ? 1 + swell : 1 - SHRINK;
        const k = STIFFNESS * (1 - 0.12 * Math.min(far, 3));
        const delay = jellySettled(node.jelly) ? far * STAGGER : 0;
        aim(node.jelly, dir * push, scale, k, delay);
      });
    }

    topNodes.forEach((node, i) => {
      node.button.addEventListener("pointerenter", () => hoverTop(i));
      node.button.addEventListener("focus", () => {
        if (node.button.matches(":focus-visible")) hoverTop(i);
      });
    });
    topRow.addEventListener("pointerleave", () => hoverTop(restTop()));
    topRow.addEventListener("focusout", (event) => {
      if (!topRow.contains(event.relatedTarget)) hoverTop(restTop());
    });

    // Plays the band's entrance backwards: the last card pops out first, then
    // its arrow retracts, and so on back to the first card.
    function retract(band) {
      const n = band.nodes.length;
      band.nodes.forEach((node, i) => {
        const r = n - 1 - i;
        const { group } = band.wires[i];
        node.button.style.setProperty("--r", r);
        group.style.setProperty("--r", r);
        node.button.setAttribute("data-retract", "");
        group.setAttribute("data-retract", "");
        node.button.tabIndex = -1;
      });
      return wait((n - 1) * BACK_STEP + BACK_POP + BACK_DRAW).then(() => {
        band.nodes.forEach((node) => node.button.remove());
        band.wires.forEach((wire) => wire.group.remove());
      });
    }

    // Unwinds the open path one level at a time up to `depth`, deselecting
    // each parent after its band has folded away.
    async function collapseTo(depth, keep) {
      if (bands.length <= depth) return;
      if (active && active !== keep) {
        const wasLeaf = !path.includes(active);
        active = null;
        paint();
        if (wasLeaf) await wait(BACK_PAUSE);
      }
      while (bands.length > depth) {
        const band = bands[bands.length - 1];
        await retract(band);
        bands.pop();
        path.length = bands.length;
        if (band.parent === keep) break;
        paint();
        layout();
        await wait(BACK_PAUSE);
      }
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

    // Scrolls so a newly opened band's lowest card sits REVEAL_PAD above the
    // fixed bottom dock (or the viewport bottom without one), without pushing
    // its parent off the top. Waits for the stage to finish growing first, since
    // the page can't scroll past its current height.
    async function reveal(band) {
      await wait(STAGE_MS);
      if (!band.parent.button.isConnected || !bands.includes(band)) return;
      const bottom =
        stage.getBoundingClientRect().top +
        Math.max(
          ...band.nodes.map((n) => n.button.offsetTop + n.button.offsetHeight),
        );
      const dock = document
        .querySelector(".site-dock .profile-dock-panel")
        ?.getBoundingClientRect();
      const floor = dock?.height ? dock.top : window.innerHeight;
      const room = band.parent.button.getBoundingClientRect().top - REVEAL_PAD;
      const dy = Math.min(bottom + REVEAL_PAD - floor, room);
      if (Math.abs(dy) >= 1) {
        window.scrollBy({ top: dy, behavior: reduce ? "auto" : "smooth" });
      }
    }

    // Clicks during a collapse are held until it finishes; only the latest
    // one runs.
    let busy = false;
    let queued = null;

    async function select(node) {
      if (busy) {
        queued = node;
        return;
      }
      busy = true;
      // Clicking the selected card, or an open one, closes and deselects it.
      const deselect = node === active || path[node.depth] === node;
      await collapseTo(node.depth, node);
      if (deselect) {
        active = null;
        node.muted = true;
      } else {
        if (node.kids.length) openBand(node);
        active = node;
      }
      paint();
      layout();
      if (deselect && !node.depth) hoverTop(restTop());
      if (!deselect && node.kids.length) reveal(bands[bands.length - 1]);
      busy = false;

      const next = queued;
      queued = null;
      if (next?.button.isConnected) select(next);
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
          swellChild(node);
        });
      });

      if (!topRow.matches(":hover")) hoverTop(restTop());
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
