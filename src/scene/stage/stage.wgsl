// The optical table: a word made of light, a dark floor, and three pieces of glass in between.
//
// One world unit is about the height of a glass. Glass stands at z = 0, where a unit is `unit` pixels, so the
// page can place it by pixel. The word is on a wall behind it.
//
// The tracing through glass follows the "Glass Sculpture" example of vgpu (MIT, see
// ../LICENSE-vgpu-examples). Here each view ray is traced at the two ends of the visible spectrum, and
// the word is read at many wavelengths between the two places those rays reach.

struct Stage {
  size: vec2f,
  // Moves the picture by less than a pixel, differently each frame. Frames are averaged later.
  shift: vec2f,
  // The pixel where the world's x and y are 0.
  origin: vec2f,
  unit: f32,
  frame: f32,
  // How high the floor is.
  floor_y: f32,
  // 0 while only the word itself is bright, 1 when its light fills the room.
  light: f32,
  camera: vec2f,
  // Half the size of the word's texture, on the wall.
  word: vec2f,
  // The middle of the word on the wall.
  word_at: vec2f,
  // x, y, turn about the vertical axis, and scale of each glass: prism, reeds, lens.
  prism: vec4f,
  reeds: vec4f,
  lens: vec4f,
}

@group(0) @binding(0) var<uniform> stage: Stage;
// Red: the word. Green and blue: the same, softly and very softly out of focus.
@group(0) @binding(1) var word_texture: texture_2d<f32>;
@group(0) @binding(2) var word_sampler: sampler;

const CAMERA_Z: f32 = 7.0;
const WALL_Z: f32 = -1.25;
const EPSILON: f32 = 0.0006;
const SAMPLES: i32 = 14;
const PRISM: i32 = 0;
const REEDS: i32 = 1;
const LENS: i32 = 2;

struct Glass {
  kind: i32,
  center: vec3f,
  turn: vec2f,
  tilt: vec2f,
  scale: f32,
}

fn glass_at(kind: i32) -> Glass {
  var place = stage.prism;
  var lean = 0.10;
  if (kind == REEDS) { place = stage.reeds; lean = 0.0; }
  if (kind == LENS) { place = stage.lens; lean = 0.0; }
  return Glass(
    kind,
    vec3f(place.xy, 0.0),
    vec2f(cos(place.z), sin(place.z)),
    vec2f(cos(lean), sin(lean)),
    place.w,
  );
}

fn to_local(glass: Glass, vector: vec3f) -> vec3f {
  let t = glass.turn;
  let a = vec3f(t.x * vector.x - t.y * vector.z, vector.y, t.y * vector.x + t.x * vector.z);
  let l = glass.tilt;
  return vec3f(l.x * a.x - l.y * a.y, l.y * a.x + l.x * a.y, a.z);
}

fn to_world(glass: Glass, vector: vec3f) -> vec3f {
  let l = glass.tilt;
  let a = vec3f(l.x * vector.x + l.y * vector.y, -l.y * vector.x + l.x * vector.y, vector.z);
  let t = glass.turn;
  return vec3f(t.x * a.x + t.y * a.z, a.y, -t.y * a.x + t.x * a.z);
}

