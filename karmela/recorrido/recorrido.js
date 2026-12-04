// Recorrido en primera persona del apartamento Tipo 04 de Karmela (204, 304 y 404).
// Datos: recorrido.json (construir.py) · modelo: karmela204.glb (exportar_glb_204.py, cuantizado con gltf-transform).
// Three.js r185 desde jsDelivr (importmap en index.html): el artifact solo deja cargar scripts de CDN o propios.
// Planta: x a la derecha, y hacia arriba, en metros. En Three.js: X = x, Y = altura, Z = -y.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = (s) => document.querySelector(s);
const estado = $('#estado');
const tactil = matchMedia('(pointer: coarse)').matches;
if (tactil) document.documentElement.classList.add('tactil');
$('#mandosTxt').textContent = tactil
  ? 'Mueva la palanca para caminar y deslice el dedo para mirar.'
  : 'Arrastre para mirar. Camine con W A S D o con las flechas.';

const D = await (await fetch('recorrido.json')).json();
const R = D.rejilla;
const bits = Uint8Array.from(atob(R.bits), (c) => c.charCodeAt(0));
const OJO = D.ojo;
const num = (v, d = 2) => v.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });

// ---------- piso caminable ----------
function libreCelda(c, f) {
  if (c < 0 || f < 0 || c >= R.w || f >= R.h) return false;
  const i = f * R.w + c;
  return ((bits[i >> 3] >> (7 - (i & 7))) & 1) === 1;
}
const aCelda = (x, y) => [Math.floor((x - R.x0) / R.res), Math.floor((R.y1 - y) / R.res)];
const libre = (x, y) => libreCelda(...aCelda(x, y));
const centroCelda = (c, f) => [R.x0 + (c + 0.5) * R.res, R.y1 - (f + 0.5) * R.res];

function masCercanaLibre(x, y) {
  const [c0, f0] = aCelda(x, y);
  if (libreCelda(c0, f0)) return [c0, f0];
  for (let r = 1; r < 30; r++)
    for (let dc = -r; dc <= r; dc++)
      for (const df of [-r, r]) {
        if (libreCelda(c0 + dc, f0 + df)) return [c0 + dc, f0 + df];
        if (libreCelda(c0 + df, f0 + dc)) return [c0 + df, f0 + dc];
      }
  return [c0, f0];
}

function vista(ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (R.res * 0.5));
  for (let k = 0; k <= n; k++) if (!libre(ax + (bx - ax) * k / n, ay + (by - ay) * k / n)) return false;
  return true;
}

// A* sobre la rejilla (8 vecinos, sin cortar esquinas) y luego se tensa la ruta con líneas de vista
function ruta(ax, ay, bx, by) {
  const [sc, sf] = masCercanaLibre(ax, ay), [ec, ef] = masCercanaLibre(bx, by);
  const W = R.w, N = R.w * R.h, ini = sf * W + sc, fin = ef * W + ec;
  const g = new Float32Array(N).fill(Infinity), de = new Int32Array(N).fill(-1), cerrado = new Uint8Array(N);
  const h = (i) => Math.hypot((i % W) - ec, Math.floor(i / W) - ef);
  const monton = [[h(ini), ini]]; g[ini] = 0;
  const subir = (a) => { let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } };
  const sacar = (a) => { const top = a[0], ult = a.pop(); if (a.length) { a[0] = ult; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; };
  while (monton.length) {
    const [, i] = sacar(monton);
    if (i === fin) break;
    if (cerrado[i]) continue; cerrado[i] = 1;
    const c = i % W, f = Math.floor(i / W);
    for (let df = -1; df <= 1; df++) for (let dc = -1; dc <= 1; dc++) {
      if (!dc && !df) continue;
      const nc = c + dc, nf = f + df;
      if (!libreCelda(nc, nf)) continue;
      if (dc && df && (!libreCelda(c + dc, f) || !libreCelda(c, f + df))) continue;
      const j = nf * W + nc, ng = g[i] + (dc && df ? Math.SQRT2 : 1);
      if (ng < g[j]) { g[j] = ng; de[j] = i; monton.push([ng + h(j), j]); subir(monton); }
    }
  }
  if (de[fin] < 0 && fin !== ini) return [[bx, by]];
  const celdas = []; for (let i = fin; i >= 0; i = de[i]) { celdas.push(centroCelda(i % W, Math.floor(i / W))); if (i === ini) break; }
  celdas.reverse(); celdas[0] = [ax, ay]; celdas[celdas.length - 1] = [bx, by];
  const tensa = [celdas[0]]; let k = 0;
  while (k < celdas.length - 1) {
    let j = celdas.length - 1;
    while (j > k + 1 && !vista(celdas[k][0], celdas[k][1], celdas[j][0], celdas[j][1])) j--;
    tensa.push(celdas[j]); k = j;
  }
  return tensa;
}

