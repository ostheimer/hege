import { rolesForFeature } from "@hege/domain";

import { getRequestContext } from "../../../../../server/auth/context";
import { assertRole } from "../../../../../server/auth/service";
import { jsonError, jsonOk } from "../../../../../server/http/responses";
import { deleteReviereinrichtung } from "../../../../../server/modules/reviereinrichtungen/service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

/**
 * Geschützte Bereinigung einer einzelnen Reviereinrichtung samt Fotos (Storage und Datenbank),
 * Kontrollen und Wartungen. Einrichtungen mit zugeordneten Notizen oder Arbeiten werden nicht gelöscht.
 */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { role, revierId } = await getRequestContext();
    assertRole(role, rolesForFeature("reviereinrichtungen-manage"));

    const { id } = await context.params;

    return jsonOk(
      await deleteReviereinrichtung({
        einrichtungId: id,
        revierId
      })
    );
  } catch (error) {
    return jsonError(error);
  }
}
