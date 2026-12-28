// Adds the glow, maps light to the screen, and hides banding under a trace of grain.
// Follows present.wgsl of vgpu's "Glass Sculpture" example (MIT, see ./LICENSE-vgpu-examples).

struct Present {
  glow: f32,
  seed: f32,
  // How much of the lower edge fades into the page.
  fade: f32,
  padding: f32,
}

@group(0) @binding(0) var<uniform> params: Present;
@group(0) @binding(1) var scene_texture: texture_2d<f32>;
@group(0) @binding(2) var glow_texture: texture_2d<f32>;
@group(0) @binding(3) var linear_sampler: sampler;

// The page's background, so that the picture ends without an edge.
const PAGE: vec3f = vec3f(0.0314, 0.0314, 0.0329);

fn aces(color: vec3f) -> vec3f {
  return saturate((color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14));
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let scene = textureSampleLevel(scene_texture, linear_sampler, uv, 0.0).rgb;
  let glow = textureSampleLevel(glow_texture, linear_sampler, uv, 0.0).rgb;
  let light = pow(aces(scene + glow * params.glow), vec3f(1.0 / 2.2));
  let edge = smoothstep(0.0, 0.03, uv.x) * (1.0 - smoothstep(0.97, 1.0, uv.x))
    * smoothstep(0.0, 0.10, uv.y) * (1.0 - smoothstep(1.0 - params.fade, 1.0, uv.y));
  let grain = fract(sin(dot(uv * 911.0 + params.seed, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  let shown = 1.0 - (1.0 - PAGE) * (1.0 - light * mix(0.0, 1.0, edge));
  return vec4f(shown + grain * 0.008 * edge, 1.0);
}
