//! Trails, water and terrain height. The expressions follow the GLSL versions in `terrain.ts`.

use std::ptr::addr_of;
use std::slice::from_raw_parts;

pub const TAU: f64 = std::f64::consts::PI * 2.0;
const F2: f64 = 0.366_025_403_784_438_6;
const G2: f64 = 0.211_324_865_405_187_13;
const GRADIENTS: [[f64; 2]; 12] = [
    [1.0, 1.0], [-1.0, 1.0], [1.0, -1.0], [-1.0, -1.0], [1.0, 0.0], [-1.0, 0.0],
    [1.0, 0.0], [-1.0, 0.0], [0.0, 1.0], [0.0, -1.0], [0.0, 1.0], [0.0, -1.0],
];

#[derive(Clone, Copy)]
struct Wave(f64, f64);
impl Wave {
    fn at(self, value: f64) -> f64 { self.0 * (value * self.1).sin() }
    fn shifted(self, value: f64, phase: f64) -> f64 { self.0 * (value * self.1 + phase).sin() }
}
const NO_WAVE: Wave = Wave(0.0, 0.0);

#[derive(Clone, Copy)]
struct Basin { x: f64, z: f64, radius_x: f64, radius_z: f64 }
const NO_BASIN: Basin = Basin { x: 0.0, z: 0.0, radius_x: 1.0, radius_z: 1.0 };

struct Trail { shift: f64, local: [Wave; 2], start: f64, end: f64, outer: [Wave; 2], branch_offset: f64 }
struct River {
    bend_start: f64, bend_end: f64, center: [Wave; 2], base_width: f64, width: [Wave; 3],
    side_b: f64, side_c: f64, depth: f64, shallow: f64, deep: f64,
}
struct Segment { x: f64, z: f64, dx: f64, dz: f64, length_squared: f64, center: [f64; 2], half: [f64; 2] }

struct Land {
    permutation: [u8; 512],
    trail: Trail,
    river: River,
    bridge: [f64; 2],
    /// West, east, north, south.
    bounds: [f64; 4],
    lake: Basin,
    lake_level: f64,
    lake_depth: f64,
    small_lakes: [Basin; 2],
    segments: Vec<Segment>,
    hills: Vec<[f64; 5]>,
    fade: [f64; 2],
    basin_waves: [(Wave, f64); 5],
}

static mut LAND: Land = Land {
    permutation: [0; 512],
    trail: Trail { shift: 0.0, local: [NO_WAVE; 2], start: 0.0, end: 1.0, outer: [NO_WAVE; 2], branch_offset: 0.0 },
    river: River {
        bend_start: 0.0, bend_end: 1.0, center: [NO_WAVE; 2], base_width: 1.0, width: [NO_WAVE; 3],
        side_b: 0.0, side_c: 0.0, depth: 0.0, shallow: 0.0, deep: 0.0,
    },
    bridge: [0.0; 2],
    bounds: [0.0; 4],
    lake: NO_BASIN,
    lake_level: 0.0,
    lake_depth: 0.0,
    small_lakes: [NO_BASIN; 2],
    segments: Vec::new(),
    hills: Vec::new(),
    fade: [0.0, 1.0],
    basin_waves: [(NO_WAVE, 0.0); 5],
};

fn land() -> &'static Land { unsafe { &*addr_of!(LAND) } }
fn land_mut() -> &'static mut Land { unsafe { &mut *std::ptr::addr_of_mut!(LAND) } }

pub fn smoothstep(value: f64, low: f64, high: f64) -> f64 {
    if value <= low { return 0.0; }
    if value >= high { return 1.0; }
    let t = (value - low) / (high - low);
    t * t * (3.0 - 2.0 * t)
}
pub fn lerp(from: f64, to: f64, t: f64) -> f64 { (1.0 - t) * from + t * to }
pub fn clamp(value: f64, low: f64, high: f64) -> f64 {
    if value < low { low } else if value > high { high } else { value }
}
fn length(x: f64, z: f64) -> f64 { (x * x + z * z).sqrt() }

