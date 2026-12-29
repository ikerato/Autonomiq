"use strict";

const crypto = require("node:crypto");

function validatePreStartInspection(inspected, expected) {
  const errors = [];
  if (!Array.isArray(inspected) || inspected.length !== 1 || !inspected[0] || typeof inspected[0] !== "object") {
    return { accepted: false, errors: ["docker_prestart_inspect_shape_invalid"], attestation: null };
  }
  const item = inspected[0];
  const config = item.Config ?? {};
  const host = item.HostConfig ?? {};
  const mounts = Array.isArray(item.Mounts) ? item.Mounts : [];
  const env = Array.isArray(config.Env) ? config.Env : [];
  const security = Array.isArray(host.SecurityOpt) ? host.SecurityOpt : [];
  const caps = Array.isArray(host.CapDrop) ? host.CapDrop : [];
  const expectedEnv = [...expected.baseImageEnv, "HOME=/tmp", "AUTONOMIQ_CHECKOUT_EXPECTED_SHA=" + expected.commitSha].sort();
  const command = ["node", "scripts/development-agent/sandbox_validation_entrypoint.cjs", "node-contract-only"];
  const mount = mounts.length === 1 ? mounts[0] : null;
  const tmpfs = host.Tmpfs ?? {};
  if (item.Id !== expected.containerId) errors.push("docker_container_id_mismatch");
  if (item.Image !== expected.imageId || config.Image !== expected.imageId) errors.push("docker_container_image_mismatch");
  if (config.User !== expected.user) errors.push("docker_container_user_mismatch");
  if (config.WorkingDir !== "/repo") errors.push("docker_container_workdir_mismatch");
  if (JSON.stringify(config.Cmd) !== JSON.stringify(command)) errors.push("docker_container_command_mismatch");
  if (JSON.stringify([...env].sort()) !== JSON.stringify(expectedEnv)) errors.push("docker_container_environment_mismatch");
  if (host.NetworkMode !== "none") errors.push("docker_network_not_disabled");
  if (host.ReadonlyRootfs !== true) errors.push("docker_rootfs_not_readonly");
  if (host.Privileged === true) errors.push("docker_privileged_mode_forbidden");
  if (!caps.includes("ALL")) errors.push("docker_capabilities_not_dropped");
  if (!security.some((value) => value === "no-new-privileges" || value === "no-new-privileges:true")) errors.push("docker_no_new_privileges_missing");
  if (host.PidsLimit !== 64) errors.push("docker_pids_limit_mismatch");
  if (host.Memory !== 256 * 1024 * 1024) errors.push("docker_memory_limit_mismatch");
  if (host.NanoCpus !== 1_000_000_000) errors.push("docker_cpu_limit_mismatch");
  if (tmpfs["/tmp"] !== "rw,noexec,nosuid,nodev,size=32m") errors.push("docker_tmpfs_policy_mismatch");
  if (!mount || mount.Type !== "bind" || mount.Source !== expected.checkoutPath || mount.Destination !== "/repo" || mount.RW !== false) errors.push("docker_checkout_mount_not_readonly");
  if (item.State?.Status !== "created" || item.State?.Running !== false) errors.push("docker_container_not_created");
  if (host.PidMode === "host" || host.IpcMode === "host" || host.CgroupnsMode === "host") errors.push("docker_host_namespace_forbidden");
  if (Array.isArray(host.Devices) && host.Devices.length > 0) errors.push("docker_host_devices_forbidden");
  if (Array.isArray(host.Binds) && host.Binds.length > 0) errors.push("docker_legacy_bind_mounts_forbidden");
  if (env.some((value) => /(TOKEN|SECRET|API_KEY|PASSWORD|CREDENTIAL)/i.test(value))) errors.push("docker_credential_environment_detected");
  if (mounts.length !== 1) errors.push("docker_unexpected_mount_count");
  if (errors.length) return { accepted: false, errors, attestation: null };
  const raw = JSON.stringify(item);
  return {
    accepted: true,
    errors: [],
    attestation: {
      source: "docker_inspect_host_prestart",
      trustLevel: "host_observed_unverified",
      verifiedLocally: true,
      containerIdHash: crypto.createHash("sha256").update(expected.containerId).digest("hex"),
      inspectionSha256: crypto.createHash("sha256").update(raw).digest("hex"),
      imageId: item.Image,
      commitSha: expected.commitSha,
      user: config.User,
      networkMode: host.NetworkMode,
      readOnlyRootfs: host.ReadonlyRootfs,
      capabilitiesDropped: caps.includes("ALL"),
      noNewPrivileges: true,
      pidsLimit: host.PidsLimit,
      memoryBytes: host.Memory,
      nanoCpus: host.NanoCpus,
      checkoutMountReadOnly: mount.RW === false,
      preStartState: item.State.Status,
      executionAllowed: false,
    },
  };
}

module.exports = { validatePreStartInspection };