// ---------- espacios ----------
function dentro(p, anillo) {
  let s = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) s = !s;
  }
  return s;
}
function espacioEn(x, y) {
  for (const [n, e] of Object.entries(D.espacios))
    for (const a of e.anillos) if (dentro([x, y], a.ext) && !a.int.some((h) => dentro([x, y], h))) return n;
  return null;
}
const paradaDe = Object.fromEntries(D.paradas.map((p, i) => [p.nombre, i]));

// ---------- escena ----------
const lienzo = $('#lienzo');
const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, tactil ? 1.6 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(tactil ? 74 : 66, 1, 0.05, 80);
camera.rotation.order = 'YXZ';
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const cielo = new THREE.HemisphereLight(0xdfe9f5, 0xcfc6b8, 1);   // el suelo claro rebota luz al techo
scene.add(cielo);
const sol = new THREE.DirectionalLight(0xfff1dc, 1);
sol.position.set(-6, 14, 3); scene.add(sol);
const focos = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffd3a3, 0, 6.5, 2); scene.add(l); return l; });
const emisivos = [], exteriores = [];

function ajustar() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', ajustar); ajustar();

// ---------- día y noche ----------
// [hora, cielo, hemisferio, entorno, sol, lámparas (0 a 1), exposición]
const CLAVES = [
  [6, '#e8b48d', 0.4, 0.22, 0.35, 0.75, 1.05],
  [7.5, '#d6e2ec', 0.85, 0.62, 0.7, 0.05, 1.0],
  [12, '#bfdaf3', 1.05, 0.8, 1.0, 0, 1.0],
  [16, '#e7d1a6', 0.9, 0.72, 0.8, 0, 1.0],
  [17.75, '#e8976a', 0.62, 0.3, 0.55, 0.45, 1.0],
  [18.75, '#46507f', 0.16, 0.16, 0.0, 1, 1.05],
  [21, '#0c1328', 0.05, 0.06, 0.0, 1, 1.1],
];
const cA = new THREE.Color(), cB = new THREE.Color(), BLANCO = new THREE.Color('#ffffff');
let lamparas = 0;
function hora(hh) {
  let i = 0; while (i < CLAVES.length - 2 && hh > CLAVES[i + 1][0]) i++;
  const a = CLAVES[i], b = CLAVES[i + 1], t = THREE.MathUtils.clamp((hh - a[0]) / (b[0] - a[0]), 0, 1);
  const m = (k) => a[k] + (b[k] - a[k]) * t;
  cA.set(a[1]); cB.set(b[1]); const c = cA.clone().lerp(cB, t);
  scene.background = c;
  cielo.color.copy(c).lerp(BLANCO, 0.3); cielo.intensity = m(2);
  scene.environmentIntensity = m(3);
  sol.intensity = m(4); sol.color.set(hh < 9 || hh > 16 ? '#ffd7b0' : '#fff4e6');
  lamparas = m(5); renderer.toneMappingExposure = m(6);
  for (const f of focos) f.intensity = 3.2 * lamparas;
  for (const e of emisivos) e.m.emissiveIntensity = e.base * Math.max(0.02, lamparas);
  const luzDia = THREE.MathUtils.clamp(m(2) / 1.05, 0, 1);              // los patios no tienen lámparas: de noche se apagan
  for (const e of exteriores) e.m.color.copy(e.base).multiplyScalar(0.07 + 0.93 * luzDia).lerp(c, 0.25 * (1 - luzDia));
  const hh24 = Math.floor(hh), mm = Math.round((hh - hh24) * 60);
  const h12 = ((hh24 + 11) % 12) + 1;
  $('#horaTxt').textContent = `${h12}:${String(mm).padStart(2, '0')} ${hh24 < 12 ? 'a. m.' : 'p. m.'}`;
}
$('#hora').addEventListener('input', (e) => hora(+e.target.value));
hora(10);

// focos de noche: los 4 cuartos más cercanos a donde uno está
function moverFocos() {
  const orden = D.luces.map((l) => [Math.hypot(l.x - pos.x, l.y - pos.y), l]).sort((a, b) => a[0] - b[0]);
  focos.forEach((f, i) => { const l = orden[i][1]; f.position.set(l.x, D.alto - 0.35, -l.y); });
}

