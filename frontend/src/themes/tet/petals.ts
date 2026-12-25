// Cánh hoa mai (vàng) và hoa đào (hồng) rơi lững lờ, trả về hàm dừng.
export function startPetals(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  resize();

  const count = Math.min(45, Math.round(width / 30));
  const petals = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: 4 + Math.random() * 4,
    speed: 22 + Math.random() * 28,
    sway: 18 + Math.random() * 30,
    phase: Math.random() * Math.PI * 2,
    color: i % 2 ? "#ffc629" : "#ff8fb1",
  }));

  function draw(now: number) {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    ctx!.clearRect(0, 0, width, height);
    ctx!.globalAlpha = 0.85;
    for (const p of petals) {
      p.y += p.speed * dt;
      p.phase += dt;
      if (p.y > height + p.r) {
        p.y = -p.r;
        p.x = Math.random() * width;
      }
      ctx!.fillStyle = p.color;
      ctx!.beginPath();
      ctx!.ellipse(p.x + Math.sin(p.phase) * p.sway, p.y, p.r, p.r * 0.6, p.phase * 1.4, 0, Math.PI * 2);
      ctx!.fill();
    }
    frame = requestAnimationFrame(draw);
  }

  frame = requestAnimationFrame(draw);
  window.addEventListener("resize", resize);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", resize);
  };
}
