// Averages the new picture with the ones before it, which smooths edges and grain.

struct Settle { share: f32 }

@group(0) @binding(0) var<uniform> params: Settle;
@group(0) @binding(1) var new_texture: texture_2d<f32>;
@group(0) @binding(2) var old_texture: texture_2d<f32>;
@group(0) @binding(3) var linear_sampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let fresh = min(textureSampleLevel(new_texture, linear_sampler, uv, 0.0).rgb, vec3f(8.0));
  let kept = textureSampleLevel(old_texture, linear_sampler, uv, 0.0).rgb;
  // Where the picture changed a lot, trust the new one, so that moving glass leaves no trail.
  let change = length(fresh - kept) / (1.0 + length(kept));
  return vec4f(mix(kept, fresh, clamp(params.share + change * 0.18, params.share, 1.0)), 1.0);
}
