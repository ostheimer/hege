import { getRequestContext } from "../../../../../server/auth/context";
import { jsonCreated, jsonError, jsonOk } from "../../../../../server/http/responses";
import { parseCreateAgentKeyPayload } from "../../../../../server/modules/agent-keys/schemas";
import {
  createAgentKeyForAdmin,
  listAgentKeysForAdmin
} from "../../../../../server/modules/agent-keys/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return jsonOk(await listAgentKeysForAdmin(await getRequestContext()));
  } catch (error) {
    return jsonError(error);
  }
}

/** Legt einen Agent-Schlüssel an. Das Geheimnis steht nur in dieser Antwort. */
export async function POST(request: Request) {
  try {
    const context = await getRequestContext();
    const payload = parseCreateAgentKeyPayload(await request.json());
    return jsonCreated(await createAgentKeyForAdmin(context, payload), {
      headers: { "cache-control": "no-store" }
    });
  } catch (error) {
    return jsonError(error);
  }
}
