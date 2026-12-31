"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const text = (zh, en) => english ? en : zh;
  const presets = [...document.querySelectorAll("[data-t]")];
  const bilingual = [...document.querySelectorAll("[data-en]")];
  for (const el of bilingual) el.dataset.zh = el.textContent;
  let english = false, checking = false, running = false, last = 0;
  let model, frame, seed, start, result;
  let t = +$("temperature").value;
  const series = [];
  const photo = $("lattice").getContext("2d", {alpha: false});

  function record(accept) {
    series.push({step:model.sweeps, t, accept, e:model.energy/model.n, m:model.moment/model.n});
    if (series.length > 10000) series.splice(0, 1000);
  }

  function advance(n) {
    for (let i = 0; i < n; i++) record(model.sweep(t));
  }

  function startOver(preview = false) {
    if (!$("seed").reportValidity()) { setRun(false); return; }
    seed = +$("seed").value;
    start = $("start").value;
    model = new Ising.Lattice(+$("size").value, seed, start);
    $("lattice").width = $("lattice").height = model.size;
    frame = photo.createImageData(model.size, model.size);
    series.length = 0;
    record(null);
    if (preview) advance(200);
    draw();
  }

  function drawLattice() {
    const p = frame.data;
    for (let i = 0; i < model.n; i++) {
      const up = model.spins[i] > 0, k = i*4;
      p[k] = up ? 189 : 19;
      p[k+1] = up ? 242 : 54;
      p[k+2] = up ? 109 : 55;
      p[k+3] = 255;
    }
    photo.putImageData(frame, 0, 0);
  }

  // Both y axes autoscale. Render their actual extrema, with a minimum range.
  function trace(id, values, color, minimumSpan, low, high) {
    const canvas = $(id), ctx = canvas.getContext("2d");
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
      canvas.width = Math.round(w*dpr);
      canvas.height = Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    let min = Math.min(...values), max = Math.max(...values);
    const span = Math.max(max-min, minimumSpan);
    min = Math.max(low, Math.floor((min-0.08*span)*100)/100);
    max = Math.min(high, Math.ceil(Math.max(max+0.08*span,min+span)*100)/100);
    min = Math.max(low, Math.min(min,max-span));
    const x = i => 42 + i*(w-47)/Math.max(1,values.length-1);
    const y = v => 8 + (max-v)*(h-16)/(max-min);
    ctx.lineWidth = 1;
    ctx.font = '11px Consolas, monospace';
    ctx.fillStyle = "#667872";
    ctx.textBaseline = "middle";
    for (const v of [min, (min+max)/2, max]) {
      ctx.fillText(v.toFixed(2),0,y(v));
      ctx.strokeStyle = "#e6ebe5";
      ctx.beginPath();
      ctx.moveTo(x(0),y(v)); ctx.lineTo(w-3,y(v)); ctx.stroke();
    }
    const line = new Path2D();
    values.forEach((v,i) => i ? line.lineTo(x(i),y(v)) : line.moveTo(x(i),y(v)));
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.stroke(line);
    const end = x(values.length-1);
    line.lineTo(end,h-8); line.lineTo(x(0),h-8); line.closePath();
    const fill = ctx.createLinearGradient(0,0,0,h);
    fill.addColorStop(0,color+"38"); fill.addColorStop(1,color+"04");
    ctx.fillStyle = fill; ctx.fill(line);
    ctx.beginPath();
    ctx.arc(end,y(values.at(-1)),3.2,0,Math.PI*2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function draw() {
    if (checking) return;
    drawLattice();
    const points = series.slice(-160), now = points.at(-1);
    $("sweeps").textContent = now.step.toLocaleString("en-US");
    $("magVal").textContent = Math.abs(now.m).toFixed(4);
    $("eVal").textContent = now.e.toFixed(4);
    $("accept").textContent = now.accept === null ? "—" : (100*now.accept).toFixed(1)+"%";
    $("timeRange").textContent = text("轮次 ","Sweeps ") + points[0].step + " – " + now.step;
    trace("magPlot",points.map(p=>Math.abs(p.m)),"#08786a",0.05,0,1);
    trace("energyPlot",points.map(p=>p.e),"#bd5e31",0.08,-2,2);
  }

  function changeTemperature(value) {
    t = value;
    $("temperature").value = t.toFixed(3);
    $("temperature").style.setProperty("--pos",(t-0.5)*25+"%");
    $("tempVal").textContent = t.toFixed(3);
    for (const button of presets) {
      const target = button.dataset.t === "critical" ? Ising.TC : +button.dataset.t;
      button.setAttribute("aria-pressed",Math.abs(t-target) < 0.0005);
    }
  }

  function tick(time) {
    if (!running) return;
    const interval = 1000 / +$("speed").value;
    const steps = Math.floor((time-last)/interval);
    if (steps > 0) {
      advance(Math.min(steps, 6));
      last = steps > 6 ? time : last + steps*interval;
      draw();
    }
    ticker = requestAnimationFrame(tick);
  }

  function showRun() {
    document.body.classList.toggle("running",running);
    $("action").textContent = running ? text("暂停","Pause") : text("运行","Run");
    $("step").disabled = running;
  }

  let ticker;
  function setRun(active) {
    if (active === running) return;
    running = active;
    showRun();
    if (active) {
      last = performance.now();
      ticker = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(ticker);
    }
  }

  function showComparison() {
    const names = {
      energy: text("平均能量","Mean energy") + " ⟨E⟩/N",
      magnet: text("绝对磁化强度","Magnetization") + " ⟨|M|⟩/N",
      heat: text("比热","Heat capacity") + " C/N"
    };
    $("checkStatus").textContent = "T = " + result.t + "  ·  n = " +
      result.samples.toLocaleString("en-US") + "  ·  seed = " + result.seed;
    $("values").replaceChildren();
    for (const key of Object.keys(names)) {
      const row = $("values").insertRow();
      const a = result.exact[key], b = result.mc[key];
      for (const v of [names[key],a.toFixed(6),b.toFixed(6),Math.abs(a-b).toFixed(6)])
        row.insertCell().textContent = v;
    }
  }

  function check() {
    if (!$("verify").reportValidity()) return;
    result = Ising.compare(+$("checkT").value,+$("checkSeed").value,+$("samples").value);
    showComparison();
    $("export").disabled = false;
  }

  function pendingCheck() {
    return !result || result.t !== +$("checkT").value ||
      result.seed !== +$("checkSeed").value || result.samples !== +$("samples").value;
  }

  function translate() {
    for (const el of bilingual) el.textContent = english ? el.dataset.en : el.dataset.zh;
    document.documentElement.lang = english ? "en" : "zh-CN";
    $("language").textContent = text("EN","中文");
    $("heading").textContent = checking ? text("4 × 4 精确检验","4 × 4 exact check") : text("二维伊辛模型","2D Ising model");
    $("explain").innerHTML = text(
      "<p>绿色和深色方块分别表示 +1、−1 自旋。点击「运行」，再从低温切换到高温。相邻自旋同向时能量较低，高温让增加能量的翻转更容易发生。</p>" +
      "<p>能量 E = −Σ⟨ij⟩ sᵢsⱼ，磁矩 M = Σᵢ sᵢ。每轮随机有放回地选取 N = L² 个格点，按 min(1, exp(−ΔE/T)) 的概率接受每次翻转。时间单位是模拟轮次。</p>" +
      "<p>启动时显示随机初态演化 200 轮的快照。调温保留当前构型，改变尺寸、初态或种子会回到第 0 轮。折线自动缩放，显示最近 160 个观测点。CSV 按轮记录当时的温度与瞬时量，保留最近约一万轮。</p>" +
      "<p>标记的临界温度适用于零外场、无限大方格晶格。有限晶格的瞬时读数不能作为平衡平均值。请用「精确检验」比较热化后的采样均值。</p>",
      "<p>Lime and dark squares show +1 and −1 spins. Run the lattice and switch from cold to hot. Aligned neighbors lower the energy. Heating makes uphill moves more likely.</p>" +
      "<p>E = −Σ⟨ij⟩ sᵢsⱼ and M = Σᵢ sᵢ. A sweep attempts N = L² random flips with replacement, each accepted with probability min(1, exp(−ΔE/T)). Sweeps measure simulation time.</p>" +
      "<p>The initial view shows 200 sweeps from a random start. Changing temperature preserves the lattice. Size, start or seed changes reset to sweep 0. Autoscaled charts show the last 160 readings. CSV keeps roughly 10,000 recent sweeps including the temperature used.</p>" +
      "<p>The critical marker applies to the infinite square lattice at zero field. Live values are instantaneous. Use Exact check to compare averages after warm-up.</p>");
    showRun();
    if (checking) showComparison(); else draw();
  }

  function view(exact) {
    if (checking === exact) return;
    checking = exact;
    if (exact) {
      setRun(false);
      if (!result) check();
    }
    $("labTab").setAttribute("aria-pressed",!exact);
    $("compareTab").setAttribute("aria-pressed",exact);
    $("lab").hidden = exact;
    $("check").hidden = !exact;
    $("export").disabled = exact && pendingCheck();
    translate();
  }

  function save(blob, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }

  function exportData() {
    let rows;
    if (checking) {
      const {t, samples, burn, seed, exact, mc} = result;
      rows = [["method","size","temperature","energy_per_spin","abs_magnetization_per_spin",
        "heat_capacity_per_spin","burn","samples","seed","start"],
        ["exact",4,t,exact.energy,exact.magnet,exact.heat,"","","",""],
        ["scan",4,t,mc.energy,mc.magnet,mc.heat,burn,samples,seed,"random"]];
    } else {
      rows = [["sweep","size","temperature","energy_per_spin","magnetization_per_spin",
        "abs_magnetization_per_spin","acceptance","seed","start"],
        ...series.map(p=>[p.step,model.size,p.t,p.e,p.m,Math.abs(p.m),p.accept,seed,start])];
    }
    save(new Blob([rows.map(row=>row.join(",")).join("\r\n")+"\r\n"],{type:"text/csv;charset=utf-8"}),
         checking ? "spinscope-check.csv" : "spinscope-trace.csv");
  }

  $("snapshot").onclick = () => {
    const out = document.createElement("canvas");
    const name = "spinscope-L"+model.size+"-sweep"+model.sweeps+".png";
    out.width = out.height = model.size * Math.ceil(1024/model.size);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage($("lattice"),0,0,out.width,out.height);
    out.toBlob(blob => save(blob,name),"image/png");
  };
  $("run").onclick = () => setRun(!running);
  $("step").onclick = () => { advance(1); draw(); };
  $("reset").onclick = () => { setRun(false); startOver(); };
  for (const id of ["size","start","seed"]) $(id).onchange = $("reset").onclick;
  for (const button of presets) {
    button.onclick = () => changeTemperature(button.dataset.t === "critical" ? Ising.TC : +button.dataset.t);
  }
  $("temperature").oninput = event => changeTemperature(+event.target.value);
  $("labTab").onclick = () => view(false);
  $("compareTab").onclick = () => view(true);
  $("verify").onsubmit = event => { event.preventDefault(); check(); };
  $("verify").oninput = () => { $("export").disabled = pendingCheck(); };
  $("language").onclick = () => { english = !english; translate(); };
  $("info").onclick = () => { setRun(false); $("notes").showModal(); };
  $("close").onclick = () => $("notes").close();
  $("export").onclick = exportData;
  document.addEventListener("visibilitychange", () => { if (document.hidden) setRun(false); });
  window.addEventListener("resize",draw);
  changeTemperature(Ising.TC);
  startOver(true);
  translate();
})();
