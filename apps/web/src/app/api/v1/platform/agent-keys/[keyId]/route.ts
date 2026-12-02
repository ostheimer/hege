import { getRequestContext } from "../../../../../../server/auth/context";
import { jsonError, jsonOk } from "../../../../../../server/http/responses";
import { revokeAgentKeyForAdmin } from "../../../../../../server/modules/agent-keys/service";

export const dynamic = "force-dynamic";

/** Widerruft einen Agent-Schlüssel; die nächste Anfrage damit wird sofort abgelehnt. */
export async function DELETE(_request: Request, props: { params: Promise<{ keyId: string }> }) {
  try {
    const { keyId } = await props.params;
    return jsonOk(await revokeAgentKeyForAdmin(await getRequestContext(), keyId));
  } catch (error) {
    return jsonError(error);
  }
}
