// Draws each grain as a round spark, stretched along its path while it moves.
// Follows sprites.wgsl of vgpu's "Spring Choreography" example (MIT, see ../LICENSE-vgpu-examples).

struct Grain {
  // Centre and movement in pixels.
  at: vec2f,
  streak: vec2f,
  color: vec3f,
  size: f32,
}

struct View {
  size: vec2f,
  light: f32,
  padding: f32,
}

@group(0) @binding(0) var<storage, read> grains: array<Grain>;
@group(0) @binding(1) var<uniform> view: View;

struct Corner {
  @builtin(position) position: vec4f,
  // Pixels along the path and across it.
  @location(0) local: vec2f,
  @location(1) shape: vec2f,
  @location(2) color: vec3f,
}

@vertex
fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Corner {
  var quad = array<vec2f, 4>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));
  let corner = quad[vertex];
  let grain = grains[instance];
  let span = length(grain.streak);
  let axis = select(vec2f(1.0, 0.0), grain.streak / max(span, 0.0001), span > 0.25);
  let normal = vec2f(-axis.y, axis.x);
  let radius = max(grain.size, 1.0) * 0.5;
  let half_length = span * 0.5;
  let local = vec2f(corner.x * (half_length + radius + 1.5), corner.y * (radius + 1.5));
  let pixel = grain.at - grain.streak * 0.5 + axis * local.x + normal * local.y;
  let clip = pixel / view.size * 2.0 - 1.0;
  return Corner(
    vec4f(clip.x, -clip.y, 0.0, 1.0),
    local,
    vec2f(half_length, radius),
    grain.color * view.light * min(grain.size, 1.0) * radius / (radius + half_length * 0.6),
  );
}

@fragment
fn fs_main(in: Corner) -> @location(0) vec4f {
  let along = clamp(in.local.x, -in.shape.x, in.shape.x);
  let gap = length(vec2f(in.local.x - along, in.local.y));
  // A crisp disc, smoothed over one pixel.
  let cover = saturate(in.shape.y + 0.5 - gap);
  return vec4f(in.color * cover, cover);
}
