//! Per-instance visibility. Copies the instances that a model has to draw into a compact list.

use std::slice::{from_raw_parts, from_raw_parts_mut};

/// Ground distance, as used by the undergrowth.
const GROUND: u32 = 0;
/// Distance to the crown, relative to the tree's height.
const TREE: u32 = 1;
// Any other metric divides the distance by the instance's radius, which selects by size on screen.

const REFERENCE_HEIGHT: f32 = 14.0;
const TREE_SCALE: [f32; 2] = [0.56, 1.42];

/// Six normalized planes that point inward, then the eye position.
const EYE_SIZE: usize = 27;

fn column(matrix: &[f32], index: usize) -> f32 {
    let [x, y, z] = [matrix[index], matrix[index + 1], matrix[index + 2]];
    (x * x + y * y + z * z).sqrt()
}

/// Returns the number of instances written. Culling is conservative: `slack` is the distance in metres that
/// the camera may still travel before the next update.
/// # Safety
/// The source holds `count` instances, `eyes` holds `eye_count` records, and the output has room for `count` more.
#[no_mangle]
pub unsafe extern "C" fn cull(matrices: *const f32, colors: *const f32, count: usize, eyes: *const f32, eye_count: usize,
    center_x: f32, center_y: f32, center_z: f32, radius: f32, metric: u32, near: f32, far: f32, slack: f32,
    out_matrices: *mut f32, out_colors: *mut f32) -> usize {
    let source = from_raw_parts(matrices, count * 16);
    let eyes = from_raw_parts(eyes, eye_count * EYE_SIZE);
    let mut written = 0;
    for (index, m) in source.chunks_exact(16).enumerate() {
        let x = m[0] * center_x + m[4] * center_y + m[8] * center_z + m[12];
        let y = m[1] * center_x + m[5] * center_y + m[9] * center_z + m[13];
        let z = m[2] * center_x + m[6] * center_y + m[10] * center_z + m[14];
        let reach = radius * column(m, 0).max(column(m, 4)).max(column(m, 8));
        let visible = eyes.chunks_exact(EYE_SIZE).any(|eye| {
            // Size on screen picks one of several models, so every eye has to agree on it.
            let position = if metric > TREE { &eyes[24..27] } else { &eye[24..27] };
            let (dx, dz) = (m[12] - position[0], m[14] - position[2]);
            let (distance, scale) = match metric {
                GROUND => ((dx * dx + dz * dz).sqrt(), 1.0),
                TREE => {
                    let height = column(m, 4);
                    let dy = m[13] + height * 0.62 - position[1];
                    ((dx * dx + dy * dy + dz * dz).sqrt(), (height / REFERENCE_HEIGHT).clamp(TREE_SCALE[0], TREE_SCALE[1]))
                }
                _ => {
                    let dy = m[13] - position[1];
                    ((dx * dx + dy * dy + dz * dz).sqrt(), reach)
                }
            };
            distance + slack > near * scale && distance - slack < far * scale
                && eye[..24].chunks_exact(4).all(|p| p[0] * x + p[1] * y + p[2] * z + p[3] > -reach)
        });
        if !visible { continue; }
        from_raw_parts_mut(out_matrices.add(written * 16), 16).copy_from_slice(m);
        from_raw_parts_mut(out_colors.add(written * 3), 3).copy_from_slice(from_raw_parts(colors.add(index * 3), 3));
        written += 1;
    }
    written
}
