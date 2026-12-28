// Held-row log durability: the append path must `sync_all` before the in-memory
// mirror states the file holds the rows (a page-cached write is lost on crash,
// and the mirror would then claim rows the log does not have), and retiring a
// store must remove its `.held` log and clear the mirror (a stale log or mirror
// would replay the previous store's held rows into the next one).
//
// The behavioral half (crash-survival of a synced append) needs a running
// daemon under fault injection; this check pins the two source contracts the
// fix consists of.
//
// Run: bun checks/held-log-durability.ts
import { readFileSync } from "node:fs";

const source = readFileSync(`${import.meta.dir}/../project/src/main.rs`, "utf8");

let failures = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

// The mirrored append (held_record path): write then sync, mirror updated after.
const appendAt = source.indexOf("file.write_all(body.as_bytes())");
const append = appendAt >= 0 ? source.slice(appendAt, appendAt + 400) : "";
check("held append writes and syncs in one chain", append.includes(".and_then(|()| file.sync_all())"));
check("the explanatory sync comment is present", source.includes("`sync_all` before the mirror below states the file holds these rows"));

// Retire path: side-file list includes the held log; mirror cleared.
const retireAt = source.indexOf("fn retire(&mut self");
const retire = retireAt >= 0 ? source.slice(retireAt, retireAt + 2400) : "";
check("retire() is present", retire.length > 0);
check("retire() removes the held log with the other side files", retire.includes("held_path()"));
check("retire() clears the held mirror", retire.includes("*self.held_mirror.borrow_mut() = None;"));

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