// ---------- modelo ----------
// Sin Draco: su decodificador se baja con fetch y en el artifact eso solo funciona con archivos propios que no se pueden
// revisar (.wasm). La geometría viene cuantizada (KHR_mesh_quantization), que Three.js lee sin decodificador.
const cargador = new GLTFLoader();

// La geometría cuantizada llega en enteros normalizados: a flotantes antes de moverla y fusionarla
function aFlotante(a) {
  if (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute) return a;
  const n = a.count, k = a.itemSize, out = new Float32Array(n * k), get = ['getX', 'getY', 'getZ', 'getW'];
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = a[get[j]](i);
  return new THREE.BufferAttribute(out, k);
}

function prepararMateriales(raiz) {
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, n = m.name || '';
    if (/^Vidrio (claro|templado)/.test(n)) { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.opacity = Math.min(m.opacity, 0.16); m.roughness = 0.05; }
    else if (m.transparent) { m.depthWrite = false; m.side = THREE.DoubleSide; }
    if (n === 'Espejo') { m.metalness = 1; m.roughness = 0.03; m.color.set('#f4f7f8'); m.envMap = scene.environment; m.envMapIntensity = 2.2; }
    if (/Difusor|Pantalla lampara/.test(n) && !emisivos.some((e) => e.m === m)) emisivos.push({ m, base: Math.max(1, m.emissiveIntensity) });
    if (/Elastosil|Estuco exterior|ventanas vecinas|Concreto losa/.test(n) && !exteriores.some((e) => e.m === m)) exteriores.push({ m, base: m.color.clone() });
  });
}

// Junta las mallas por material: de ~740 llamadas de dibujo a unas 70 (importa en el celular)
function fusionar(raiz) {
  raiz.updateMatrixWorld(true);
  const grupos = new Map();
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); else g.setAttribute(k, aFlotante(g.attributes[k]));
    g.morphAttributes = {};
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(o.matrixWorld);
    if (o.matrixWorld.determinant() < 0) {
      if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    }
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const clave = `${o.material.uuid}|${g.attributes.uv ? 'uv' : '-'}`;
    if (!grupos.has(clave)) grupos.set(clave, { m: o.material, gs: [] });
    grupos.get(clave).gs.push(g);
  });
  const salida = new THREE.Group();
  for (const { m, gs } of grupos.values()) {
    const u = mergeGeometries(gs, false);
    if (u) { const malla = new THREE.Mesh(u, m); if (m.transparent) malla.renderOrder = 2; salida.add(malla); }
  }
  return salida;
}

let listo = false;
cargador.load(D.modelo || 'karmela204.glb', (gltf) => {
  prepararMateriales(gltf.scene);
  scene.add(fusionar(gltf.scene));
  listo = true;
  estado.textContent = 'Listo. Escoja cómo quiere recorrerlo.';
  $('#barraCarga').style.width = '100%';
  $('#irGuiado').disabled = $('#irLibre').disabled = false;
  hora(+$('#hora').value);
}, (ev) => {
  const total = ev.total || D.glb_bytes;
  $('#barraCarga').style.width = `${Math.min(99, 100 * ev.loaded / total)}%`;
  estado.textContent = `Cargando el apartamento · ${num(ev.loaded / 1e6, 1)} de ${num(total / 1e6, 1)} MB`;
}, (err) => { estado.textContent = 'No se pudo cargar el modelo 3D. Recargue la página.'; console.error(err); });

// ---------- estado de la persona ----------
const pos = { x: D.inicio.x, y: D.inicio.y };
let yaw = (D.inicio.az - 90) * Math.PI / 180, pitch = -0.04;
const difAng = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

function mover(dx, dy) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.03));
  const sx = dx / n, sy = dy / n;
  for (let k = 0; k < n; k++) {
    if (libre(pos.x + sx, pos.y + sy)) { pos.x += sx; pos.y += sy; }
    else if (libre(pos.x + sx, pos.y)) pos.x += sx;
    else if (libre(pos.x, pos.y + sy)) pos.y += sy;
  }
}

// ---------- mandos ----------
const teclas = new Set();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' && e.key === ' ') return;
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { teclas.add(k); tomarControl(); e.preventDefault(); }
});
addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));
addEventListener('blur', () => teclas.clear());

