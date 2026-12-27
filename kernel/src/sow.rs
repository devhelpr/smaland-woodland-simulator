//! Seeded placement of undergrowth and trail gravel. Each result is a list of instances, ready for the GPU.

use crate::land::{clamp, height_at, lake_level, lerp, noise, path_distance, smoothstep, water_ratio, TAU};
use std::ptr::{addr_of, addr_of_mut};
use std::slice::from_raw_parts;

/// The generator behind `randomFrom` in `terrain.ts`.
struct Random(i32);
impl Random {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b_79f5);
        let seed = self.0;
        let shift = |value: i32, bits: u32| ((value as u32) >> bits) as i32;
        let mut value = (seed ^ shift(seed, 15)).wrapping_mul(seed | 1);
        value ^= value.wrapping_add((value ^ shift(value, 7)).wrapping_mul(value | 61));
        ((value ^ shift(value, 14)) as u32) as f64 / 4_294_967_296.0
    }
}

struct Habitat { data: *const u8, size: usize, spacing: f64, half_world: f64 }
static mut HABITAT: Habitat = Habitat { data: std::ptr::null(), size: 0, spacing: 1.0, half_world: 0.0 };

/// # Safety
/// `data` holds `size * size` RGBA texels and stays allocated.
#[no_mangle]
pub unsafe extern "C" fn configure_habitat(data: *const u8, size: usize, spacing: f64, half_world: f64) {
    *addr_of_mut!(HABITAT) = Habitat { data, size, spacing, half_world };
}

/// Bilinear sample of dampness, shade, slope and moss, matching the GPU texture.
fn habitat_at(x: f64, z: f64) -> [f64; 4] {
    let map = unsafe { &*addr_of!(HABITAT) };
    let last = (map.size - 1) as f64;
    let grid_x = clamp((x + map.half_world) / map.spacing, 0.0, last);
    let grid_z = clamp((z + map.half_world) / map.spacing, 0.0, last);
    let (ix, iz) = (grid_x.floor() as usize, grid_z.floor() as usize);
    let (right, bottom) = ((ix + 1).min(map.size - 1), (iz + 1).min(map.size - 1));
    let (tx, tz) = (grid_x - ix as f64, grid_z - iz as f64);
    let texel = |column: usize, row: usize, channel: usize| unsafe {
        *map.data.add((row * map.size + column) * 4 + channel) as f64
    };
    std::array::from_fn(|channel| lerp(
        lerp(texel(ix, iz, channel), texel(right, iz, channel), tx),
        lerp(texel(ix, bottom, channel), texel(right, bottom, channel), tx), tz) / 255.0)
}

/// Instances of one model. `ranks` rise along the list, so a lower density draws a prefix of it.
struct Bed { matrices: Vec<f32>, colors: Vec<f32>, ranks: Vec<f64> }
static mut BEDS: [Bed; 4] = [const { Bed { matrices: Vec::new(), colors: Vec::new(), ranks: Vec::new() } }; 4];
fn beds() -> &'static mut [Bed; 4] { unsafe { &mut *addr_of_mut!(BEDS) } }

#[no_mangle]
pub extern "C" fn bed_count(kind: usize) -> usize { beds()[kind].matrices.len() / 16 }
#[no_mangle]
pub extern "C" fn bed_matrices(kind: usize) -> *const f32 { beds()[kind].matrices.as_ptr() }
#[no_mangle]
pub extern "C" fn bed_colors(kind: usize) -> *const f32 { beds()[kind].colors.as_ptr() }
#[no_mangle]
pub extern "C" fn bed_ranks(kind: usize) -> *const f64 { beds()[kind].ranks.as_ptr() }

fn clear_beds() {
    for bed in beds() {
        bed.matrices.clear();
        bed.colors.clear();
        bed.ranks.clear();
    }
}

struct Plant { x: f64, y: f64, z: f64, size: f64, rank: f64, rotation: f64, tone: f64 }

