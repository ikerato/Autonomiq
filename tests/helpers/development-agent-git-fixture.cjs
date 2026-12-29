"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

function createGitCheckout(root, files) {
  const gitDirectory = path.join(root, ".git");
  fs.mkdirSync(path.join(gitDirectory, "objects"), { recursive: true });
  fs.writeFileSync(path.join(gitDirectory, "config"),
    "[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n");

  function writeObject(type, content) {
    const payload = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const raw = Buffer.concat([Buffer.from(type + " " + payload.length + "\0", "ascii"), payload]);
    const sha = crypto.createHash("sha1").update(raw).digest("hex");
    const directory = path.join(gitDirectory, "objects", sha.slice(0, 2));
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, sha.slice(2)), zlib.deflateSync(raw));
    return sha;
  }

  function buildTree(entries, prefix = "") {
    const directories = new Map();
    const filesAtLevel = [];
    for (const [filePath, content] of Object.entries(entries)) {
      const remaining = prefix ? filePath.slice(prefix.length + 1) : filePath;
      const separator = remaining.indexOf("/");
      if (separator >= 0) {
        const name = remaining.slice(0, separator);
        directories.set(name, true);
      } else {
        filesAtLevel.push([remaining, content]);
      }
    }

    const treeEntries = [];
    for (const name of directories.keys()) {
      const childPrefix = prefix ? prefix + "/" + name : name;
      const childSha = buildTree(entries, childPrefix);
      treeEntries.push({ name, mode: "40000", sha: childSha });
    }
    for (const [name, content] of filesAtLevel) {
      const blobSha = writeObject("blob", content);
      treeEntries.push({ name, mode: "100644", sha: blobSha });
    }
    treeEntries.sort((a, b) => Buffer.compare(
      Buffer.from(a.name + (a.mode === "40000" ? "/" : "")),
      Buffer.from(b.name + (b.mode === "40000" ? "/" : "")),
    ));
    const chunks = [];
    for (const entry of treeEntries) {
      chunks.push(Buffer.from(entry.mode + " " + entry.name + "\0", "utf8"));
      chunks.push(Buffer.from(entry.sha, "hex"));
    }
    return writeObject("tree", Buffer.concat(chunks));
  }

  const treeSha = buildTree(files);
  const commitContent = [
    "tree " + treeSha,
    "author AUTONOMIQ Synthetic Test <synthetic@example.invalid> 1800000000 +0000",
    "committer AUTONOMIQ Synthetic Test <synthetic@example.invalid> 1800000000 +0000",
    "",
    "synthetic checkout fixture",
  ].join("\n");
  const commitSha = writeObject("commit", commitContent);
  fs.writeFileSync(path.join(gitDirectory, "HEAD"), commitSha + "\n");
  return { commitSha, treeSha };
}

module.exports = { createGitCheckout };