struct Reader<'a>(std::slice::Iter<'a, f64>);
impl Reader<'_> {
    fn next(&mut self) -> f64 { *self.0.next().expect("too few terrain parameters") }
    fn wave(&mut self) -> Wave { Wave(self.next(), self.next()) }
    fn basin(&mut self) -> Basin { Basin { x: self.next(), z: self.next(), radius_x: self.next(), radius_z: self.next() } }
}

/// # Safety
/// `permutation` points to 512 bytes and `values` to nine or more numbers, in the order read below.
#[no_mangle]
pub unsafe extern "C" fn configure_trail(permutation: *const u8, values: *const f64, count: usize) {
    let land = land_mut();
    land.permutation.copy_from_slice(from_raw_parts(permutation, 512));
    let mut read = Reader(from_raw_parts(values, count).iter());
    land.trail = Trail {
        shift: read.next(), local: [read.wave(), read.wave()], start: read.next(), end: read.next(),
        outer: [read.wave(), read.wave()], branch_offset: read.next(),
    };
}

/// # Safety
/// `values` points to `count` numbers, in the order read below.
#[no_mangle]
pub unsafe extern "C" fn configure_land(values: *const f64, count: usize) {
    let land = land_mut();
    let mut read = Reader(from_raw_parts(values, count).iter());
    land.bridge = [read.next(), read.next()];
    land.river = River {
        bend_start: read.next(), bend_end: read.next(), center: [read.wave(), read.wave()], base_width: read.next(),
        width: [read.wave(), read.wave(), read.wave()], side_b: read.next(), side_c: read.next(),
        depth: read.next(), shallow: read.next(), deep: read.next(),
    };
    land.bounds = [read.next(), read.next(), read.next(), read.next()];
    land.lake = read.basin();
    land.lake_level = read.next();
    land.lake_depth = read.next();
    land.small_lakes = [read.basin(), read.basin()];
    land.fade = [read.next(), read.next()];
    for slot in &mut land.basin_waves { *slot = (read.wave(), read.next()); }
    let segments = read.next() as usize;
    land.segments = (0..segments).map(|_| {
        let (x, z, dx, dz) = (read.next(), read.next(), read.next(), read.next());
        Segment {
            x, z, dx, dz, length_squared: dx * dx + dz * dz,
            center: [x + dx / 2.0, z + dz / 2.0], half: [dx.abs() / 2.0, dz.abs() / 2.0],
        }
    }).collect();
    let hills = read.next() as usize;
    land.hills = (0..hills).map(|_| [read.next(), read.next(), read.next(), read.next(), read.next()]).collect();
}

/// Two-dimensional simplex noise after Stefan Gustavson and Jonas Wagner's simplex-noise 4 (MIT). It returns the
/// same values, so seeded layouts keep their shape.
#[no_mangle]
pub extern "C" fn noise(x: f64, y: f64) -> f64 {
    let table = &land().permutation;
    let s = (x + y) * F2;
    let (i, j) = ((x + s).floor() as i32, (y + s).floor() as i32);
    let t = (i + j) as f64 * G2;
    let (x0, y0) = (x - (i as f64 - t), y - (j as f64 - t));
    let (i1, j1) = if x0 > y0 { (1usize, 0usize) } else { (0, 1) };
    let (x1, y1) = (x0 - i1 as f64 + G2, y0 - j1 as f64 + G2);
    let (x2, y2) = (x0 - 1.0 + 2.0 * G2, y0 - 1.0 + 2.0 * G2);
    let (ii, jj) = ((i & 255) as usize, (j & 255) as usize);
    let corner = |x: f64, y: f64, di: usize, dj: usize| {
        let falloff = 0.5 - x * x - y * y;
        if falloff < 0.0 { return 0.0; }
        let index = (ii + di + table[(jj + dj) & 511] as usize) & 511;
        let gradient = GRADIENTS[table[index] as usize % 12];
        let square = falloff * falloff;
        square * square * (gradient[0] * x + gradient[1] * y)
    };
    70.0 * (corner(x0, y0, 0, 0) + corner(x1, y1, i1, j1) + corner(x2, y2, 1, 1))
}

#[no_mangle]
pub extern "C" fn path_x(z: f64) -> f64 {
    let trail = &land().trail;
    let blend = smoothstep(z.abs(), trail.start, trail.end);
    let near = trail.local[0].at(z - trail.shift) + trail.local[1].at(z);
    if blend == 0.0 { near } else { near + blend * (trail.outer[0].at(z) + trail.outer[1].at(z)) }
}

