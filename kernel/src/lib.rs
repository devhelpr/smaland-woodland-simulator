//! Number crunching for the forest: terrain queries, seeded placement and per-instance culling.
//! TypeScript owns every parameter and passes it in through the `configure_*` functions.
//! The module is single threaded, so its state lives in plain statics.

mod cull;
mod land;
mod sow;

use std::alloc::{alloc, dealloc, Layout};

const ALIGN: usize = 16;

#[no_mangle]
pub extern "C" fn allocate(bytes: usize) -> *mut u8 {
    unsafe { alloc(Layout::from_size_align_unchecked(bytes.max(ALIGN), ALIGN)) }
}

/// # Safety
/// `pointer` must come from `allocate` with the same size.
#[no_mangle]
pub unsafe extern "C" fn release(pointer: *mut u8, bytes: usize) {
    dealloc(pointer, Layout::from_size_align_unchecked(bytes.max(ALIGN), ALIGN));
}