let arrastre = null;
lienzo.addEventListener('pointerdown', (e) => { arrastre = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { lienzo.setPointerCapture(e.pointerId); } catch (_) {} });
lienzo.addEventListener('pointermove', (e) => {
  if (!arrastre || e.pointerId !== arrastre.id) return;
  const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
  if (Math.abs(dx) + Math.abs(dy) > 2) tomarControl();
  const k = (tactil ? 0.0055 : 0.0042);
  yaw += dx * k; pitch = THREE.MathUtils.clamp(pitch + dy * k, -1.0, 1.0);
  arrastre.x = e.clientX; arrastre.y = e.clientY;
});
const soltar = (e) => { if (arrastre && e.pointerId === arrastre.id) arrastre = null; };
lienzo.addEventListener('pointerup', soltar); lienzo.addEventListener('pointercancel', soltar);

const palanca = $('#palanca'), perilla = palanca.querySelector('i');
const joy = { x: 0, y: 0, id: null };
function leerPalanca(e) {
  const r = palanca.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, max = r.width / 2 - 14;
  let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  joy.x = dx / max; joy.y = -dy / max;
  perilla.style.transform = `translate(${dx}px,${dy}px)`;
}
palanca.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; try { palanca.setPointerCapture(e.pointerId); } catch (_) {} leerPalanca(e); tomarControl(); e.stopPropagation(); });
palanca.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) leerPalanca(e); });
const soltarPalanca = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; perilla.style.transform = ''; };
palanca.addEventListener('pointerup', soltarPalanca); palanca.addEventListener('pointercancel', soltarPalanca);

// ---------- recorrido guiado ----------
let modo = 'libre';          // 'libre' | 'guiado'
let pausa = false;
const guia = { i: 0, fase: 'mirar', ruta: [], seg: 0, t: 0, yaw0: 0 };

function irA(i, encadenar) {
  guia.i = i; guia.encadenar = encadenar;
  const p = D.paradas[i];
  guia.ruta = ruta(pos.x, pos.y, p.x, p.y); guia.seg = 0;
  guia.fase = Math.hypot(p.x - pos.x, p.y - pos.y) < 0.15 ? 'girar' : 'caminar';
  guia.t = 0; modo = 'guiado'; pausa = false; pintarMandos();
  if (guia.fase === 'caminar') { cartel.classList.add('oculto'); cartelHasta = 0; }
}
function empezarGuiado() { cerrarPantallas(); const p = D.paradas[0]; pos.x = p.x; pos.y = p.y; yaw = (p.az - 90) * Math.PI / 180; pitch = p.inclina ?? -0.04; irA(0, true); }
function tomarControl() {
  if (modo === 'guiado') { modo = 'libre'; pintarMandos(); }
  ocultarAyuda();
}

function pasoGuiado(dt) {
  const p = D.paradas[guia.i], meta = (p.az - 90) * Math.PI / 180;
  if (guia.fase === 'caminar') {
    let avance = 1.15 * dt;
    while (avance > 0 && guia.seg < guia.ruta.length) {
      const [tx, ty] = guia.ruta[guia.seg], dx = tx - pos.x, dy = ty - pos.y, d = Math.hypot(dx, dy);
      if (d < 1e-3) { guia.seg++; continue; }
      const s = Math.min(d, avance); pos.x += dx / d * s; pos.y += dy / d * s; avance -= s;
      const ang = Math.atan2(dy, dx) - Math.PI / 2;
      yaw += difAng(yaw, ang) * Math.min(1, dt * 3.2);
      if (s >= d) guia.seg++;
    }
    pitch += (-0.04 - pitch) * Math.min(1, dt * 2);
    if (guia.seg >= guia.ruta.length) { guia.fase = 'girar'; guia.t = 0; }
  } else if (guia.fase === 'girar') {
    guia.t += dt; yaw += difAng(yaw, meta) * Math.min(1, dt * 2.6); pitch += ((p.inclina ?? -0.04) - pitch) * Math.min(1, dt * 2);
    if (Math.abs(difAng(yaw, meta)) < 0.02 || guia.t > 2.2) { guia.fase = 'mirar'; guia.t = 0; guia.yaw0 = meta; mostrarCartel(p.nombre, 5200); }
  } else if (guia.fase === 'mirar') {
    guia.t += dt;
    yaw = guia.yaw0 + Math.sin(guia.t / 5.2 * Math.PI * 2) * 0.42 * Math.min(1, guia.t);
    if (guia.t > 5.2) {
      if (!guia.encadenar) { modo = 'libre'; pintarMandos(); return; }
      if (guia.i + 1 < D.paradas.length) irA(guia.i + 1, true);
      else { modo = 'libre'; pintarMandos(); mostrarFinal(); }
    }
  }
}

