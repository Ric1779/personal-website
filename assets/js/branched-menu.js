(function () {
  const MARK = 16;

  const roots = document.querySelectorAll("[data-branched-menu]");
  if (!roots.length) return;

  function parseItems(nav) {
    const script = nav.parentElement?.querySelector(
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

  function init(nav) {
    const items = parseItems(nav);
    if (!items.length) return;

    const nodes = [];
    const open = new Set();
    let active = null;

    function register(item, parent, depth) {
      const node = {
        item,
        parent,
        depth,
        id: item.value ?? item.label,
        kids: [],
      };
      node.kids = (item.children || []).map((kid) =>
        register(kid, node, depth + 1),
      );
      nodes.push(node);
      return node;
    }

    const top = items.map((item) => register(item, null, 0));
    const siblingsOf = (node) => (node.parent ? node.parent.kids : top);
    const contains = (node, target) =>
      node === target || node.kids.some((kid) => contains(kid, target));

    function closeBranch(node) {
      open.delete(node);
      node.kids.forEach(closeBranch);
    }

    function openBranch(node) {
      siblingsOf(node).forEach((sib) => {
        if (sib !== node) closeBranch(sib);
      });
      open.add(node);
    }

    function select(node) {
      active = node;
      for (let n = node.parent; n; n = n.parent) openBranch(n);
      siblingsOf(node).forEach((sib) => {
        if (sib !== node) closeBranch(sib);
      });
      if (node.kids.length) {
        if (open.has(node)) closeBranch(node);
        else open.add(node);
      }
      paint();
    }

    function makeButton(node, className) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = className;
      const label = document.createElement("span");
      label.className = "branched-menu__label";
      label.textContent = node.item.label;
      btn.appendChild(label);
      btn.addEventListener("click", () => select(node));
      node.button = btn;
      return btn;
    }

    function makeBody(node, container) {
      const body = document.createElement("div");
      body.className = "branched-menu__body";
      const fold = document.createElement("div");
      fold.className = "branched-menu__fold";
      const tree = document.createElement("div");
      tree.className = "branched-menu__tree";

      node.kids.forEach((kid, i) => {
        const row = document.createElement("div");
        row.className = "branched-menu__node";
        row.style.setProperty("--i", i);

        const stub = document.createElement("span");
        stub.className = "branched-menu__stub";
        row.appendChild(stub);
        if (i < node.kids.length - 1) {
          const rail = document.createElement("span");
          rail.className = "branched-menu__rail";
          row.appendChild(rail);
        }
        const elbow = document.createElement("span");
        elbow.className = "branched-menu__elbow";
        row.appendChild(elbow);

        [stub, row.querySelector(".branched-menu__rail"), elbow].forEach((el) =>
          el?.setAttribute("aria-hidden", "true"),
        );

        row.appendChild(
          makeButton(
            kid,
            kid.kids.length
              ? "branched-menu__item branched-menu__item--branch"
              : "branched-menu__item",
          ),
        );
        if (kid.kids.length) makeBody(kid, row);

        kid.row = row;
        kid.container = row;
        tree.appendChild(row);
      });

      fold.appendChild(tree);
      body.appendChild(fold);
      container.appendChild(body);
    }

    const marker = document.createElement("span");
    marker.className = "branched-menu__marker";
    marker.setAttribute("aria-hidden", "true");
    nav.appendChild(marker);

    top.forEach((node) => {
      const section = document.createElement("div");
      section.className = "branched-menu__section";
      section.appendChild(makeButton(node, "branched-menu__head"));
      if (node.kids.length) makeBody(node, section);
      node.container = section;
      nav.appendChild(section);
    });

    function isVisible(node) {
      for (let p = node.parent; p; p = p.parent) {
        if (!open.has(p)) return false;
      }
      return true;
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const foldMs =
      parseFloat(getComputedStyle(nav).getPropertyValue("--bm-fold")) || 300;
    let markerFrame = 0;
    let markerRunning = false;

    // Sections above the target are still folding when this runs, so the
    // marker re-reads the head position every frame until the fold settles.
    function placeMarker(glide) {
      const root = active ? top.find((n) => contains(n, active)) : null;
      cancelAnimationFrame(markerFrame);
      markerRunning = false;
      if (!root || !open.has(root)) {
        marker.removeAttribute("data-on");
        return;
      }

      const btn = root.button;
      const target = () => btn.offsetTop + (btn.offsetHeight - MARK) / 2;
      const from = parseFloat(marker.style.top) || target();
      const glideMs =
        glide && marker.hasAttribute("data-on") && !reduce.matches ? 220 : 0;
      const totalMs = Math.max(glideMs, reduce.matches ? 0 : foldMs) + 50;
      const start = performance.now();
      marker.setAttribute("data-on", "");

      const step = (now) => {
        const elapsed = now - start;
        const t = glideMs ? Math.min(1, elapsed / glideMs) : 1;
        const eased = 1 - Math.pow(1 - t, 3);
        marker.style.top = `${from + (target() - from) * eased}px`;
        if (elapsed < totalMs) {
          markerRunning = true;
          markerFrame = requestAnimationFrame(step);
        } else {
          markerRunning = false;
        }
      };
      step(start);
    }

    function paint() {
      nodes.forEach((node) => {
        const isOpen = node.kids.length > 0 && open.has(node);
        const onPath = Boolean(active) && contains(node, active);

        node.container.toggleAttribute("data-open", isOpen);
        if (node.kids.length) {
          node.button.setAttribute("aria-expanded", String(isOpen));
        }

        const isActive = node === active;
        node.button.toggleAttribute("data-active", isActive);
        if (isActive) node.button.setAttribute("aria-current", "true");
        else node.button.removeAttribute("aria-current");
        node.button.tabIndex = isVisible(node) ? 0 : -1;

        if (!node.row) return;
        const sibs = siblingsOf(node);
        const endIndex = sibs.findIndex((s) => active && contains(s, active));
        const index = sibs.indexOf(node);
        let reach = "";
        if (endIndex >= 0 && index < endIndex) reach = "pass";
        else if (index === endIndex && onPath) reach = "end";
        if (reach) node.row.setAttribute("data-reach", reach);
        else node.row.removeAttribute("data-reach");
      });
      paintToggle();
      placeMarker(true);
    }

    const branches = nodes.filter((node) => node.kids.length);
    const allOpen = () =>
      branches.length > 0 && branches.every((node) => open.has(node));

    const toggle = nav.parentElement?.querySelector(
      "[data-branched-menu-toggle]",
    );
    if (toggle) {
      toggle.hidden = !branches.length;
      toggle.addEventListener("click", () => {
        if (allOpen()) open.clear();
        else branches.forEach((node) => open.add(node));
        paint();
      });
    }

    function paintToggle() {
      if (!toggle) return;
      const expanded = allOpen();
      const label = expanded ? "Collapse all" : "Expand all";
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-label", label);
      toggle.title = label;
    }

    const ro = new ResizeObserver(() => {
      if (!markerRunning) placeMarker(false);
    });
    ro.observe(nav);

    paint();
  }

  roots.forEach(init);
})();
