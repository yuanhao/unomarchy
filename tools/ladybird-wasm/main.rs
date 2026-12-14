#![allow(dead_code, unused_imports, unused_macros)]
extern crate self as ak;
#[path = "AK/Rust/src/character_types.rs"]
pub mod character_types;
#[path = "AK/Rust/src/slice.rs"]
mod slice;
#[path = "AK/Rust/src/unicode_utils.rs"]
pub mod unicode_utils;
#[path = "AK/Rust/src/utf16_view.rs"]
mod utf16_view;
pub use slice::slice_from_raw_parts;
pub use utf16_view::Utf16View;
mod code_units;
mod entities;
mod known_names;
mod scan;
mod token;
mod tokenizer;
use token::TokenType;
use tokenizer::HtmlTokenizer;
fn parse(units: Vec<u16>) -> u64 {
    let mut tokenizer = HtmlTokenizer::new(units);
    tokenizer.insert_eof();
    let mut count = 0u32;
    let mut hash = 0u32;
    while let Some(t) = tokenizer.next_token(false, false) {
        count += 1;
        hash = hash.wrapping_mul(16777619) ^ (t.token_type as u32) ^ (t.code_point << 4);
        if let token::TokenPayload::Tag {
            tag_id,
            attributes,
            self_closing,
            ..
        } = &t.payload
        {
            hash = hash.wrapping_mul(16777619)
                ^ tag_id.index() as u32
                ^ ((attributes.len() as u32) << 16)
                ^ ((*self_closing as u32) << 31);
        }
        if t.token_type == TokenType::EndOfFile {
            return (u64::from(count) << 32) | u64::from(hash);
        }
    }
    panic!("missing EOF")
}
#[cfg(not(target_arch = "wasm32"))]
fn main() {
    let data = std::fs::read(std::env::args().nth(1).unwrap()).unwrap();
    let units: Vec<u16> = String::from_utf8_lossy(&data).encode_utf16().collect();
    let expected = parse(units.clone());
    let mut times = vec![];
    for _ in 0..5 {
        let start = std::time::Instant::now();
        let value = parse(std::hint::black_box(units.clone()));
        times.push(start.elapsed().as_micros());
        assert_eq!(expected, value);
    }
    println!("{} {:?}", expected, times);
}
#[cfg(target_arch = "wasm32")]
mod wasm {
    use std::cell::RefCell;
    thread_local! {static BUFFER:RefCell<Vec<u16>>=const{RefCell::new(Vec::new())};}
    #[unsafe(no_mangle)]
    pub extern "C" fn reserve(n: usize) -> *mut u16 {
        assert!(n <= 4 * 1024 * 1024);
        BUFFER.with_borrow_mut(|b| {
            b.resize(n, 0);
            b.as_mut_ptr()
        })
    }
    #[unsafe(no_mangle)]
    pub extern "C" fn tokenize() -> u64 {
        BUFFER.with_borrow(|b| super::parse(b.clone()))
    }
}
