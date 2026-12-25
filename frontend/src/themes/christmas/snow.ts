// Vẽ tuyết rơi lên 1 canvas phủ màn hình, trả về hàm dừng. Nền trang gần trắng nên bông tuyết
// dùng tông xanh băng (không dùng trắng) để còn nhìn thấy.
export function startSnow(canvas: HTMLCanvasElement): () => void {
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

  // Màn hình càng hẹp càng ít bông để đỡ rối và đỡ tốn pin.
  const count = Math.min(110, Math.round(width / 13));
  const flakes = Array.from({ length: count }, (_, i) => {
    const crystal = i % 6 === 0;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      r: crystal ? 4 + Math.random() * 3 : 1.2 + Math.random() * 2,
      speed: 18 + Math.random() * 32, // px/giây
      sway: 8 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.45 + Math.random() * 0.4,
      crystal,
    };
  });

  function draw(now: number) {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    ctx!.clearRect(0, 0, width, height);
    for (const f of flakes) {
      f.y += f.speed * dt;
      f.phase += dt;
      if (f.y > height + f.r) {
        f.y = -f.r;
        f.x = Math.random() * width;
      }
      const x = f.x + Math.sin(f.phase) * f.sway;
      ctx!.globalAlpha = f.alpha;
      if (f.crystal) {
        ctx!.strokeStyle = "#7fb0e0";
        ctx!.lineWidth = 1;
        ctx!.beginPath();
        for (let arm = 0; arm < 3; arm++) {
          const angle = (Math.PI / 3) * arm + f.phase * 0.3;
          const dx = Math.cos(angle) * f.r;
          const dy = Math.sin(angle) * f.r;
          ctx!.moveTo(x - dx, f.y - dy);
          ctx!.lineTo(x + dx, f.y + dy);
        }
        ctx!.stroke();
      } else {
        ctx!.fillStyle = "#a9cbee";
        ctx!.beginPath();
        ctx!.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx!.fill();
      }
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
