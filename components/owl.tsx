"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { speechLevel } from "@/lib/speech-level";

export type OwlState = "idle" | "teaching" | "thinking" | "talking" | "listening" | "reading" | "happy" | "confused";

// Every expression is a target for these knobs; the rig eases toward the target each frame.
type Pose = {
  lid: number; squint: number; lidTilt: number;  // upper lid closed 0..1, lower lid rise (^^ eyes), + droops outer corners
  browL: number; browR: number; browAngle: number; // raise; + = inner ends down (focus), - = inner ends up (worry)
  pupil: number; gazeX: number; gazeY: number;
  tilt: number; turn: number; nod: number; lean: number;
  wingL: number; wingR: number; chin: number;      // wings raise outward; chin = left wing to chin (thinking)
  tufts: number; blush: number; bounce: number; hop: number; bubble: number;
};
const base: Pose = { lid: .1, squint: 0, lidTilt: 0, browL: 0, browR: 0, browAngle: 0, pupil: 1, gazeX: 0, gazeY: 0, tilt: 0, turn: 0, nod: 0, lean: 0,
  wingL: .08, wingR: .08, chin: 0, tufts: 0, blush: .2, bounce: .6, hop: 0, bubble: 0 };
const poses: Record<OwlState, Partial<Pose>> = {
  idle: {},
  teaching: { lid: .04, browL: .15, browR: .15, wingR: .55, tilt: -.05, blush: .3 },
  talking: { lid: .04, browL: .2, browR: .2, wingR: .4, bounce: .8 },
  listening: { lid: 0, browL: .45, browR: .45, pupil: 1.2, tilt: .18, lean: .12, tufts: 1, bounce: .3 },
  thinking: { lid: .28, browL: .35, browR: .05, browAngle: .25, gazeX: .55, gazeY: .55, tilt: -.12, turn: .1, chin: 1, bubble: 1, bounce: .25 },
  reading: { lid: .5, gazeY: -.6, nod: .2, wingL: .3, wingR: .3, bounce: .3 },
  happy: { lid: .15, squint: 1, browL: .35, browR: .35, blush: .85, wingL: .9, wingR: .9, hop: 1, bounce: 1 },
  confused: { lid: .15, browL: .6, browR: -.2, browAngle: -.15, lidTilt: .2, tilt: .3, gazeX: -.3, gazeY: .2, turn: -.12, bounce: .25 },
};
const KEYS = Object.keys(base) as (keyof Pose)[];
const FOLLOWS_POINTER: OwlState[] = ["idle", "teaching", "listening", "happy"];
type V3 = [number, number, number];

