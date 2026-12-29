"use strict";

const { normalizeModelResponse } = require("./response_adapter.cjs");

function evaluateWorkersAITransportResult({ transportResult, provider, model, caseDefinition }) {
  if (!transportResult || typeof transportResult !== "object") {
    return { accepted: false, errors: ["transport_result_invalid"], executable: false, approvalRequired: true, transportInvoked: false };
  }
  if (transportResult.ok !== true) {
    const errors = Array.isArray(transportResult.errors) && transportResult.errors.every((item) => typeof item === "string")
      ? transportResult.errors.slice(0, 20)
      : ["provider_request_failed"];
    return { accepted: false, errors, executable: false, approvalRequired: true, transportInvoked: transportResult.invoked === true };
  }
  if (transportResult.invoked !== true || !transportResult.response ||
      typeof transportResult.response.content !== "string" || transportResult.response.content.length === 0) {
    return { accepted: false, errors: ["transport_success_shape_invalid"], executable: false, approvalRequired: true, transportInvoked: false };
  }
  const normalized = normalizeModelResponse({
    provider, model, caseDefinition,
    payload: { choices: [{ message: { content: transportResult.response.content } }] },
  });
  return { ...normalized, transportInvoked: true, executable: false, approvalRequired: true };
}
module.exports = { evaluateWorkersAITransportResult };
