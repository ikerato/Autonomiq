"use strict";

const crypto = require("node:crypto");

function validateSandboxPreStart(inspected, expected) {
  const errors = [];
  if (!Array.isArray(inspected) || inspected.length !== 1 || !inspected[0] || typeof inspected[0] !== "object") {
    return { accepted: false, errors: ["docker_prestart_inspect_shape_invalid"], inspectionSha256: null };
  }
  const item = inspected[0];
  const config = item.Config ?? {};
  const host = item.HostConfig ?? {};
  const mounts = Array.isArray(item.Mounts) ? item.Mounts : [];
  const env = Array.isArray(config.Env) ? config.Env : [];
  const caps = Array.isArray(host.CapDrop) ? host.CapDrop : [];
  const security = Array.isArray(host.SecurityOpt) ? host.SecurityOpt : [];
  const mount = mounts.length === 1 ? mounts[0] : null;

  if (item.Id !== expected.containerId) errors.push("docker_container_id_mismatch");
  if (item.Image !== expected.imageId || config.Image !== expected.imageId) errors.push("docker_container_image_mismatch");
  if (config.User !== expected.user) errors.push("docker_container_user_mismatch");
  if (JSON.stringify(config.Cmd) !== JSON.stringify(expected.command)) errors.push("docker_container_command_mismatch");
  if (host.NetworkMode !== "none") errors.push("docker_network_not_disabled");
  if (host.ReadonlyRootfs !== true) errors.push("docker_rootfs_not_readonly");
  if (host.Privileged === true) errors.push("docker_privileged_mode_forbidden");
  if (!caps.includes("ALL")) errors.push("docker_capabilities_not_dropped");
  if (!security.some((value) => value === "no-new-privileges" || value === "no-new-privileges:true")) errors.push("docker_no_new_privileges_missing");
  if (host.PidsLimit !== 64) errors.push("docker_pids_limit_mismatch");
  if (host.Memory !== 256 * 1024 * 1024) errors.push("docker_memory_limit_mismatch");
  if (host.NanoCpus !== 1_000_000_000) errors.push("docker_cpu_limit_mismatch");
  if (typeof host.Tmpfs?.["/tmp"] !== "string" || !/^rw,noexec,nosuid,nodev,size=(?:16m|16777216)$/.test(host.Tmpfs["/tmp"])) errors.push("docker_tmpfs_policy_mismatch");
  if (!mount || mount.Type !== "bind" || mount.Source !== expected.workspacePath || mount.Destination !== "/workspace" || mount.RW !== true) errors.push("docker_workspace_mount_mismatch");
  if (item.State?.Status !== "created" || item.State?.Running !== false) errors.push("docker_container_not_created");
  if (host.PidMode === "host" || host.IpcMode === "host" || host.CgroupnsMode === "host") errors.push("docker_host_namespace_forbidden");
  if (Array.isArray(host.Devices) && host.Devices.length > 0) errors.push("docker_host_devices_forbidden");
  if (Array.isArray(host.Binds) && host.Binds.length > 0) errors.push("docker_legacy_bind_mounts_forbidden");
  if (env.some((value) => /(TOKEN|SECRET|API_KEY|PASSWORD|CREDENTIAL)/i.test(value))) errors.push("docker_credential_environment_detected");
  if (!env.includes("HOME=/tmp")) errors.push("docker_home_environment_missing");
  if (mounts.length !== 1) errors.push("docker_unexpected_mount_count");

  const raw = JSON.stringify(item);
  const inspectionSha256 = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  if (errors.length) return { accepted: false, errors: [...new Set(errors)], inspectionSha256: null };
  return {
    accepted: true,
    errors: [],
    inspectionSha256,
    attestation: {
      source: "docker_inspect_host_prestart",
      trustLevel: "host_observed_unverified",
      verifiedLocally: true,
      containerIdHash: crypto.createHash("sha256").update(expected.containerId).digest("hex"),
      inspectionSha256,
      imageId: item.Image,
      user: config.User,
      networkMode: host.NetworkMode,
      readOnlyRootfs: host.ReadonlyRootfs,
      capabilitiesDropped: true,
      noNewPrivileges: true,
      pidsLimit: host.PidsLimit,
      memoryBytes: host.Memory,
      nanoCpus: host.NanoCpus,
      workspaceMountWritable: mount.RW,
      preStartState: item.State.Status,
      executionAllowed: false,
    },
  };
}

module.exports = { validateSandboxPreStart };
