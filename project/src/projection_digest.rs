//! A canonical digest over the whole materialised projection.
//!
//! `report()` builds one projection list and hands that same list to this module
//! and to the reply, so the hash names exactly the entries the plugin will
//! materialise — whatever kinds they are, including a projection that carries no
//! augmentation entry at all and one that carries several. Nothing here reads the
//! stored rows, the token count, the reply's other fields, or any hook array, and
//! nothing here touches the prefix digest the `held` field states: that one is a
//! witness of the stored bytes, this one is a witness of the projection built from
//! them.
//!
//! Two readers holding the same digest are holding the same projection. That is
//! the only promise: the digest is not a commitment, not a name for a commit, and
//! it is never compared by the daemon itself.
//!
//! # Canonicalisation, stated once
//!
//! The digest is [`crate::digest::sha256`] over the bytes [`canonical_bytes`]
//! returns, built as:
//!
//! 1. the domain tag `folder-oc2/projection-digest/1`, one space, the number of
//!    entries in ASCII decimal, then a newline (`\n`);
//! 2. for each entry, in projection order: the entry's canonical form, then a
//!    newline.
//!
//! So the trailing newline is the entry separator, the tag and count line is the
//! frame, and a projection carrying no entries hashes that line alone. The count
//! is stated rather than implied so that the frame says how many records the
//! separators delimit, which is what makes the byte string decodable by hand.
//! Every byte the hash covers is ASCII framing or a canonical JSON form; no
//! whitespace is ever added inside an entry.
//!
//! The canonical form of a JSON value:
//!
//! * object — `{`, then each member as `"name":value`, members sorted by the
//!   UTF-8 bytes of their names, separated by `,`, then `}`. Two objects that
//!   spell the same members in a different order are one form.
//! * array — `[`, elements in their given order separated by `,`, then `]`.
//! * string — `"`, the value's UTF-8 bytes with three substitutions, `"`.
//!   A `"` becomes `\"`, a `\` becomes `\\`, and each byte below `0x20` becomes
//!   `\u00` followed by two lowercase hex digits. Every other byte is copied as
//!   it stands, so non-ASCII text is carried as its UTF-8 and never as a
//!   `\uXXXX` escape.
//! * number — the number's JSON literal text as `serde_json` holds it
//!   (`arbitrary_precision` keeps the spelling it was built with), copied and
//!   never re-formatted: `1`, `1.0` and `1e0` are three different forms.
//! * `true`, `false`, `null` — those bytes, nothing added.
//!
//! Because the form is generic, a new entry kind is covered the day it is added:
//! the digest does not enumerate kinds, and no field of any entry is outside it.

use serde_json::Value;

/// The tag that opens every hashed byte string. It names the frame and its
/// version, so a byte string built for some other purpose is never mistaken for
/// one of these, and a change to these rules has to change the number.
const TAG: &[u8] = b"folder-oc2/projection-digest/1";

/// The digest of one materialised projection: lowercase hex, 64 characters.
pub fn of(entries: &[Value]) -> String {
    crate::digest::sha256(&canonical_bytes(entries))
}

/// The exact bytes [`of`] hashes. Public to the crate so a test can pin the
/// frame and the escaping rather than only the hash that hides them.
pub fn canonical_bytes(entries: &[Value]) -> Vec<u8> {
    let mut out = Vec::with_capacity(64 + entries.len() * 96);
    out.extend_from_slice(TAG);
    out.push(b' ');
    out.extend_from_slice(entries.len().to_string().as_bytes());
    out.push(b'\n');
    for entry in entries {
        encode(entry, &mut out);
        out.push(b'\n');
    }
    out
}

fn encode(value: &Value, out: &mut Vec<u8>) {
    match value {
        Value::Null => out.extend_from_slice(b"null"),
        Value::Bool(true) => out.extend_from_slice(b"true"),
        Value::Bool(false) => out.extend_from_slice(b"false"),
        Value::Number(number) => out.extend_from_slice(number.to_string().as_bytes()),
        Value::String(text) => encode_string(text, out),
        Value::Array(items) => {
            out.push(b'[');
            for (at, item) in items.iter().enumerate() {
                if at > 0 {
                    out.push(b',');
                }
                encode(item, out);
            }
            out.push(b']');
        }
        Value::Object(map) => {
            let mut members: Vec<(&String, &Value)> = map.iter().collect();
            members.sort_unstable_by(|left, right| left.0.as_bytes().cmp(right.0.as_bytes()));
            out.push(b'{');
            for (at, (name, member)) in members.into_iter().enumerate() {
                if at > 0 {
                    out.push(b',');
                }
                encode_string(name, out);
                out.push(b':');
                encode(member, out);
            }
            out.push(b'}');
        }
    }
}

