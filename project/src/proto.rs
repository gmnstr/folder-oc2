//! Performance prototype (2026-11-18): caches that remove whole-history passes the
//! daemon repeated on every sync, without changing a byte it writes or answers.
//!
//! Each cache is validated against the data it stands for before it is used:
//! - `PrefixDigest` compares every cached row against the history row by value
//!   before resuming the hash after it, so a changed row restarts the hash there.
//! - `HeldMirror` is trusted only while the held-row file's (dev, inode, length,
//!   mtime) stamp is exactly the one taken right after this process last read or
//!   wrote it; any other stamp re-reads the file the way the original code did.
//! - `RawCache` reuses a row's serialisation only when the incoming `serde_json`
//!   value is equal to the cached one, and equal values serialise identically.
//!
//! `ACP_OC2_PROTO_VERIFY=1` recomputes every cached answer the original way and
//! aborts on the first disagreement; the oracle runs use it.

use std::os::unix::fs::MetadataExt;
use std::path::Path;

pub fn verify() -> bool {
    thread_local! {
        static ON: bool = std::env::var_os("ACP_OC2_PROTO_VERIFY").is_some();
    }
    ON.with(|on| *on)
}

const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

fn compress(h: &mut [u32; 8], block: &[u8]) {
    let mut w = [0u32; 64];
    for i in 0..16 {
        w[i] = u32::from_be_bytes([block[4 * i], block[4 * i + 1], block[4 * i + 2], block[4 * i + 3]]);
    }
    for i in 16..64 {
        let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
        let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
    }
    let mut a = *h;
    for i in 0..64 {
        let s1 = a[4].rotate_right(6) ^ a[4].rotate_right(11) ^ a[4].rotate_right(25);
        let ch = (a[4] & a[5]) ^ ((!a[4]) & a[6]);
        let t1 = a[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
        let s0 = a[0].rotate_right(2) ^ a[0].rotate_right(13) ^ a[0].rotate_right(22);
        let maj = (a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]);
        let t2 = s0.wrapping_add(maj);
        a[7] = a[6];
        a[6] = a[5];
        a[5] = a[4];
        a[4] = a[3].wrapping_add(t1);
        a[3] = a[2];
        a[2] = a[1];
        a[1] = a[0];
        a[0] = t1.wrapping_add(t2);
    }
    for i in 0..8 {
        h[i] = h[i].wrapping_add(a[i]);
    }
}

/// Streaming SHA-256 whose `hex` equals `digest::sha256` of everything fed to it.
#[derive(Clone)]
pub struct Sha256 {
    h: [u32; 8],
    buf: [u8; 64],
    len: usize,
    total: u64,
}

impl Sha256 {
    pub fn new() -> Sha256 {
        Sha256 {
            h: [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19],
            buf: [0; 64],
            len: 0,
            total: 0,
        }
    }

    pub fn update(&mut self, mut data: &[u8]) {
        self.total = self.total.wrapping_add(data.len() as u64);
        if self.len > 0 {
            let take = (64 - self.len).min(data.len());
            self.buf[self.len..self.len + take].copy_from_slice(&data[..take]);
            self.len += take;
            data = &data[take..];
            if self.len == 64 {
                let block = self.buf;
                compress(&mut self.h, &block);
                self.len = 0;
            }
        }
        while data.len() >= 64 {
            compress(&mut self.h, &data[..64]);
            data = &data[64..];
        }
        if !data.is_empty() {
            self.buf[..data.len()].copy_from_slice(data);
            self.len = data.len();
        }
    }

    pub fn hex(&self) -> String {
        let mut h = self.h;
        let bits = self.total.wrapping_mul(8);
        let mut block = [0u8; 128];
        block[..self.len].copy_from_slice(&self.buf[..self.len]);
        block[self.len] = 0x80;
        let end = if self.len < 56 { 64 } else { 128 };
        block[end - 8..end].copy_from_slice(&bits.to_be_bytes());
        compress(&mut h, &block[..64]);
        if end == 128 {
            compress(&mut h, &block[64..128]);
        }
        let mut out = String::with_capacity(64);
        for word in h {
            out.push_str(&format!("{word:08x}"));
        }
        out
    }
}

/// The id prefix of a stored row, borrowed (`id_of` without the allocation).
pub fn id_ref(content: &str) -> &str {
    content.split_once('\u{1f}').map(|(id, _)| id).unwrap_or("")
}

/// `sha256(concat(id ␟ content \n))` over a prefix of the history, resumed from the
/// longest prefix of rows that are byte-identical to the ones hashed last time.
#[derive(Default)]
pub struct PrefixDigest {
    entries: Vec<(String, Sha256)>,
}

impl PrefixDigest {
    pub fn digest<'a>(&mut self, items: impl Iterator<Item = &'a str>) -> String {
        let items: Vec<&str> = items.collect();
        let mut matched = 0;
        while matched < items.len() && matched < self.entries.len() && self.entries[matched].0 == items[matched] {
            matched += 1;
        }
        if matched < items.len() {
            self.entries.truncate(matched);
            let mut state = if matched == 0 { Sha256::new() } else { self.entries[matched - 1].1.clone() };
            for content in &items[matched..] {
                state.update(id_ref(content).as_bytes());
                state.update(&[0x1f]);
                state.update(content.as_bytes());
                state.update(b"\n");
                self.entries.push((content.to_string(), state.clone()));
            }
        }
        match items.len() {
            0 => Sha256::new().hex(),
            n => self.entries[n - 1].1.hex(),
        }
    }
}

/// Identity of a file as this process last saw it.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Stamp {
    dev: u64,
    ino: u64,
    len: u64,
    mtime: i64,
    mtime_ns: i64,
}

