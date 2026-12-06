(function () {
  const link = document.getElementById("top-link");
  if (!link) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const swell = 0.2;
  const jelly = 1;
  const bounce = 0.25;
  const stiffness = 580;

  const spring = (k, mass, bounceAmount) => ({
    k,
    c: 2 * Math.sqrt(k * mass) * (1 - bounceAmount),
    m: mass,
  });

  const sxSpring = spring(
    stiffness * (1 + 0.24 * jelly),
    0.9 - 0.1 * jelly,
    Math.min(0.85, bounce + 0.3 * jelly),
  );
  const sySpring = spring(stiffness * (1 - 0.14 * jelly), 0.9 + 0.05 * jelly, bounce);
  const syDelay = 50 * jelly;

  const s = { sx: 1, sy: 1, vsx: 0, vsy: 0, target: 1, started: 0 };
  let raf = 0;
  let last = 0;

  function paint() {
    link.style.scale = s.sx.toFixed(4) + " " + s.sy.toFixed(4);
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

    const x = integrate(s.sx, s.vsx, s.target, sxSpring, dt);
    s.sx = x.value;
    s.vsx = x.velocity;
    if (now - s.started >= syDelay) {
      const y = integrate(s.sy, s.vsy, s.target, sySpring, dt);
      s.sy = y.value;
      s.vsy = y.velocity;
    }

    const settled =
      Math.abs(s.sx - s.target) < 0.001 &&
      Math.abs(s.sy - s.target) < 0.001 &&
      Math.abs(s.vsx) < 0.001 &&
      Math.abs(s.vsy) < 0.001;
    if (settled) {
      s.sx = s.sy = s.target;
      s.vsx = s.vsy = 0;
    }
    paint();

    raf = settled ? 0 : requestAnimationFrame(tick);
    if (!raf) last = 0;
  }

  function set(on) {
    link.dataset.on = on ? "true" : "false";
    s.target = on ? 1 + swell : 1;
    s.started = performance.now();
    if (reduce) {
      s.sx = s.sy = s.target;
      paint();
      return;
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }

  link.addEventListener("pointerenter", () => set(true));
  link.addEventListener("pointerleave", () => set(false));
  link.addEventListener("focus", () => set(true));
  link.addEventListener("blur", () => set(false));
})();
