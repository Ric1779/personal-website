(function () {
  const group = document.querySelector(".jelly-radio");
  if (!group) return;

  const items = [...group.querySelectorAll(".jelly-radio__item")];
  const motions = items.map((item) =>
    item.querySelector(".jelly-radio__motion"),
  );
  if (items.length < 2 || motions.some((motion) => !motion)) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const swell = 0.2;
  const barge = 6;
  const shrink = 0.05;
  const jelly = 1;
  const bounce = 0.25;
  const stagger = 22;
  const stiffness = 580;

  const spring = (k, mass, bounceAmount) => ({
    k,
    c: 2 * Math.sqrt(k * mass) * (1 - bounceAmount),
    m: mass,
  });

  const state = items.map(() => ({
    x: 0,
    sx: 1,
    sy: 1,
    vx: 0,
    vsx: 0,
    vsy: 0,
    tx: 0,
    tsx: 1,
    tsy: 1,
    xDelay: 0,
    sxDelay: 0,
    syDelay: 0,
    started: 0,
    xSpring: spring(stiffness, 0.9, bounce),
    sxSpring: spring(stiffness, 0.9, bounce),
    sySpring: spring(stiffness, 0.9, bounce),
  }));

  const pageIndex = items.findIndex((item) => item.querySelector(".active"));
  let shown = pageIndex;
  let raf = 0;
  let last = 0;

  function paint(index) {
    const s = state[index];
    motions[index].style.transform =
      "translateX(" +
      s.x.toFixed(3) +
      "px) scale(" +
      s.sx.toFixed(4) +
      ", " +
      s.sy.toFixed(4) +
      ")";
  }

  function settled(s) {
    return (
      Math.abs(s.x - s.tx) < 0.05 &&
      Math.abs(s.sx - s.tsx) < 0.001 &&
      Math.abs(s.sy - s.tsy) < 0.001 &&
      Math.abs(s.vx) < 0.05 &&
      Math.abs(s.vsx) < 0.001 &&
      Math.abs(s.vsy) < 0.001
    );
  }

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

  function tick(now) {
    if (!last) last = now;
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    let moving = false;

    state.forEach((s, index) => {
      const elapsed = now - s.started;
      if (elapsed >= s.xDelay) {
        const next = integrate(s.x, s.vx, s.tx, s.xSpring, dt);
        s.x = next.value;
        s.vx = next.velocity;
      }
      if (elapsed >= s.sxDelay) {
        const next = integrate(s.sx, s.vsx, s.tsx, s.sxSpring, dt);
        s.sx = next.value;
        s.vsx = next.velocity;
      }
      if (elapsed >= s.syDelay) {
        const next = integrate(s.sy, s.vsy, s.tsy, s.sySpring, dt);
        s.sy = next.value;
        s.vsy = next.velocity;
      }
      if (settled(s)) {
        s.x = s.tx;
        s.sx = s.tsx;
        s.sy = s.tsy;
        s.vx = s.vsx = s.vsy = 0;
      } else {
        moving = true;
      }
      paint(index);
    });

    raf = moving ? requestAnimationFrame(tick) : 0;
    if (!raf) last = 0;
  }

  function start() {
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function apply(selected, instant) {
    shown = selected;
    const rtl = getComputedStyle(group).direction === "rtl";
    const widths = motions.map((motion) => motion.offsetWidth);
    const push =
      selected < 0 ? 0 : ((widths[selected] || 0) * swell) / 2 + barge;
    const now = performance.now();

    items.forEach((item, index) => {
      const on = index === selected;
      item.dataset.on = on ? "true" : "false";
      const s = state[index];
      const far = selected < 0 ? 0 : Math.abs(index - selected);
      const dir =
        selected < 0 ? 0 : Math.sign(index - selected) * (rtl ? -1 : 1);
      const x = dir * push;
      const scale = selected < 0 ? 1 : on ? 1 + swell : 1 - shrink;
      const k = stiffness * (1 - 0.12 * Math.min(far, 3));
      const inFlight =
        Math.abs(s.x - s.tx) > 0.05 ||
        Math.abs(s.sx - s.tsx) > 0.001 ||
        Math.abs(s.sy - s.tsy) > 0.001;
      const delay = instant || reduce || inFlight ? 0 : far * stagger;

      s.tx = x;
      s.tsx = scale;
      s.tsy = scale;
      s.xSpring = spring(k, 0.9, bounce);
      s.sxSpring = spring(
        k * (1 + 0.24 * jelly),
        0.9 - 0.1 * jelly,
        Math.min(0.85, bounce + 0.3 * jelly),
      );
      s.sySpring = spring(k * (1 - 0.14 * jelly), 0.9 + 0.05 * jelly, bounce);
      s.started = now;
      s.xDelay = delay;
      s.sxDelay = delay;
      s.syDelay = delay + (instant || reduce ? 0 : 50 * jelly);

      if (instant || reduce) {
        s.x = x;
        s.sx = scale;
        s.sy = scale;
        s.vx = s.vsx = s.vsy = 0;
        paint(index);
      }
    });

    if (!instant && !reduce) start();
  }

  function show(index) {
    if (index === shown) return;
    apply(index, false);
  }

  items.forEach((item, index) => {
    item.addEventListener("pointerenter", () => show(index));
    item.addEventListener("focusin", () => show(index));
  });

  group.addEventListener("pointerleave", () => show(pageIndex));
  group.addEventListener("focusout", (event) => {
    if (!group.contains(event.relatedTarget)) show(pageIndex);
  });

  apply(pageIndex, true);

  const observer = new ResizeObserver(() => apply(shown, true));
  observer.observe(group);
})();