fn encode_string(text: &str, out: &mut Vec<u8>) {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    out.push(b'"');
    for &byte in text.as_bytes() {
        match byte {
            b'"' => out.extend_from_slice(b"\\\""),
            b'\\' => out.extend_from_slice(b"\\\\"),
            0x00..=0x1f => {
                out.extend_from_slice(b"\\u00");
                out.push(HEX[(byte >> 4) as usize]);
                out.push(HEX[(byte & 0x0f) as usize]);
            }
            other => out.push(other),
        }
    }
    out.push(b'"');
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A projection of the shape the daemon builds without any augmentation:
    /// named rows and one summary standing where its rows stood.
    fn projection() -> Vec<Value> {
        vec![
            json!({"kind": "message", "id": "msg_a"}),
            json!({
                "kind": "summary",
                "block": 1,
                "at": "msg_b",
                "text": "CONDENSED",
                "covers": ["msg_b", "msg_c"],
            }),
            json!({"kind": "message", "id": "msg_d"}),
        ]
    }

    #[test]
    fn the_same_projection_digests_the_same_twice() {
        let once = of(&projection());
        assert_eq!(once, of(&projection()));
        assert_eq!(once.len(), 64);
        assert!(once.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
    }

    #[test]
    fn a_projection_with_no_entries_still_digests() {
        assert_eq!(of(&[]), crate::digest::sha256(b"folder-oc2/projection-digest/1 0\n"));
        assert_ne!(of(&[]), of(&projection()));
    }

    #[test]
    fn reordering_the_entries_changes_the_digest() {
        let mut reordered = projection();
        reordered.swap(0, 2);
        assert_ne!(of(&projection()), of(&reordered));
    }

    #[test]
    fn one_character_in_an_entry_changes_the_digest() {
        let mut changed = projection();
        changed[1]["text"] = json!("CONDENSEd");
        assert_ne!(of(&projection()), of(&changed));
    }

    #[test]
    fn adding_an_entry_changes_the_digest() {
        let plain = projection();
        let mut augmented = plain.clone();
        // The augmentation kind is not this module's business: it is covered the
        // day it exists, because the form is generic.
        augmented.push(json!({"kind": "augmentation", "at": "msg_a", "text": "guide"}));
        assert_ne!(of(&plain), of(&augmented));
        let mut tweaked = augmented.clone();
        tweaked[3]["text"] = json!("guidf");
        assert_ne!(of(&augmented), of(&tweaked));
    }

    #[test]
    fn members_are_sorted_so_their_spelling_order_does_not_enter_the_hash() {
        let sorted = projection();
        let shuffled: Vec<Value> = projection()
            .iter()
            .map(|entry| serde_json::from_str(&serde_json::to_string(entry).expect("encode")).expect("decode"))
            .collect();
        let mut respelled = Vec::new();
        for entry in &shuffled {
            let mut object = String::from("{");
            let pairs: Vec<(&String, &Value)> = entry.as_object().expect("an object").iter().collect();
            for (at, (name, value)) in pairs.iter().rev().enumerate() {
                if at > 0 {
                    object.push(',');
                }
                object.push_str(&serde_json::to_string(name).expect("name"));
                object.push(':');
                object.push_str(&serde_json::to_string(value).expect("value"));
            }
            object.push('}');
            respelled.push(serde_json::from_str::<Value>(&object).expect("decode"));
        }
        assert_eq!(of(&sorted), of(&respelled));
    }

    #[test]
    fn strings_are_their_utf8_and_control_bytes_are_escaped() {
        let frames = canonical_bytes(&[
            json!({"kind": "message", "id": "msg_é"}),
            json!({"kind": "marker", "text": "a\u{1f}b\"c\\d\n"}),
        ]);
        let text = String::from_utf8(frames).expect("the frame is utf8");
        assert!(text.starts_with("folder-oc2/projection-digest/1 2\n"), "{text}");
        assert!(text.contains("\"id\":\"msg_é\""), "{text}");
        assert!(text.contains(r#""text":"a\u001fb\"c\\d\u000a""#), "{text}");
        // One entry per line after the frame: the trailing newline is the
        // separator, so the frame plus two entries leaves three newlines.
        assert_eq!(text.matches('\n').count(), 3, "{text}");
    }
}