// ---------- interfaz ----------
const cartel = $('#cartel');
let cartelHasta = 0, ultimoEspacio = null;
function mostrarCartel(nombre, ms = 3200) {
  const p = D.paradas[paradaDe[nombre]];
  if (!p) return;
  cartel.querySelector('h2').textContent = nombre;
  cartel.querySelector('.area').textContent = `${num(p.area)} m²`;
  cartel.querySelector('.nota').textContent = p.nota;
  cartel.classList.remove('oculto'); cartelHasta = performance.now() + ms;
}

const mandos = $('#mandos');
function boton(txt, fn, primario) { const b = document.createElement('button'); b.className = 'b' + (primario ? ' p' : ''); b.textContent = txt; b.addEventListener('click', fn); return b; }
function pintarMandos() {
  mandos.replaceChildren();
  if (modo === 'guiado') {
    mandos.append(boton(pausa ? 'Seguir' : 'Pausar', () => { pausa = !pausa; pintarMandos(); }, true));
    mandos.append(boton('Siguiente', () => { if (guia.i + 1 < D.paradas.length) irA(guia.i + 1, true); else { modo = 'libre'; mostrarFinal(); } }));
    mandos.append(boton('Caminar solo', () => { modo = 'libre'; pintarMandos(); }));
  } else {
    mandos.append(boton('Recorrido guiado', () => { const i = paradaDe[espacioEn(pos.x, pos.y)] ?? 0; irA(i, true); }, true));
    mandos.append(boton('Plano', mostrarFinal));
  }
}

const ayuda = $('#ayuda');
ayuda.textContent = tactil ? 'Palanca para caminar · deslice para mirar' : 'Arrastre para mirar · W A S D o flechas para caminar';
let ayudaVisible = true;
function ocultarAyuda() { if (ayudaVisible) { ayudaVisible = false; ayuda.style.opacity = 0; } }

// plano de bolsillo y plano del final, con los mismos datos
const anilloD = (a) => 'M' + a.map(([x, y]) => `${x},${y}`).join('L') + 'Z';
const caminoD = (e) => e.anillos.map((a) => anilloD(a.ext) + a.int.map(anilloD).join('')).join('');
function svgPlano({ rotulos, mio }) {
  const esp = Object.entries(D.espacios).map(([n, e]) =>
    `<path class="esp" data-n="${n}" d="${caminoD(e)}" fill="#fbf9f4" fill-rule="evenodd" tabindex="${mio ? 0 : -1}" role="button" aria-label="${n}"/>`).join('');
  const muros = D.muros.map((m) => `<path d="${anilloD(m.ext) + m.int.map(anilloD).join('')}" fill="#13233f" fill-rule="evenodd"/>`).join('');
  const ven = D.ventanas.map((v) => `<path d="${anilloD(v)}" fill="#9cc3de"/>`).join('');
  const pue = D.puertas.map((v) => `<path d="${anilloD(v)}" fill="#c48a5c"/>`).join('');
  const yo = mio ? '<g id="yo"><path d="M0,0 L-0.9,2.1 A2.3,2.3 0 0 1 0.9,2.1 Z" fill="rgba(196,138,92,.45)"/><circle r="0.26" fill="#c48a5c" stroke="#fff" stroke-width="0.08"/></g>' : '';
  let txt = '';
  if (rotulos) for (const [n, e] of Object.entries(D.espacios)) {
    const [x, y] = e.centro, chico = e.area < 4;
    txt += `<text x="${x}" y="${-y - (chico ? 0.04 : 0.18)}" text-anchor="middle" font-size="${chico ? 0.21 : 0.36}" font-weight="700" fill="#13233f">${n}</text>` +
      `<text x="${x}" y="${-y + (chico ? 0.24 : 0.3)}" text-anchor="middle" font-size="${chico ? 0.2 : 0.32}" fill="#a46a3e">${num(e.area)} m²</text>`;
  }
  return `<svg viewBox="-0.5 -13.75 9.9 14.35" role="img" aria-label="Plano del apartamento Tipo 04 con las áreas de cada espacio" font-family="Montserrat, sans-serif"><g transform="scale(1,-1)">${esp}${ven}${pue}${muros}${yo}</g>${txt}</svg>`;
}
const mapa = $('#mapa');
mapa.insertAdjacentHTML('afterbegin', svgPlano({ rotulos: false, mio: true }));
const yoSvg = mapa.querySelector('#yo');
const espSvg = Object.fromEntries([...mapa.querySelectorAll('.esp')].map((p) => [p.dataset.n, p]));
mapa.addEventListener('click', (e) => { const n = e.target.closest('.esp')?.dataset.n; if (n && listo) { ocultarAyuda(); irA(paradaDe[n], false); } });
mapa.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.n) { e.preventDefault(); irA(paradaDe[e.target.dataset.n], false); } });