/// Sows ferns, bilberries, grass and moss tufts into beds 0 to 3.
#[no_mangle]
pub extern "C" fn sow_plants(min_x: f64, min_z: f64, max_x: f64, max_z: f64, cell: f64) {
    let mut plants: [Vec<Plant>; 4] = Default::default();
    let mut iz = (min_z / cell).floor() as i32;
    while iz as f64 * cell < max_z {
        let mut ix = (min_x / cell).floor() as i32;
        while ix as f64 * cell < max_x {
            sow_cell(ix, iz, cell, [min_x, min_z, max_x, max_z], &mut plants);
            ix += 1;
        }
        iz += 1;
    }
    clear_beds();
    for (bed, mut plants) in beds().iter_mut().zip(plants) {
        plants.sort_by(|a, b| a.rank.total_cmp(&b.rank));
        for plant in plants {
            let (sine, cosine) = plant.rotation.sin_cos();
            let size = plant.size;
            bed.matrices.extend([
                cosine * size, 0.0, -sine * size, 0.0, 0.0, size, 0.0, 0.0,
                sine * size, 0.0, cosine * size, 0.0, plant.x, plant.y, plant.z, 1.0,
            ].map(|value| value as f32));
            bed.colors.extend([plant.tone, plant.tone * 1.015, plant.tone * 0.93].map(|value| value as f32));
            bed.ranks.push(plant.rank);
        }
    }
}

fn sow_cell(ix: i32, iz: i32, cell: f64, [min_x, min_z, max_x, max_z]: [f64; 4], plants: &mut [Vec<Plant>; 4]) {
    let mut random = Random(ix.wrapping_mul(771_359) ^ iz.wrapping_mul(291_763) ^ 9013);
    for _ in 0..680 {
        let x = (ix as f64 + random.next()) * cell;
        let z = (iz as f64 + random.next()) * cell;
        let (position_roll, species_roll, vigor_roll, rank) = (random.next(), random.next(), random.next(), random.next());
        let rotation = random.next() * TAU;
        let tone = 0.66 + random.next() * 0.39;
        if x < min_x || x >= max_x || z < min_z || z >= max_z { continue; }
        // Taper the population budget across the landscape, independent of sector boundaries.
        let budget = lerp(1.0, 0.35, smoothstep(x.abs().max(z.abs()), 42.0, 122.0));
        let verge = path_distance(x, z);
        if position_roll > budget * smoothstep(verge, 0.91, 1.47) { continue; }
        let shore = water_ratio(x, z);
        if shore < 1.016 { continue; }

        let [damp, shade, slope, moss] = habitat_at(x, z);
        let patch = noise(x * 0.19 + 12.0, z * 0.19) * 0.5 + 0.5;
        let bank = 1.0 - smoothstep(shore, 1.035, 1.28);
        let moss_weight = 0.74 * smoothstep(moss, 0.30, 0.72);
        let fern_weight = 0.29 * smoothstep(damp, 0.37, 0.74) * lerp(0.46, 1.0, shade) * (1.0 - slope * 0.62);
        let berry_weight = 0.29 * smoothstep(patch, 0.35, 0.69) * (1.0 - bank * 0.78)
            * lerp(0.78, 1.0, shade) * lerp(1.0, 0.54, smoothstep(damp, 0.60, 0.88));
        let grass_weight = 0.26 * lerp(0.55, 1.0, bank.max(1.0 - smoothstep(verge, 1.5, 4.8)))
            * (1.0 - shade * 0.81) * (1.0 - slope * 0.55) * lerp(0.62, 1.0, 1.0 - patch);
        let weight = moss_weight + fern_weight + berry_weight + grass_weight;
        if species_roll >= weight.min(1.0) { continue; }
        let pick = species_roll * weight.max(1.0);
        let kind = if pick < moss_weight { 3 } else if pick < moss_weight + fern_weight { 0 }
            else if pick < moss_weight + fern_weight + berry_weight { 1 } else { 2 };
        let vigor = [damp, patch, 1.0 - shade, moss][kind] * 0.55 + vigor_roll * 0.45;
        let [smallest, largest] = [[0.30, 1.09], [0.25, 0.81], [0.15, 0.66], [0.16, 0.72]][kind];
        let size = lerp(smallest, largest, vigor);
        let y = height_at(x, z);
        if shore < 1.30 && y < lake_level() { continue; }
        plants[kind].push(Plant { x, y, z, size, rank, rotation, tone });
    }
}

type Quaternion = [f64; 4];

fn multiply(a: Quaternion, b: Quaternion) -> Quaternion {
    [
        a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1],
        a[1] * b[3] + a[3] * b[1] + a[2] * b[0] - a[0] * b[2],
        a[2] * b[3] + a[3] * b[2] + a[0] * b[1] - a[1] * b[0],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ]
}

