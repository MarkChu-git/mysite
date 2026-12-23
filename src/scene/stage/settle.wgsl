// Averages the new picture with the ones before it, which smooths edges and grain.

struct Settle { share: f32 }

@group(0) @binding(0) var<uniform> params: Settle;
@group(0) @binding(1) var new_texture: texture_2d<f32>;
@group(0) @binding(2) var old_texture: texture_2d<f32>;
@group(0) @binding(3) var linear_sampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(new_texture));
  let fresh = min(textureSampleLevel(new_texture, linear_sampler, uv, 0.0).rgb, vec3f(8.0));
  // What was here before counts only as far as something like it is still near. Moving glass
  // therefore leaves no trail.
  var low = fresh;
  var high = fresh;
  for (var x = -1; x <= 1; x += 1) {
    for (var y = -1; y <= 1; y += 1) {
      let near = textureSampleLevel(new_texture, linear_sampler, uv + vec2f(f32(x), f32(y)) * texel, 0.0).rgb;
      low = min(low, near);
      high = max(high, near);
    }
  }
  let kept = clamp(textureSampleLevel(old_texture, linear_sampler, uv, 0.0).rgb, low, high);
  return vec4f(mix(kept, fresh, params.share), 1.0);
}
