// The night lighting. led(ctx) = what the other parts' shaders read (uniforms) and update(dt) for the programme of colours.
export const led = (ctx) => ({ U: { uNight: ctx.env.uniforms.uNight, uTime: ctx.env.uniforms.uTime }, update() { } });
export const Y = 340;
export function build() { return null; }