#[no_mangle]
pub extern "C" fn path_distance(x: f64, z: f64) -> f64 {
    let land = land();
    let main = (x - path_x(z)).abs();
    let offset = land.trail.branch_offset;
    // A branch only counts when it is nearer than the main trail.
    if main <= offset { return main; }
    let limit = (main - offset) * (main - offset);
    let mut branch = limit;
    for segment in &land.segments {
        // Skip a segment when even its bounding box is farther away than the nearest trail so far.
        let outside_x = (x - segment.center[0]).abs() - segment.half[0];
        let outside_z = (z - segment.center[1]).abs() - segment.half[1];
        if outside_x > 0.0 && outside_x * outside_x > branch || outside_z > 0.0 && outside_z * outside_z > branch { continue; }
        let (local_x, local_z) = (x - segment.x, z - segment.z);
        let along = clamp((local_x * segment.dx + local_z * segment.dz) / segment.length_squared, 0.0, 1.0);
        let (off_x, off_z) = (local_x - segment.dx * along, local_z - segment.dz * along);
        let squared = off_x * off_x + off_z * off_z;
        if squared < branch { branch = squared; }
    }
    if branch < limit { main.min(branch.sqrt() + offset) } else { main }
}

fn basin_ratio(x: f64, z: f64, basin: &Basin) -> f64 {
    let land = land();
    let (nx, nz) = ((x - basin.x) / basin.radius_x, (z - basin.z) / basin.radius_z);
    let radius = length(nx, nz);
    if radius > land.fade[1] { return radius; }
    let angle = nz.atan2(nx);
    let mut outline = 1.0;
    for (shape, phase) in &land.basin_waves { outline += shape.shifted(angle, *phase); }
    radius / lerp(outline, 1.0, smoothstep(radius, land.fade[0], land.fade[1]))
}

#[no_mangle]
pub extern "C" fn lake_ratio(x: f64, z: f64) -> f64 { basin_ratio(x, z, &land().lake) }

fn river_shore(x: f64, z: f64, in_meters: bool) -> f64 {
    let land = land();
    let [left, right, north, south] = land.bounds;
    if x < left || x > right || z < north || z > south { return f64::INFINITY; }
    let [west, east] = &land.small_lakes;
    let mut channel = f64::INFINITY;
    if x >= west.x && x <= east.x {
        let river = &land.river;
        let dx = x - land.bridge[0];
        let bend = smoothstep(dx.abs(), river.bend_start, river.bend_end);
        let offset = z - (land.bridge[1] + bend * (river.center[0].at(dx) + river.center[1].at(dx)));
        let side = if offset == 0.0 { 0.0 } else { offset.signum() };
        let width = river.base_width + bend * (river.width[0].at(x)
            + river.width[1].shifted(x, side * river.side_b) + river.width[2].shifted(x, side * river.side_c));
        channel = if in_meters { offset.abs() - width } else { offset.abs() / width };
    }
    let (west_ratio, east_ratio) = (basin_ratio(x, z, west), basin_ratio(x, z, east));
    if in_meters {
        channel.min((west_ratio - 1.0) * west.radius_z).min((east_ratio - 1.0) * east.radius_z)
    } else {
        channel.min(west_ratio).min(east_ratio)
    }
}

#[no_mangle]
pub extern "C" fn water_ratio(x: f64, z: f64) -> f64 { lake_ratio(x, z).min(river_shore(x, z, false)) }