function buildOwl() {
  const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: .75, metalness: 0, ...extra });
  const feather = mat("#8f5c3c"), dark = mat("#6b4430"), face = mat("#f7e4c6"), lidMat = mat("#e6c197", { side: THREE.DoubleSide }), belly = mat("#f2d4a8");
  const navy = mat("#27325e", { side: THREE.DoubleSide }), red = mat("#d9473d", { roughness: .55 }), beak = mat("#f3a53a", { roughness: .5 }), gold = mat("#e9b54a", { roughness: .35, metalness: .3 });
  const rim = mat("#3b2a22", { roughness: .35 }), white = mat("#ffffff", { roughness: .2 }), ink = mat("#22170f", { roughness: .2 }), mouth = mat("#6b2324");
  const blush = mat("#f49b9b", { transparent: true, opacity: 0, depthWrite: false }), cloud = mat("#ffffff", { roughness: .9, emissive: "#ffffff", emissiveIntensity: .35 });
  const ball = (r: number, m: THREE.Material, s: V3 = [1, 1, 1], p: V3 = [0, 0, 0]) => { const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), m); mesh.scale.set(...s); mesh.position.set(...p); return mesh; };
  const group = (p: V3 = [0, 0, 0], ...children: THREE.Object3D[]) => { const g = new THREE.Group(); g.position.set(...p); if (children.length) g.add(...children); return g; };
  const sides = [-1, 1] as const;

  const root = new THREE.Group(), body = group(); root.add(body);
  body.add(ball(1, feather, [1, 1.05, .9], [0, -.35, 0]));
  // Gown wraps the back and sides, leaving the belly open at the front (+z).
  const gown = new THREE.Mesh(new THREE.SphereGeometry(1.04, 48, 28, Math.PI / 2 + .8, Math.PI * 2 - 1.6, Math.PI * .36, Math.PI * .64), navy);
  gown.scale.set(1, 1.05, .92); gown.position.y = -.35; body.add(gown);
  body.add(ball(.74, belly, [1, 1.08, .55], [0, -.45, .52]));
  const bow = group([0, .32, .72], ball(.065, red));
  for (const side of sides) { const cone = new THREE.Mesh(new THREE.ConeGeometry(.13, .24, 20), red); cone.position.x = side * .13; cone.rotation.z = side * Math.PI / 2; bow.add(cone); }
  body.add(bow);
  const wings = sides.map(side => { const pivot = group([side * .88, .22, -.02], ball(.5, navy, [.34, 1, .72], [side * .06, -.5, 0])); body.add(pivot); return pivot; });
  for (const side of sides) for (const dx of [-.12, 0, .12]) body.add(ball(.11, beak, [1, .6, 1.4], [side * .35 + dx, -1.42, .42]));

  const neck = group([0, .55, 0]); body.add(neck);
  const skull = group([0, .5, 0]); neck.add(skull);
  skull.add(ball(.95, feather, [1.08, .92, .95]));
  const eyes = sides.map(side => {
    skull.add(ball(.48, face, [1, 1.05, .45], [side * .34, 0, .7]));
    const socket = group([side * .34, .04, .8]); skull.add(socket);
    const iris = group([0, 0, .21], ball(.13, ink, [1, 1, .45]), ball(.035, white, [1, 1, .6], [.045, .05, .045]));
    const eyeball = group([0, 0, 0], ball(.25, white), iris); socket.add(eyeball);
    // Lids are hemispherical shells slightly larger than the eye; rotating them about x opens/closes.
    const upper = group([0, 0, 0], new THREE.Mesh(new THREE.SphereGeometry(.3, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), lidMat));
    const lower = group([0, 0, 0], new THREE.Mesh(new THREE.SphereGeometry(.3, 36, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lidMat));
    const lids = group([0, 0, 0], upper, lower); socket.add(lids);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(.14, .03, 10, 32, Math.PI), ink); smile.position.set(0, -.04, .31); socket.add(smile); // ∩ eyes when squinting
    const glasses = new THREE.Mesh(new THREE.TorusGeometry(.31, .032, 14, 48), rim); glasses.position.z = .26; socket.add(glasses);
    const browMesh = new THREE.Mesh(new THREE.CapsuleGeometry(.042, .28, 6, 16), dark); browMesh.rotation.z = Math.PI / 2;
    const brow = group([side * .34, .45, .84], browMesh); skull.add(brow);
    const cheek = ball(.16, blush, [1, .6, .3], [side * .62, -.24, .66]); skull.add(cheek);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(.13, .45, 20), feather); tuft.position.set(side * .62, .68, .05); skull.add(tuft);
    return { eyeball, iris, upper, lower, lids, smile, brow, tuft, side };
  });
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .1, 10), rim); bridge.rotation.z = Math.PI / 2; bridge.position.set(0, .06, 1.06); skull.add(bridge);
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(.15, .38, 24), beak); upperBeak.rotation.x = Math.PI - .3; upperBeak.scale.z = .8; upperBeak.position.set(0, -.24, 1.0); skull.add(upperBeak);
  skull.add(ball(.09, mouth, [1, .8, .6], [0, -.34, .93]));
  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(.1, .2, 20), beak); lowerBeak.rotation.x = Math.PI - .55; lowerBeak.position.set(0, -.1, .05);
  const jaw = group([0, -.3, .94], lowerBeak); skull.add(jaw);

  const cap = group([0, .78, 0]); cap.rotation.set(-.05, 0, -.1); skull.add(cap);
  cap.add(new THREE.Mesh(new THREE.CylinderGeometry(.56, .6, .26, 40), navy));
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, .07, 1.5), navy); board.position.y = .16; cap.add(board);
  cap.add(ball(.06, gold, [1, .6, 1], [0, .21, 0]));
  const string = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .36, 8), gold); string.position.y = -.18;
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(.05, .02, .16, 12), gold); tail.position.y = -.42;
  const tassel = group([.72, .19, .1], string, tail); cap.add(tassel);

  // Thought bubble sits beside the head, outside the head rig so it stays steady.
  const bubble = group([1.1, 1.82, .2]);
  const puffs = [ball(.07, cloud, [1, 1, .6], [-.62, -.62, 0]), ball(.11, cloud, [1, 1, .6], [-.4, -.38, 0])];
  const cloudBody = group([0, 0, 0], ...([[0, 0, .32], [.28, .05, .26], [-.28, .03, .26], [.12, .2, .24], [-.12, .18, .22]] as V3[]).map(([x, y, r]) => ball(r, cloud, [1, 1, .55], [x, y, 0])));
  const dots = [-.15, 0, .15].map(x => ball(.05, ink, [1, 1, .6], [x, 0, .2]));
  cloudBody.add(...dots); bubble.add(...puffs, cloudBody); root.add(bubble);

  // Soft contact shadow.
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!; const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(70,50,90,.32)"); grad.addColorStop(1, "rgba(70,50,90,0)"); g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -1.5;

  return { root, shadow, body, neck, eyes, wings, jaw, cap, tassel, bubble, puffs, cloudBody, dots, blush };
}

