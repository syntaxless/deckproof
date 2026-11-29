/**
 * three.js viewer for the deck proof.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildDeckGeometry, surfaceZ, thicknessFor } from './deckGeometry.js';
import { makePlyCanvas } from './textures.js';
import { TRUCK_HOLE_PATTERNS } from '../config/shapes.js';

export class DeckViewer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(10, -20, 30);
    this.scene.add(key);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
    this.camera.up.set(0, 1, 0);

    // Display group: stand the deck up so the nose points up on screen.
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.materials = {
      bottom: new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
      top: new THREE.MeshStandardMaterial({ roughness: 0.95 }),
      side: new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }),
    };
    const ply = new THREE.CanvasTexture(makePlyCanvas());
    ply.colorSpace = THREE.SRGBColorSpace;
    ply.wrapS = THREE.RepeatWrapping;
    this.materials.side.map = ply;

    // The camera is fixed. The only interaction is dragging sideways to spin
    // the deck around its long axis (nose to tail), with a little momentum.
    this.spin = 0;          // current angle, radians (0 = graphic facing viewer)
    this.spinTarget = null; // angle being eased to after a view button
    this.spinVelocity = 0;  // radians per frame after a fling
    this.bindDrag(this.renderer.domElement);

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    new ResizeObserver(this.onResize).observe(container);
    this.resize();
    const loop = () => {
      this.stepSpin();
      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  bindDrag(el) {
    el.style.touchAction = 'pan-y'; // vertical swipes still scroll the page on phones
    el.style.cursor = 'grab';
    let lastX = 0;
    let lastT = 0;
    let dragging = false;
    const perPx = () => (Math.PI * 1.25) / Math.max(el.clientWidth, 1); // ~a full width drags 225 degrees
    el.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastT = performance.now();
      this.spinTarget = null;
      this.spinVelocity = 0;
      this.onUserSpin?.();
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    });
    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const now = performance.now();
      const delta = dx * perPx();
      this.spin += delta;
      this.spinVelocity = (delta / Math.max(now - lastT, 1)) * 16;
      lastX = e.clientX;
      lastT = now;
    });
    const end = () => {
      dragging = false;
      el.style.cursor = 'grab';
      if (performance.now() - lastT > 80) this.spinVelocity = 0;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  stepSpin() {
    if (this.spinTarget != null) {
      const d = this.spinTarget - this.spin;
      this.spin += d * 0.16;
      if (Math.abs(d) < 0.002) { this.spin = this.spinTarget; this.spinTarget = null; }
    } else if (Math.abs(this.spinVelocity) > 0.0005) {
      this.spin += this.spinVelocity;
      this.spinVelocity *= 0.94;
    }
    this.root.rotation.set(0, this.spin, 0);
  }

  resize() {
    const w = this.container.clientWidth || 600;
    const h = this.container.clientHeight || 600;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.viewSet) this.fitCamera();
  }

  setShape(shape) {
    this.shape = shape;
    if (this.deck) {
      this.root.remove(this.deck);
      this.deck.traverse((o) => o.geometry?.dispose());
    }
    const g = buildDeckGeometry(shape);
    this.deck = new THREE.Group();
    this.deck.add(new THREE.Mesh(g.bottom, this.materials.bottom));
    this.deck.add(new THREE.Mesh(g.top, this.materials.top));
    this.deck.add(new THREE.Mesh(g.side, this.materials.side));
    this.trucks = buildTrucks(shape);
    this.trucks.visible = !!this.showTrucks;
    this.deck.add(this.trucks);
    this.root.add(this.deck);
    if (!this.viewSet) this.setView('bottom');
  }

  setPlyColors(colors) {
    this.materials.side.map?.dispose();
    const ply = new THREE.CanvasTexture(makePlyCanvas(this.shape?.plyCount ?? 7, colors));
    ply.colorSpace = THREE.SRGBColorSpace;
    ply.wrapS = THREE.RepeatWrapping;
    this.materials.side.map = ply;
    this.materials.side.needsUpdate = true;
  }

  setTrucks(on) {
    this.showTrucks = on;
    if (this.trucks) this.trucks.visible = on;
  }

  setBottomTexture(canvas) {
    this.materials.bottom.map?.dispose();
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.materials.bottom.map = t;
    this.materials.bottom.needsUpdate = true;
  }

  setTopTexture(canvas) {
    this.materials.top.map?.dispose();
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.materials.top.map = t;
    this.materials.top.needsUpdate = true;
  }

  /**
   * Preset views. The camera never moves; each view is a spin angle around
   * the deck's long axis. animate eases there (view buttons); otherwise it
   * jumps (proof snapshots).
   */
  setView(name, { animate = false } = {}) {
    this.viewSet = true;
    this.fitCamera();
    const angles = { bottom: 0, angle: -0.6, side: Math.PI / 2, top: Math.PI };
    let target = angles[name] ?? 0;
    // Take the short way round from wherever the user left it.
    const TAU = Math.PI * 2;
    target += Math.round((this.spin - target) / TAU) * TAU;
    this.spinVelocity = 0;
    if (animate) {
      this.spinTarget = target;
    } else {
      this.spin = target;
      this.spinTarget = null;
      this.root.rotation.set(0, this.spin, 0);
    }
  }

  /** Fixed camera, looking at the graphic, sized so the whole deck fits. */
  fitCamera() {
    const L = (this.shape?.length ?? 32) * 1.12;
    const W = (this.shape?.width ?? 8) * 1.6;
    const tanHalf = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const d = Math.max(L / 2 / tanHalf, W / 2 / tanHalf / this.camera.aspect);
    this.camera.position.set(0, 0, -d);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
  }

  snapshot() {
    this.root.rotation.set(0, this.spin, 0);
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}

function buildTrucks(shape) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.35 });
  const urethane = new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.6 });
  const pat = TRUCK_HOLE_PATTERNS[shape.truckHoles?.pattern ?? 'new'];
  const axle = Math.min(shape.width * 0.95, 8.5);
  for (const side of [1, -1]) {
    const yc = side * (shape.wheelbase / 2 + pat.along / 2);
    const zb = surfaceZ(shape, 0, yc) - thicknessFor(shape.plyCount) / 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 0.35), metal);
    base.position.set(0, yc, zb - 0.18);
    group.add(base);
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, axle - 2.2, 20), metal);
    hanger.rotation.z = Math.PI / 2;
    hanger.position.set(0, yc + side * 0.6, zb - 1.6);
    group.add(hanger);
    for (const sx of [1, -1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 1.25, 32), urethane);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx * (axle / 2 - 0.4), yc + side * 0.6, zb - 1.6);
      group.add(wheel);
    }
  }
  return group;
}
