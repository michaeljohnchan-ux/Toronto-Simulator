import * as THREE from 'three';
// STUB (replaced by the sky agent): flat sky colour, sun + hemisphere light.
export const order = 5;
export default async function create(ctx) {
  const sun = new THREE.DirectionalLight(0xfff1dd, 4), hemi = new THREE.HemisphereLight(0xbcd4ff, 0x6b6a60, 1.2); ctx.scene.add(sun, sun.target, hemi);
  ctx.scene.background = new THREE.Color(0x9fc0e6); ctx.scene.fog = new THREE.FogExp2(0xb8cde4, 0.00006);
  return { update() { const p = ctx.camera.position, d = ctx.env.sunDir, k = 1 - ctx.env.night; sun.position.copy(p).addScaledVector(d, 1000); sun.target.position.copy(p); sun.intensity = 4 * k; hemi.intensity = 0.15 + 1.1 * k; ctx.scene.background.setRGB(0.35 * k + 0.01, 0.55 * k + 0.012, 0.85 * k + 0.03); ctx.scene.fog.color.copy(ctx.scene.background); } };
}
