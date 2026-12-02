import type { CreateAgentKeyPayload } from "@hege/domain";

import { RouteError } from "../../http/errors";

export function parseCreateAgentKeyPayload(input: unknown): CreateAgentKeyPayload {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new RouteError("Der Request-Body muss ein Objekt sein.", 400, "validation-error");
  }

  const value = input as Record<string, unknown>;
  if (typeof value.membershipId !== "string" || !value.membershipId.trim()) {
    throw new RouteError("membershipId ist erforderlich.", 400, "validation-error");
  }
  if (typeof value.label !== "string" || !value.label.trim()) {
    throw new RouteError("label ist erforderlich.", 400, "validation-error");
  }
  if (value.expiresInDays !== undefined && typeof value.expiresInDays !== "number") {
    throw new RouteError("expiresInDays muss eine Zahl sein.", 400, "validation-error");
  }

  return {
    membershipId: value.membershipId.trim(),
    label: value.label.trim(),
    expiresInDays: value.expiresInDays as number | undefined
  };
}