$('#plano').innerHTML = svgPlano({ rotulos: true, mio: false });
const filas = D.paradas.map((p) => `<tr><td>${p.nombre}</td><td class="n">${num(p.area)} m²</td></tr>`).join('');
$('#tabla').innerHTML = filas + `<tr class="suma"><td>Suma de los espacios</td><td class="n">${num(D.suma_espacios)} m²</td></tr>` +
  `<tr><td>Área construida</td><td class="n">${num(D.area_construida, 0)} m²</td></tr>`;

function cerrarPantallas() { $('#portada').hidden = true; $('#final').hidden = true; }
function mostrarFinal() { $('#final').hidden = false; $('#final').scrollTop = 0; }
$('#irGuiado').addEventListener('click', empezarGuiado);
$('#irLibre').addEventListener('click', () => { cerrarPantallas(); modo = 'libre'; pintarMandos(); mostrarCartel('Acceso'); });
$('#volverCaminar').addEventListener('click', () => { cerrarPantallas(); modo = 'libre'; pintarMandos(); });
$('#repetir').addEventListener('click', empezarGuiado);
pintarMandos();

// ---------- bucle ----------
let antes = performance.now(), cadaFocos = 0;
function cuadro(ahora) {
  const dt = Math.min(0.05, (ahora - antes) / 1000); antes = ahora;
  if (listo) {
    if (modo === 'guiado' && !pausa) pasoGuiado(dt);
    else if (modo === 'libre') {
      let f = 0, l = 0, giro = 0;
      if (teclas.has('w') || teclas.has('arrowup')) f += 1;
      if (teclas.has('s') || teclas.has('arrowdown')) f -= 1;
      if (teclas.has('d')) l += 1;
      if (teclas.has('a')) l -= 1;
      if (teclas.has('arrowleft')) giro += 1;
      if (teclas.has('arrowright')) giro -= 1;
      f += joy.y; l += joy.x;
      yaw += giro * 1.8 * dt;
      const v = (teclas.has('shift') ? 2.4 : 1.4) * dt, m = Math.hypot(f, l);
      if (m > 0.05) {
        const k = v / Math.max(1, m);
        mover((-Math.sin(yaw) * f + Math.cos(yaw) * l) * k, (Math.cos(yaw) * f + Math.sin(yaw) * l) * k);
      }
    }
    const aqui = espacioEn(pos.x, pos.y);
    if (aqui && aqui !== ultimoEspacio) {
      if (ultimoEspacio) espSvg[ultimoEspacio]?.classList.remove('aqui');
      espSvg[aqui]?.classList.add('aqui');
      if (modo === 'libre' && ultimoEspacio) mostrarCartel(aqui);
      ultimoEspacio = aqui;
    }
    if ((cadaFocos -= dt) <= 0) { moverFocos(); cadaFocos = 0.3; }
  }
  if (cartelHasta && ahora > cartelHasta) { cartel.classList.add('oculto'); cartelHasta = 0; }
  camera.position.set(pos.x, OJO, -pos.y);
  camera.rotation.set(pitch, yaw, 0);
  yoSvg.setAttribute('transform', `translate(${pos.x},${pos.y}) rotate(${yaw * 180 / Math.PI})`);
  renderer.render(scene, camera);
  requestAnimationFrame(cuadro);
}
requestAnimationFrame(cuadro);
// para probar sin animación (pestaña oculta): __recorrido.simular(segundos)
window.__recorrido = { pos, D, irA, hora, simular(s) { for (let t = 0; t < s; t += 1 / 30) if (modo === 'guiado' && !pausa) pasoGuiado(1 / 30); return { modo, i: guia.i, fase: guia.fase, x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), final: !$('#final').hidden }; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, get pitch() { return pitch; }, set pitch(v) { pitch = v; }, renderer, scene, camera };