// Distance to a glass in its own space. All three are about 1.7 tall before they are scaled.
fn distance_to(kind: i32, p: vec3f) -> f32 {
  if (kind == LENS) {
    return length(p) - 0.74;
  }
  if (kind == PRISM) {
    let round_by = 0.045;
    let side = 0.46 - round_by;
    let q = vec2f(abs(p.x), p.z);
    let faces = max(q.x * 0.8660254 + q.y * 0.5, -q.y) - side * 0.78;
    let d = vec2f(faces, abs(p.y) - (0.80 - round_by));
    return min(max(d.x, d.y), 0.0) + length(max(d, vec2f(0.0))) - round_by;
  }
  let round_by = 0.03;
  let ribs = 0.045 * abs(sin(p.x * 3.14159265 / 0.17));
  let half_depth = 0.13 + select(0.0, ribs, p.z > 0.0);
  let d = abs(p) - vec3f(0.60, 0.80, half_depth) + round_by;
  return (length(max(d, vec3f(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0) - round_by) * 0.72;
}

fn normal_at(kind: i32, p: vec3f) -> vec3f {
  let e = vec2f(1.0, -1.0) * 0.0009;
  return normalize(
    e.xyy * distance_to(kind, p + e.xyy) + e.yyx * distance_to(kind, p + e.yyx) +
    e.yxy * distance_to(kind, p + e.yxy) + e.xxx * distance_to(kind, p + e.xxx)
  );
}

// Follows a ray outside (side 1) or inside (side -1) a glass to its surface. -1 if it misses.
fn march(kind: i32, origin: vec3f, direction: vec3f, side: f32, start: f32, limit: f32) -> f32 {
  var travel = start;
  for (var i = 0; i < 72; i += 1) {
    let d = distance_to(kind, origin + direction * travel) * side;
    if (d < EPSILON) { return travel; }
    travel += d;
    if (travel > limit) { return -1.0; }
  }
  return travel;
}

fn read_word(at: vec2f, blur: f32) -> f32 {
  let from_middle = at - stage.word_at;
  let uv = vec2f(from_middle.x, -from_middle.y) / (stage.word * 2.0) + 0.5;
  let inside = step(abs(uv.x - 0.5), 0.5) * step(abs(uv.y - 0.5), 0.5);
  let level = textureSampleLevel(word_texture, word_sampler, uv, 0.0).rgb * inside;
  let soft = mix(level.r, level.g, saturate(blur * 2.0));
  return mix(soft, level.b, saturate(blur * 2.0 - 1.0));
}

// What is seen in glass besides the word: two tall softboxes and a little light from above. Neutral.
fn studio(direction: vec3f) -> f32 {
  let key = smoothstep(0.10, 0.0, abs(direction.x + 0.62)) * smoothstep(0.75, 0.2, abs(direction.y));
  let rim = smoothstep(0.05, 0.0, abs(direction.x - 0.78)) * smoothstep(0.85, 0.3, abs(direction.y));
  let top = smoothstep(0.55, 1.0, direction.y);
  return (key * 0.9 + rim * 0.7) * step(0.0, direction.z) + top * 0.28 + 0.006;
}

fn fresnel(cosine: f32) -> f32 {
  return 0.04 + 0.96 * pow(saturate(1.0 - cosine), 5.0);
}

struct Exit {
  // Where on the wall the ray arrives.
  at: vec2f,
  direction: vec3f,
  // 1 if the ray goes on to the wall, 0 if it leaves another way.
  to_wall: f32,
}

fn trace(glass: Glass, origin: vec3f, direction: vec3f, hit: f32, ior: f32) -> Exit {
  var position = origin + direction * hit;
  var ray = refract(direction, normal_at(glass.kind, position), 1.0 / ior);
  for (var bounce = 0; bounce < 4; bounce += 1) {
    let from_here = position + ray * 0.006;
    position = from_here + ray * max(march(glass.kind, from_here, ray, -1.0, 0.0, 4.0), 0.0);
    let inward = -normal_at(glass.kind, position);
    let out = refract(ray, inward, ior);
    if (dot(out, out) > 0.5) {
      ray = out;
      break;
    }
    ray = reflect(ray, inward);
  }
  let world_direction = normalize(to_world(glass, ray));
  let world_position = to_world(glass, position) * glass.scale + glass.center;
  let steps = (WALL_Z - world_position.z) / min(world_direction.z, -0.02);
  return Exit(
    world_position.xy + world_direction.xy * steps,
    world_direction,
    smoothstep(-0.04, -0.2, world_direction.z),
  );
}

fn weights(t: f32) -> vec3f {
  let d = (vec3f(t) - vec3f(0.17, 0.50, 0.82)) / vec3f(0.19, 0.17, 0.17);
  return exp(-d * d);
}

fn wall_light(at: vec2f, blur: f32) -> f32 {
  return read_word(at, blur) * 1.35 + read_word(at, 1.0) * 0.035 * stage.light;
}

fn random(seed: vec2f) -> vec2f {
  let p = fract(vec3f(seed.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  let q = p + dot(p, p.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

struct Look {
  color: vec3f,
  coverage: f32,
}

fn look_through(kind: i32, origin: vec3f, direction: vec3f) -> Look {
  let glass = glass_at(kind);
  let from_here = to_local(glass, (origin - glass.center) / glass.scale);
  let ray = to_local(glass, direction);

  // Skip the march for rays that pass the glass at a distance.
  let nearest = -dot(from_here, ray);
  let miss = length(from_here + ray * nearest);
  if (miss > 1.12) { return Look(vec3f(0.0), 0.0); }

  // The closest approach smooths the outline over one pixel.
  let pixel = CAMERA_Z / stage.unit / CAMERA_Z / glass.scale * 1.1;
  var travel = nearest - 1.2;
  var closest = 1.0;
  var hit = -1.0;
  for (var i = 0; i < 90; i += 1) {
    let d = distance_to(kind, from_here + ray * travel);
    closest = min(closest, d);
    if (d < EPSILON) { hit = travel; break; }
    travel += d;
    if (travel > nearest + 1.3) { break; }
  }
  if (hit < 0.0) { return Look(vec3f(0.0), 0.0); }

  let position = from_here + ray * hit;
  let normal = normal_at(kind, position);
  let facing = saturate(-dot(ray, normal));
  let reflected = studio(to_world(glass, reflect(ray, normal)));

  let spread = 0.055;
  let red = trace(glass, from_here, ray, hit, 1.47 - spread * 0.5);
  let violet = trace(glass, from_here, ray, hit, 1.47 + spread);
  var through = vec3f(0.0);
  var total = vec3f(0.0);
  // A different start for each pixel turns steps between the samples into fine grain.
  let jitter = random(floor(position.xy * stage.unit) + stage.frame * 7.0).x;
  for (var i = 0; i < SAMPLES; i += 1) {
    let t = (f32(i) + jitter) / f32(SAMPLES);
    let weight = weights(t);
    through += weight * (read_word(mix(red.at, violet.at, t), 0.04) * 1.45
      + read_word(mix(red.at, violet.at, t), 1.0) * 0.05);
    total += weight;
  }
  through = through / total * mix(red.to_wall, violet.to_wall, 0.5);
  through += vec3f(studio(red.direction) * (1.0 - red.to_wall) * 0.6);

  let mirror = fresnel(facing);
  let color = through * (1.0 - mirror) * 0.97 + vec3f(reflected * mirror * 1.6 + reflected * 0.035);
  return Look(color, smoothstep(0.0, 0.16, facing + pixel));
}

// Everything a ray meets: the glass if it is in the way, and the wall if not.
// `coverage` says how much of it is glass.
fn see(origin: vec3f, direction: vec3f, blur: f32) -> Look {
  var cover = 0.0;
  let at = origin + direction * ((WALL_Z - origin.z) / min(direction.z, -0.001));
  var color = vec3f(wall_light(at.xy, blur));
  for (var kind = 0; kind < 3; kind += 1) {
    let look = look_through(kind, origin, direction);
    color = mix(color, look.color, look.coverage);
    cover = max(cover, look.coverage);
  }
  return Look(color, cover);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let pixel = uv * stage.size + stage.shift;
  let target_point = vec3f((pixel.x - stage.origin.x) / stage.unit, (stage.origin.y - pixel.y) / stage.unit, 0.0);
  let origin = vec3f(stage.camera, CAMERA_Z);
  let direction = normalize(target_point - origin);

  let seen = see(origin, direction, 0.0);
  var color = seen.color;
  let to_floor = (stage.floor_y - origin.y) / min(direction.y, -0.001);
  let floor_point = origin + direction * to_floor;
  if (floor_point.z > WALL_Z && direction.y < 0.0) {
    // A dark, polished floor. It scatters what it mirrors, more so further from the wall.
    let from_wall = floor_point.z - WALL_Z;
    let rough = (random(pixel + stage.frame * 17.0) - 0.5) * vec2f(0.016, 0.05);
    let up = normalize(vec3f(direction.x + rough.x, -direction.y + rough.y * 0.6, direction.z));
    let mirrored = see(floor_point + up * 0.001, up, saturate(from_wall * 0.20)).color;
    let glow = read_word(vec2f(floor_point.x, stage.word_at.y), 1.0);
    let floor_color = mirrored * (0.12 + fresnel(-direction.y)) * exp(-from_wall * 0.5)
      + glow * 0.045 * exp(-from_wall * 1.2);
    // Glass that stands in front of the floor hides it.
    color = mix(floor_color * stage.light, color, seen.coverage);
  }
  return vec4f(color, 1.0);
}
