// Materials of the tower that more than one part uses. Register every lit material once (ctx.materials.register).
export async function materials({ ctx, THREE }) {
  const std = (o) => ctx.materials.register(new THREE.MeshStandardMaterial(o));
  return { concrete: std({ color: 0x9d968a, roughness: .92 }), white: std({ color: 0xe6e6e2, roughness: .5 }), steel: std({ color: 0x8d9092, roughness: .45, metalness: .6 }), dark: std({ color: 0x2b2d2f, roughness: .7 }), glass: std({ color: 0x2f3d49, roughness: .12, metalness: .2 }) };
}