export function Owl({ state = "idle", size = 210 }: { state?: OwlState; size?: number | string }) {
  const host = useRef<HTMLDivElement>(null), stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);

  useEffect(() => {
    const element = host.current; if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" }); }
    catch { // No WebGL: show the first frame of the flat sprite strip instead.
      const flat = document.createElement("div"); flat.className = "owl-frame"; flat.style.cssText = "width:100%;height:100%;background-size:1900% 100%";
      element.appendChild(flat); return () => flat.remove();
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
    element.appendChild(renderer.domElement);

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .1, 50);
    camera.position.set(0, .45, 9.5); camera.lookAt(0, .45, 0);
    scene.add(new THREE.HemisphereLight("#fff6ea", "#b9a7c6", 2.2));
    const key = new THREE.DirectionalLight("#ffffff", 2.4); key.position.set(2.5, 4, 5); scene.add(key);
    const rimLight = new THREE.DirectionalLight("#c8b5ff", 1.4); rimLight.position.set(-3, 2.5, -4); scene.add(rimLight);
    const rig = buildOwl(); scene.add(rig.root, rig.shadow);

    const resize = () => { const { width, height } = element.getBoundingClientRect(); if (!width || !height) return; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); };
    const observer = new ResizeObserver(resize); observer.observe(element); resize();

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, life = reduced ? 0 : 1;
    const pose: Pose = { ...base, ...poses[stateRef.current] };
    const pointer = { x: 0, y: 0, at: -10 };
    const onPointer = (event: PointerEvent) => {
      const r = element.getBoundingClientRect();
      pointer.x = Math.max(-1, Math.min(1, (event.clientX - (r.left + r.width / 2)) / (r.width * 1.5)));
      pointer.y = Math.max(-1, Math.min(1, -(event.clientY - (r.top + r.height * .35)) / (r.height * 1.5)));
      pointer.at = performance.now() / 1000;
    };
    addEventListener("pointermove", onPointer);

    let t = 0, last = performance.now() / 1000, frame = 0, mouth = 0;
    let nextBlink = 1.5, blinkAt = -1, nextSaccade = 1, saccadeX = 0, saccadeY = 0;
    let tasselAngle = 0, tasselVelocity = 0, lastHeadZ = 0;
    const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-dt * rate));

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const now = performance.now() / 1000, dt = Math.min(now - last, .05); last = now; t += dt;
      const current = stateRef.current, target: Pose = { ...base, ...poses[current] };

      // Life: eye darts, cursor following, blinks.
      if (life && t > nextSaccade) { saccadeX = (Math.random() - .5) * .25; saccadeY = (Math.random() - .5) * .18; nextSaccade = t + .8 + Math.random() * 2; }
      const following = FOLLOWS_POINTER.includes(current) && now - pointer.at < 3;
      target.gazeX += life * saccadeX + (following ? pointer.x * .7 : 0);
      target.gazeY += life * saccadeY + (following ? pointer.y * .6 : 0);
      if (following) { target.turn += pointer.x * .25; target.nod -= pointer.y * .12; }
      for (const k of KEYS) pose[k] = ease(pose[k], target[k], 7, dt);
      if (t > nextBlink) { blinkAt = t; nextBlink = t + 2 + Math.random() * 4; if (Math.random() < .2) nextBlink = t + .3; }
      const blink = blinkAt >= 0 && t - blinkAt < .16 ? Math.sin((t - blinkAt) / .16 * Math.PI) : 0;

      // Mouth follows real speech loudness when metered, otherwise a natural-looking flap.
      const level = speechLevel();
      const talking = current === "talking";
      const mouthTarget = !talking ? 0 : level ?? Math.max(0, .45 + .45 * Math.sin(t * 17) * Math.sin(t * 5.3));
      mouth = ease(mouth, Math.min(1, mouthTarget * 1.4), 25, dt);

      // Body.
      const hop = Math.abs(Math.sin(t * 5.5)) * .16 * pose.hop * life;
      rig.root.position.y = Math.sin(t * 2.1) * .035 * pose.bounce * life + hop;
      const breathe = Math.sin(t * 2.1) * .012 * pose.bounce * life;
      rig.body.scale.set(1 - breathe / 2, 1 + breathe + mouth * .015, 1 - breathe / 2);
      rig.body.rotation.x = pose.lean;
      rig.shadow.scale.setScalar(1 - hop * 1.6);

      // Head.
      const listenNod = current === "listening" ? Math.sin(t * 2.4) * .04 * life : 0;
      rig.neck.rotation.set(pose.nod + mouth * .1 + listenNod, pose.turn + Math.sin(t * .5) * .04 * life, pose.tilt + Math.sin(t * .7) * .03 * life);
      for (const eye of rig.eyes) {
        eye.eyeball.rotation.set(-pose.gazeY * .4, pose.gazeX * .45, 0);
        eye.iris.scale.setScalar(pose.pupil);
        eye.upper.rotation.x = -1.3 + Math.max(pose.lid, blink) * 2.92;
        eye.lower.rotation.x = 1.3 - pose.squint * 1.85; // full squint leaves a thin upper crescent: ^^
        eye.lids.rotation.z = -eye.side * pose.lidTilt * .5;
        const smiling = Math.max(0, Math.min(1, (pose.squint - .4) / .6));
        eye.smile.visible = smiling > 0; eye.smile.scale.setScalar(smiling);
        const raise = eye.side < 0 ? pose.browL : pose.browR;
        eye.brow.position.y = .45 + raise * .12;
        eye.brow.rotation.z = eye.side * (pose.browAngle * .6 - .08);
        eye.tuft.rotation.z = -eye.side * (.45 - pose.tufts * .28);
        eye.tuft.scale.y = 1 + pose.tufts * .25;
      }
      (rig.blush as THREE.MeshStandardMaterial).opacity = pose.blush * .7;
      rig.jaw.rotation.x = mouth * .55;

      // Wings: raise outward, talking gestures, happy flaps, left wing to chin when thinking.
      const flap = Math.sin(t * 11) * .25 * pose.hop * life, gesture = talking ? Math.sin(t * 2.6) * .25 * life : 0;
      const [left, right] = rig.wings;
      // Chin pose: swing the wing forward and inward, reaching out so it lands in front of the chest under the beak.
      left.rotation.set(-1.9 * pose.chin + Math.sin(t * 3) * .05 * pose.chin, 0, -(pose.wingL + flap) * (1 - pose.chin) + .9 * pose.chin);
      left.position.z = -.02 + pose.chin * .33; left.scale.y = 1 + pose.chin * .25;
      right.rotation.set(0, 0, pose.wingR + flap + gesture);

      // Tassel swings from head motion and settles under gravity.
      const headZ = rig.neck.rotation.z;
      tasselVelocity += (-28 * tasselAngle - 3.5 * tasselVelocity) * dt - (headZ - lastHeadZ) * 30; lastHeadZ = headZ;
      tasselAngle += tasselVelocity * dt;
      rig.tassel.rotation.z = -(headZ + rig.cap.rotation.z) + tasselAngle;

      // Thought bubble pops in puff by puff.
      rig.bubble.visible = pose.bubble > .02;
      rig.puffs.forEach((puff, i) => puff.scale.setScalar(Math.max(0, Math.min(1, pose.bubble * 3 - i))));
      rig.cloudBody.scale.setScalar(Math.max(0, Math.min(1, pose.bubble * 3 - 1.6)));
      rig.dots.forEach((dot, i) => { dot.position.y = Math.max(0, Math.sin(t * 5 - i * .9)) * .06; });

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); removeEventListener("pointermove", onPointer);
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) { (material as THREE.MeshBasicMaterial).map?.dispose(); material.dispose(); }
      });
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} className={`owl owl-${state}`} role="img" aria-label={`Sahaay the owl, ${state}`} style={{ width: size, height: size }} />;
}