/// Scatters loose stones over the trail inside one terrain chunk. Stones alternate between `shapes` beds.
/// # Safety
/// `positions` holds the chunk's vertices and `palette` holds `tones` RGB colors.
#[no_mangle]
pub unsafe extern "C" fn sow_gravel(x: f64, z: f64, size: f64, seed: i32, fine: bool, shapes: usize,
    positions: *const f32, resolution: usize, palette: *const f32, tones: usize) {
    let palette = from_raw_parts(palette, tones * 3);
    let mut random = Random(seed);
    let cells = if fine { 132 } else { 60 };
    let trail_limit = if fine { 1.17 } else { 1.63 };
    let spacing = size / cells as f64;
    let mut pebbles: Vec<[f64; 3]> = Vec::new();
    for row in 0..cells {
        for column in 0..cells {
            let px = (column as f64 + random.next()) * spacing;
            let pz = (row as f64 + random.next()) * spacing;
            let trail = path_distance(x + px, z + pz);
            if trail > trail_limit { continue; }
            let patch = noise((x + px) * 0.76, (z + pz) * 0.76 + 9.0);
            let shoulder = smoothstep(trail, 0.25, 0.92) * (1.0 - smoothstep(trail, 1.18, 1.63));
            let density = if fine {
                (0.58 + patch * 0.29) * (1.0 - smoothstep(trail, 0.48, trail_limit))
            } else {
                0.17 + patch * 0.17 + shoulder * 0.42
            };
            if random.next() > density || water_ratio(x + px, z + pz) < 1.02 { continue; }
            let size = if fine { 0.008 + random.next().powf(2.5) * 0.034 } else { 0.013 + random.next().powf(2.8) * 0.058 };
            pebbles.push([px, pz, size]);
        }
    }

    clear_beds();
    let step = size / resolution as f64;
    let stride = resolution + 1;
    let height = |index: usize| *positions.add(index * 3 + 1) as f64;
    for (i, [px, pz, size]) in pebbles.into_iter().enumerate() {
        let (grid_x, grid_z) = (px / step, pz / step);
        let (column, row) = (grid_x.floor(), grid_z.floor());
        let (u, v) = (grid_x - column, grid_z - row);
        let north = row as usize * stride + column as usize;
        let south = north + stride;
        // Seat each stone in the rendered triangle and follow its slope at stitched edges.
        let (nw, ne, sw, se) = (height(north), height(north + 1), height(south), height(south + 1));
        let upper = u + v <= 1.0;
        let dx = if upper { ne - nw } else { se - sw };
        let dz = if upper { sw - nw } else { se - ne };
        let y = if upper { nw + u * dx + v * dz } else { se - (1.0 - u) * dx - (1.0 - v) * dz };
        let normal_length = (dx * dx + step * step + dz * dz).sqrt();
        let normal = [-dx / normal_length, step / normal_length, -dz / normal_length];
        let (tilt_x, turn, tilt_z) = ((random.next() - 0.5) * 0.36, random.next() * TAU, (random.next() - 0.5) * 0.36);

        // Rotation from the vertical to the ground normal, then the stone's own turn in YXZ order.
        let r = 1.0 + normal[1];
        let norm = (normal[2] * normal[2] + normal[0] * normal[0] + r * r).sqrt();
        let seat = [normal[2] / norm, 0.0, -normal[0] / norm, r / norm];
        let ((s1, c1), (s2, c2), (s3, c3)) = ((tilt_x / 2.0).sin_cos(), (turn / 2.0).sin_cos(), (tilt_z / 2.0).sin_cos());
        let [qx, qy, qz, qw] = multiply(seat, [
            s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3,
            c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3,
        ]);
        let scale = [size, size * (0.26 + random.next() * 0.26), size * (0.51 + random.next() * 0.43)];
        let bed = &mut beds()[i % shapes];
        bed.matrices.extend([
            (1.0 - 2.0 * (qy * qy + qz * qz)) * scale[0], 2.0 * (qx * qy + qw * qz) * scale[0], 2.0 * (qx * qz - qw * qy) * scale[0], 0.0,
            2.0 * (qx * qy - qw * qz) * scale[1], (1.0 - 2.0 * (qx * qx + qz * qz)) * scale[1], 2.0 * (qy * qz + qw * qx) * scale[1], 0.0,
            2.0 * (qx * qz + qw * qy) * scale[2], 2.0 * (qy * qz - qw * qx) * scale[2], (1.0 - 2.0 * (qx * qx + qy * qy)) * scale[2], 0.0,
            x + px, y - size * 0.045, z + pz, 1.0,
        ].map(|value| value as f32));
        let tone = (random.next() * tones as f64) as usize * 3;
        bed.colors.extend_from_slice(&palette[tone..tone + 3]);
    }
}