#[no_mangle]
pub extern "C" fn height_at(x: f64, z: f64) -> f64 {
    let land = land();
    let warp = noise(x * 0.031, z * 0.031) * 5.0;
    let broad = noise((x + warp) * 0.012, (z - warp) * 0.012) * 2.35;
    let rolling = noise(x * 0.063 + 8.0, z * 0.063) * 0.72;
    let micro = noise(x * 0.23, z * 0.23) * 0.23 + noise(x * 0.59, z * 0.59) * 0.048;
    let trail = path_distance(x, z);
    let edge = smoothstep(trail, 0.6, 2.6);
    let mut upland = noise(x * 0.018 + 6.0, z * 0.018 - 11.0) * 4.8 * smoothstep(length(x, z), 56.0, 112.0);
    for [cx, cz, rise, rx, rz] in &land.hills {
        let (nx, nz) = ((x - cx) / rx, (z - cz) / rz);
        let slope = nx * nx + nz * nz;
        if slope < 5.0 { upland += rise * (-slope * 1.55).exp() * (1.0 - smoothstep(slope, 3.8, 5.0)); }
    }
    let ground = broad + rolling + upland + micro * (0.15 + edge * 0.85) - 0.13 * (1.0 - edge);
    let level = land.lake_level;
    let bank = river_shore(x, z, true);
    if bank < 0.0 {
        let channel = 1.0 - river_shore(x, z, false);
        return level - channel * (land.river.shallow + land.river.deep * channel) * land.river.depth;
    }
    if bank < 19.0 {
        let approach = (1.0 - smoothstep(trail, 1.05, 2.2))
            * (1.0 - smoothstep((z - land.bridge[1]).abs(), 3.4, 8.0))
            * (1.0 - smoothstep((x - land.bridge[0]).abs(), 2.5, 4.0));
        // Low ground blends out across a wider floodplain to keep the waterline from sitting on a narrow ridge.
        let floodplain = 8.0 + 8.0 * smoothstep(level - ground, 0.0, 1.5) + noise(x * 0.09 + 2.0, z * 0.09) * 2.5;
        let rise = clamp((ground - level) / floodplain, 0.035, 0.25);
        let natural = lerp(level + bank * rise, ground, smoothstep(bank, 0.45, floodplain));
        let trail_bank = level + 0.27 * smoothstep(bank, 0.0, 1.08);
        if approach > 0.0 || bank < floodplain { return lerp(natural, trail_bank, approach); }
    }
    let lake = &land.lake;
    if (x - lake.x).abs() > lake.radius_x * 1.73 || (z - lake.z).abs() > lake.radius_z * 1.73 { return ground; }
    let shore = lake_ratio(x, z);
    if shore > 1.39 { return ground; }
    let basin = level + (shore - 1.0) * if shore < 1.0 { land.lake_depth } else { 4.1 };
    lerp(basin, ground, smoothstep(shore, 1.03, 1.39))
}

pub fn lake_level() -> f64 { land().lake_level }

/// Fills positions and normals for a square terrain chunk, row by row from its north-west corner.
/// # Safety
/// `positions` and `normals` each hold `3 * (resolution + 1)^2` floats.
#[no_mangle]
pub unsafe extern "C" fn fill_chunk(center_x: f64, center_z: f64, size: f64, resolution: usize, stitched: bool,
    positions: *mut f32, normals: *mut f32) {
    let step = size / resolution as f64;
    for row in 0..=resolution {
        for column in 0..=resolution {
            let (x, z) = (column as f64 * step - size / 2.0, row as f64 * step - size / 2.0);
            let (px, pz) = (center_x + x, center_z + z);
            let mut y = height_at(px, pz);
            if stitched {
                // Match the one-meter edge samples even when the neighboring tile is coarser.
                if (row == 0 || row == resolution) && column % 2 == 1 {
                    y = (height_at(px - 0.5, pz) + height_at(px + 0.5, pz)) * 0.5;
                }
                if (column == 0 || column == resolution) && row % 2 == 1 {
                    y = (height_at(px, pz - 0.5) + height_at(px, pz + 0.5)) * 0.5;
                }
            }
            let dx = (height_at(px + 0.16, pz) - height_at(px - 0.16, pz)) / 0.32;
            let dz = (height_at(px, pz + 0.16) - height_at(px, pz - 0.16)) / 0.32;
            let size = (dx * dx + 1.0 + dz * dz).sqrt();
            let index = (row * (resolution + 1) + column) * 3;
            for (axis, value) in [x, y, z].into_iter().enumerate() { *positions.add(index + axis) = value as f32; }
            for (axis, value) in [-dx / size, 1.0 / size, -dz / size].into_iter().enumerate() {
                *normals.add(index + axis) = value as f32;
            }
        }
    }
}
