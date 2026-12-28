import React, { useEffect, useRef } from "react";

// A live radial view of the five reward levels. Members appear ring by ring,
// and reward pulses travel inward from the network to "You" at the centre.
const BRANCHING = [3, 3, 2, 2, 2];
const RATES = ["10%", "5%", "2%", "2%", "1%"];
const COLORS = ["#4cff6a", "#4cff6a", "#3ee6a8", "#36d3e0", "#5aa8ff", "#8f9bff"];
const NODE_SIZE = [10, 5.5, 4, 3.2, 2.6, 2.1];

function buildTree() {
  const nodes = [{ level: 0, angle: 0, parent: -1, born: 0, jitter: 1 }];
  const spans = { 0: [0, Math.PI * 2] };
  let frontier = [0];
  BRANCHING.forEach((count, index) => {
    const next = [];
    frontier.forEach((parentId) => {
      const [start, end] = spans[parentId];
      const step = (end - start) / count;
      for (let k = 0; k < count; k++) {
        const id = nodes.length;
        spans[id] = [start + step * k, start + step * (k + 1)];
        nodes.push({
          level: index + 1,
          angle: start + step * (k + 0.5) + (Math.random() - 0.5) * step * 0.35,
          parent: parentId,
          born: 0.35 + index * 0.85 + Math.random() * 0.9,
          jitter: 1 + (Math.random() - 0.5) * 0.09,
        });
        next.push(id);
      }
    });
    frontier = next;
  });
  return nodes;
}

export default function NetworkCanvas() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nodes = buildTree();
    const pulses = [];
    let width = 0, height = 0, cx = 0, cy = 0, radius = 0;
    let rotation = 0, start = performance.now(), last = start, nextPulse = 0;
    let hoverLevel = 0, rootFlash = 0, frame = 0, visible = true;

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = box.width; height = box.height;
      canvas.width = width * dpr; canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = width / 2; cy = height / 2;
      radius = Math.min(width, height) / 2 - 26;
      if (reduce) draw(99);
    };

    const position = (node) => {
      const r = (radius * node.level / BRANCHING.length) * node.jitter;
      return [cx + Math.cos(node.angle + rotation) * r, cy + Math.sin(node.angle + rotation) * r];
    };

    const spawnPulse = (time) => {
      const candidates = nodes.filter((n) => n.level >= 2 && time > n.born + 0.6);
      if (!candidates.length) return;
      let id = nodes.indexOf(candidates[Math.floor(Math.random() * candidates.length)]);
      const path = [];
      while (id !== -1) { path.push(id); id = nodes[id].parent; }
      pulses.push({ path, t: 0, speed: 1.6 + Math.random() * 1.2 });
    };

    function draw(time) {
      ctx.clearRect(0, 0, width, height);

      // Level rings with their reward rates.
      for (let level = 1; level <= BRANCHING.length; level++) {
        const r = radius * level / BRANCHING.length;
        const on = hoverLevel === level;
        ctx.beginPath();
        ctx.setLineDash(on ? [] : [2, 6]);
        ctx.strokeStyle = on ? "rgba(76,255,106,.55)" : "rgba(255,255,255,.08)";
        ctx.lineWidth = on ? 1.4 : 1;
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Connections.
      nodes.forEach((node) => {
        if (node.parent < 0) return;
        const grow = Math.min(1, Math.max(0, (time - node.born) / 0.7));
        if (!grow) return;
        const [x1, y1] = position(nodes[node.parent]);
        const [x2, y2] = position(node);
        const lit = hoverLevel === node.level;
        ctx.strokeStyle = lit ? "rgba(76,255,106,.4)" : `rgba(120,200,150,${0.16 * grow})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + (x2 - x1) * grow, y1 + (y2 - y1) * grow);
        ctx.stroke();
      });

      // Members.
      nodes.forEach((node) => {
        const grow = node.level === 0 ? 1 : Math.min(1, Math.max(0, (time - node.born - 0.4) / 0.5));
        if (!grow) return;
        const [x, y] = position(node);
        const lit = hoverLevel === node.level;
        ctx.globalAlpha = lit || !hoverLevel ? 1 : 0.45;
        ctx.fillStyle = COLORS[node.level];
        ctx.beginPath();
        ctx.arc(x, y, NODE_SIZE[node.level] * grow * (lit ? 1.25 : 1), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      });

      // Reward pulses moving toward the centre.
      pulses.forEach((pulse) => {
        const seg = Math.floor(pulse.t);
        const frac = pulse.t - seg;
        const a = position(nodes[pulse.path[seg]]);
        const b = position(nodes[pulse.path[Math.min(seg + 1, pulse.path.length - 1)]]);
        const x = a[0] + (b[0] - a[0]) * frac, y = a[1] + (b[1] - a[1]) * frac;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 9);
        glow.addColorStop(0, "rgba(255,226,120,.95)");
        glow.addColorStop(1, "rgba(255,196,76,0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      });

      // Rate labels on top of everything else.
      for (let level = 1; level <= BRANCHING.length; level++) {
        const r = radius * level / BRANCHING.length;
        const on = hoverLevel === level;
        ctx.font = `${on ? 700 : 600} 11px Manrope, sans-serif`;
        ctx.textAlign = "center";
        const label = `L${level} · ${RATES[level - 1]}`;
        const lw = ctx.measureText(label).width + 14;
        ctx.fillStyle = on ? "#4cff6a" : "rgba(8,13,10,.92)";
        ctx.beginPath();
        ctx.roundRect(cx - lw / 2, cy - r - 9, lw, 18, 9);
        ctx.fill();
        ctx.fillStyle = on ? "#06100a" : "rgba(214,226,217,.7)";
        ctx.fillText(label, cx, cy - r + 4);
      }

      // "You" at the centre.
      const ring = 18 + rootFlash * 14;
      ctx.strokeStyle = `rgba(76,255,106,${0.25 + rootFlash * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, ring, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#4cff6a";
      ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#06100a";
      ctx.font = "800 9px Manrope, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("YOU", cx, cy + 3);
    }

    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const time = (now - start) / 1000;
      rotation += dt * 0.035;
      rootFlash = Math.max(0, rootFlash - dt * 1.8);
      if (time > nextPulse) { spawnPulse(time); nextPulse = time + 0.35 + Math.random() * 0.5; }
      for (let i = pulses.length - 1; i >= 0; i--) {
        pulses[i].t += dt * pulses[i].speed;
        if (pulses[i].t >= pulses[i].path.length - 1) { pulses.splice(i, 1); rootFlash = 1; }
      }
      draw(time);
      if (visible) frame = requestAnimationFrame(tick);
    };

    const onMove = (event) => {
      const box = canvas.getBoundingClientRect();
      const d = Math.hypot(event.clientX - box.left - cx, event.clientY - box.top - cy);
      const level = Math.round(d / (radius / BRANCHING.length));
      hoverLevel = level >= 1 && level <= BRANCHING.length ? level : 0;
      if (reduce) draw(99);
    };
    const onLeave = () => { hoverLevel = 0; if (reduce) draw(99); };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);

    // Pause the animation while the hero is off screen.
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !reduce) { last = performance.now(); frame = requestAnimationFrame(tick); }
      else cancelAnimationFrame(frame);
    });
    io.observe(canvas);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={ref} className="network-canvas" aria-label="Animated diagram of five reward levels around your wallet" role="img" />;
}
