"use strict";
const crypto=require("node:crypto"),fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const REPOSITORY="ikerato/Autonomiq",BRANCH="feature/auth-recovery-test",MAX_OBJECT_BYTES=4*1024*1024;
function rejected(error){return{accepted:false,error,attestation:null,networkPerformed:false,filesWritten:0,commitsCreated:false,sideEffectsPerformed:false};}
function readRegularFile(filePath,maxBytes){
  const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0);
  const fd=fs.openSync(filePath,flags);
  try{
    const s=fs.fstatSync(fd);
    if(!s.isFile()||s.nlink!==1||s.size>maxBytes)throw new Error("git_metadata_file_invalid");
    const bytes=fs.readFileSync(fd);
    const after=fs.fstatSync(fd);
    if(after.ino!==s.ino||after.dev!==s.dev||after.size!==s.size)throw new Error("git_metadata_changed_during_read");
    return bytes;
  }finally{fs.closeSync(fd);}
}
function readLooseGitObject(gitDirectory,sha,type){const objects=path.join(gitDirectory,"objects"),dir=path.join(objects,sha.slice(0,2)),file=path.join(dir,sha.slice(2)),os=fs.lstatSync(objects),ds=fs.lstatSync(dir);if(os.isSymbolicLink()||!os.isDirectory()||ds.isSymbolicLink()||!ds.isDirectory())throw new Error("git_object_directory_invalid");const raw=zlib.inflateSync(readRegularFile(file,MAX_OBJECT_BYTES),{maxOutputLength:MAX_OBJECT_BYTES});const sep=raw.indexOf(0);if(sep<=0)throw new Error("git_object_header_invalid");const m=/^(commit|tree|blob) ([0-9]+)$/.exec(raw.subarray(0,sep).toString("ascii"));if(!m||m[1]!==type)throw new Error("git_object_type_invalid");const payload=raw.subarray(sep+1);if(payload.length!==Number(m[2]))throw new Error("git_object_size_invalid");if(crypto.createHash("sha1").update(raw).digest("hex")!==sha)throw new Error("git_object_hash_mismatch");return payload;}

function verifyGitPathBlob({ repositoryRoot, treeSha, filePath, expectedBlobSha } = {}) {
  if (typeof treeSha !== "string" || !/^[a-f0-9]{40}$/.test(treeSha) ||
      typeof expectedBlobSha !== "string" || !/^[a-f0-9]{40}$/.test(expectedBlobSha) ||
      typeof filePath !== "string" || !filePath || filePath.startsWith("/") ||
      filePath.includes("\\") || filePath.split("/").some((part) => !part || part === "." || part === "..")) {
    return { accepted: false, error: "git_path_blob_input_invalid", blobSha: null };
  }
  try {
    const root = fs.realpathSync.native(repositoryRoot);
    const gitDirectory = path.join(root, ".git");
    let currentTreeSha = treeSha;
    const segments = filePath.split("/");
    for (let index = 0; index < segments.length; index += 1) {
      const tree = readLooseGitObject(gitDirectory, currentTreeSha, "tree");
      let offset = 0;
      let selected = null;
      while (offset < tree.length) {
        const space = tree.indexOf(0x20, offset);
        const nul = tree.indexOf(0x00, space + 1);
        if (space <= offset || nul < 0 || nul + 21 > tree.length) {
          return { accepted: false, error: "git_tree_entry_invalid", blobSha: null };
        }
        const mode = tree.subarray(offset, space).toString("ascii");
        const name = tree.subarray(space + 1, nul).toString("utf8");
        const sha = tree.subarray(nul + 1, nul + 21).toString("hex");
        if (name === segments[index]) {
          selected = { mode, sha };
          break;
        }
        offset = nul + 21;
      }
      if (!selected) return { accepted: false, error: "git_path_not_tracked", blobSha: null };
      if (index < segments.length - 1) {
        if (selected.mode !== "40000") return { accepted: false, error: "git_path_parent_not_tree", blobSha: null };
        currentTreeSha = selected.sha;
      } else {
        if (selected.mode !== "100644" && selected.mode !== "100755") {
          return { accepted: false, error: "git_path_not_regular_blob", blobSha: null };
        }
        readLooseGitObject(gitDirectory, selected.sha, "blob");
        if (selected.sha !== expectedBlobSha) {
          return { accepted: false, error: "git_path_blob_mismatch", blobSha: selected.sha };
        }
        return { accepted: true, error: null, blobSha: selected.sha };
      }
    }
  } catch {
    return { accepted: false, error: "git_path_blob_verification_failed", blobSha: null };
  }
  return { accepted: false, error: "git_path_not_tracked", blobSha: null };
}

function attestGitCheckout({repository,branch,repositoryRoot,expectedCommitSha}={}){if(repository!==REPOSITORY)return rejected("repository_not_allowed");if(branch!==BRANCH)return rejected("branch_not_allowed");if(typeof expectedCommitSha!=="string"||!/^[a-f0-9]{40}$/.test(expectedCommitSha))return rejected("expected_commit_sha_invalid");if(typeof repositoryRoot!=="string"||!repositoryRoot)return rejected("repository_root_invalid");let root,gitDir;try{const rs=fs.lstatSync(repositoryRoot);if(rs.isSymbolicLink()||!rs.isDirectory())return rejected("repository_root_not_real_directory");root=fs.realpathSync.native(repositoryRoot);gitDir=path.join(root,".git");const gs=fs.lstatSync(gitDir);if(gs.isSymbolicLink()||!gs.isDirectory())return rejected("git_metadata_not_real_directory");if(fs.realpathSync.native(gitDir)!==gitDir)return rejected("git_metadata_outside_checkout");}catch{return rejected("git_metadata_unavailable");}
try{const head=readRegularFile(path.join(gitDir,"HEAD"),128).toString("utf8").trim();if(!/^[a-f0-9]{40}$/.test(head))return rejected("git_head_not_detached_commit");if(head!==expectedCommitSha)return rejected("git_head_mismatch");const config=readRegularFile(path.join(gitDir,"config"),16*1024).toString("utf8");if(/^\s*\[remote(?:\s|\])/mi.test(config))return rejected("git_remote_not_allowed");const commit=readLooseGitObject(gitDir,head,"commit");const first=commit.toString("utf8").split("\n",1)[0],match=/^tree ([a-f0-9]{40})$/.exec(first);if(!match)return rejected("git_commit_tree_reference_invalid");readLooseGitObject(gitDir,match[1],"tree");return{accepted:true,error:null,attestation:{repository:REPOSITORY,branch:BRANCH,commitSha:head,treeSha:match[1],headVerified:true,commitObjectVerified:true,treeObjectVerified:true,remoteCount:0},networkPerformed:false,filesWritten:0,commitsCreated:false,sideEffectsPerformed:false};}catch{return rejected("git_checkout_attestation_failed");}}
module.exports={BRANCH,REPOSITORY,attestGitCheckout,verifyGitPathBlob};