pub fn stamp(path: &Path) -> Option<Stamp> {
    let meta = std::fs::metadata(path).ok()?;
    Some(Stamp { dev: meta.dev(), ino: meta.ino(), len: meta.len(), mtime: meta.mtime(), mtime_ns: meta.mtime_nsec() })
}

/// What the held-row file states, as `held_write` would read it back.
pub struct HeldMirror {
    pub stamp: Option<Stamp>,
    pub is_log: bool,
    pub declared: Option<u64>,
    pub ends_nl: bool,
    pub existing_len: usize,
    pub disk: Vec<(String, String)>,
}

/// Positional cache of `raw_json(row.raw)`, reused only for an equal value.
#[derive(Default)]
pub struct RawCache {
    entries: Vec<(serde_json::Value, String)>,
}

impl RawCache {
    /// `strings`, trusting the first `known` entries without comparing them: the caller
    /// states that those rows are the very rows the previous call saw (I1 `base`).
    pub fn strings_known(
        &mut self,
        raws: &[&serde_json::Value],
        known: usize,
        serialise: impl Fn(&serde_json::Value) -> String,
    ) -> Vec<String> {
        let trusted = known.min(self.entries.len()).min(raws.len());
        let mut out: Vec<String> = self.entries[..trusted].iter().map(|(_, text)| text.clone()).collect();
        let rest = self.strings_from(trusted, &raws[trusted..], &serialise);
        out.extend(rest);
        out
    }

    fn strings_from(&mut self, start: usize, raws: &[&serde_json::Value], serialise: &impl Fn(&serde_json::Value) -> String) -> Vec<String> {
        let mut out = Vec::with_capacity(raws.len());
        for (offset, raw) in raws.iter().enumerate() {
            let index = start + offset;
            match self.entries.get(index) {
                Some((value, text)) if value == *raw => out.push(text.clone()),
                _ => {
                    let text = serialise(raw);
                    if index < self.entries.len() {
                        self.entries[index] = ((*raw).clone(), text.clone());
                    } else {
                        self.entries.push(((*raw).clone(), text.clone()));
                    }
                    out.push(text);
                }
            }
        }
        self.entries.truncate(start + raws.len());
        out
    }

    pub fn strings(&mut self, raws: &[&serde_json::Value], serialise: impl Fn(&serde_json::Value) -> String) -> Vec<String> {
        let mut out = Vec::with_capacity(raws.len());
        for (index, raw) in raws.iter().enumerate() {
            match self.entries.get(index) {
                Some((value, text)) if value == *raw => out.push(text.clone()),
                _ => {
                    let text = serialise(raw);
                    if index < self.entries.len() {
                        self.entries[index] = ((*raw).clone(), text.clone());
                    } else {
                        self.entries.push(((*raw).clone(), text.clone()));
                    }
                    out.push(text);
                }
            }
        }
        self.entries.truncate(raws.len());
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn streaming_sha_matches_the_one_shot_digest() {
        let mut text = String::new();
        let mut stream = Sha256::new();
        for n in 0..300usize {
            let piece: String = (0..n).map(|i| char::from(b'a' + ((i * 7 + n) % 26) as u8)).collect();
            stream.update(piece.as_bytes());
            text.push_str(&piece);
            assert_eq!(stream.hex(), crate::digest::sha256(text.as_bytes()), "after {n} pieces");
        }
        assert_eq!(Sha256::new().hex(), crate::digest::sha256(b""));
    }

    #[test]
    fn prefix_digest_matches_and_restarts_at_a_changed_row() {
        let rows: Vec<String> = (0..50).map(|i| format!("id{i}\u{1f}{{\"n\":{i},\"t\":\"{}\"}}", "x".repeat(i * 13))).collect();
        let full = |rows: &[String], take: usize| {
            let mut text = String::new();
            for content in rows.iter().take(take) {
                text.push_str(id_ref(content));
                text.push('\u{1f}');
                text.push_str(content);
                text.push('\n');
            }
            crate::digest::sha256(text.as_bytes())
        };
        let mut cache = PrefixDigest::default();
        for take in [0, 1, 10, 50, 7, 50] {
            assert_eq!(cache.digest(rows.iter().take(take).map(String::as_str)), full(&rows, take));
        }
        let mut changed = rows.clone();
        changed[20] = "id20\u{1f}changed".to_string();
        assert_eq!(cache.digest(changed.iter().map(String::as_str)), full(&changed, 50));
        assert_eq!(cache.digest(rows.iter().map(String::as_str)), full(&rows, 50));
        let unnamed = vec!["{}".to_string(), "{}".to_string(), "a\u{1f}b".to_string()];
        assert_eq!(cache.digest(unnamed.iter().map(String::as_str)), full(&unnamed, 3));
    }
}

/// `ACP_OC2_PROTO_COMPACT_RATIO=N` (N >= 2): checkpoint on bytes only once the
/// journal is N times the size the last checkpoint left. Unset keeps the shipped rule.
pub fn compact_ratio() -> Option<u64> {
    std::env::var("ACP_OC2_PROTO_COMPACT_RATIO").ok()?.parse::<u64>().ok().filter(|ratio| *ratio >= 2)
}

/// A token naming one kept row list: unique within this process, and prefixed with a
/// per-process nonce so a token from an earlier daemon never matches a later one.
pub fn rows_token() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::OnceLock;
    static NEXT: AtomicU64 = AtomicU64::new(1);
    static NONCE: OnceLock<u64> = OnceLock::new();
    let nonce = *NONCE.get_or_init(|| {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_nanos() as u64)
            .unwrap_or(0);
        nanos ^ ((std::process::id() as u64) << 32)
    });
    format!("{nonce:016x}-{}", NEXT.fetch_add(1, Ordering::Relaxed))
}
