import type { PhotoAsset, Reviereinrichtung, ReviereinrichtungListItem } from "@hege/domain";
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "../../db/client";
import { isMissingColumnError } from "../../db/compat";
import {
  reviereinrichtungKontrollen,
  reviereinrichtungWartungen,
  reviereinrichtungen,
  aufgaben,
  mediaAssets,
  reviere,
  reviermeldungen
} from "../../db/schema";
import { getStorageReadUrl, isStorageConfigured } from "../../storage/s3";
import { normalizeDeAtVisibleText } from "../../text/de-at";
import {
  mapDbReviereinrichtungToListItem,
  type ReviereinrichtungRecordForMapping
} from "./mappers";

export interface ReviereinrichtungenRepository {
  listByRevier(revierId: string): Promise<ReviereinrichtungListItem[]>;
  insert(entry: Reviereinrichtung): Promise<ReviereinrichtungListItem>;
  countPhotos(einrichtungId: string): Promise<number>;
  findUploadScope(einrichtungId: string, revierId: string): Promise<ReviereinrichtungUploadScope | undefined>;
  findPhotoById(
    photoId: string,
    einrichtungId: string,
    revierId: string
  ): Promise<ReviereinrichtungPhotoRecord | undefined>;
  insertPhoto(entry: ReviereinrichtungPhotoInsert): Promise<ReviereinrichtungPhotoRecord>;
  findDeleteScope(einrichtungId: string, revierId: string): Promise<ReviereinrichtungDeleteScope | undefined>;
  deleteById(einrichtungId: string, revierId: string): Promise<boolean>;
}

export interface ReviereinrichtungDeleteScope {
  einrichtungId: string;
  objectKeys: string[];
  linkedReviermeldungen: number;
  linkedAufgaben: number;
}

export interface ReviereinrichtungUploadScope {
  einrichtungId: string;
  revierId: string;
  tenantKey: string;
}

export interface ReviereinrichtungPhotoInsert {
  id: string;
  revierId: string;
  entityId: string;
  uploadedByMembershipId: string;
  title: string;
  objectKey: string;
  fileName: string;
  contentType: string;
  createdAt: string;
}

export type ReviereinrichtungPhotoRecord = typeof mediaAssets.$inferSelect;

export function createDbReviereinrichtungenRepository(): ReviereinrichtungenRepository {
  // Verbindung erst beim Zugriff öffnen; Preview-Builds benötigen keine Datenbank.


  return {
    async findDeleteScope(einrichtungId, revierId) {
      const db = getDb();
      const [row] = await db
        .select({ einrichtungId: reviereinrichtungen.id })
        .from(reviereinrichtungen)
        .where(and(eq(reviereinrichtungen.id, einrichtungId), eq(reviereinrichtungen.revierId, revierId)))
        .limit(1);

      if (!row) {
        return undefined;
      }

      const [photos, [meldungen], [tasks]] = await Promise.all([
        db
          .select({ objectKey: mediaAssets.objectKey })
          .from(mediaAssets)
          .where(
            and(
              eq(mediaAssets.revierId, revierId),
              eq(mediaAssets.entityType, "reviereinrichtung"),
              eq(mediaAssets.entityId, einrichtungId)
            )
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(reviermeldungen)
          .where(
            and(
              eq(reviermeldungen.revierId, revierId),
              eq(reviermeldungen.relatedType, "reviereinrichtung"),
              eq(reviermeldungen.relatedId, einrichtungId)
            )
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(aufgaben)
          .where(
            and(
              eq(aufgaben.revierId, revierId),
              eq(aufgaben.sourceType, "reviereinrichtung"),
              eq(aufgaben.sourceId, einrichtungId)
            )
          )
      ]);

      return {
        einrichtungId: row.einrichtungId,
        objectKeys: photos.map((photo) => photo.objectKey),
        linkedReviermeldungen: meldungen?.count ?? 0,
        linkedAufgaben: tasks?.count ?? 0
      };
    },

    async deleteById(einrichtungId, revierId) {
      return getDb().transaction(async (tx) => {
        const [owned] = await tx
          .select({ id: reviereinrichtungen.id })
          .from(reviereinrichtungen)
          .where(and(eq(reviereinrichtungen.id, einrichtungId), eq(reviereinrichtungen.revierId, revierId)))
          .limit(1);

        if (!owned) {
          return false;
        }

        await tx
          .delete(mediaAssets)
          .where(
            and(
              eq(mediaAssets.revierId, revierId),
              eq(mediaAssets.entityType, "reviereinrichtung"),
              eq(mediaAssets.entityId, einrichtungId)
            )
          );
        await tx
          .delete(reviereinrichtungKontrollen)
          .where(eq(reviereinrichtungKontrollen.einrichtungId, einrichtungId));
        await tx
          .delete(reviereinrichtungWartungen)
          .where(eq(reviereinrichtungWartungen.einrichtungId, einrichtungId));

        const deleted = await tx
          .delete(reviereinrichtungen)
          .where(and(eq(reviereinrichtungen.id, einrichtungId), eq(reviereinrichtungen.revierId, revierId)))
          .returning({ id: reviereinrichtungen.id });

        return deleted.length > 0;
      });
    },

    async listByRevier(revierId) {
      const entries = await listReviereinrichtungRows(getDb(), revierId);

      if (entries.length === 0) {
        return [];
      }

      const einrichtungIds = entries.map((entry) => entry.id);
      const [kontrollen, wartungen, photoRows] = await Promise.all([
        getDb()
          .select()
          .from(reviereinrichtungKontrollen)
          .where(inArray(reviereinrichtungKontrollen.einrichtungId, einrichtungIds))
          .orderBy(desc(reviereinrichtungKontrollen.createdAt)),
        getDb()
          .select()
          .from(reviereinrichtungWartungen)
          .where(inArray(reviereinrichtungWartungen.einrichtungId, einrichtungIds))
          .orderBy(reviereinrichtungWartungen.dueAt),
        isStorageConfigured()
          ? getDb()
              .select()
              .from(mediaAssets)
              .where(
                and(
                  eq(mediaAssets.entityType, "reviereinrichtung"),
                  inArray(mediaAssets.entityId, einrichtungIds)
                )
              )
              .orderBy(desc(mediaAssets.createdAt))
          : Promise.resolve([])
      ]);

      return Promise.all(
        entries.map(async (entry) =>
          mapDbReviereinrichtungToListItem(
            entry,
            kontrollen.filter((record) => record.einrichtungId === entry.id),
            wartungen.filter((record) => record.einrichtungId === entry.id),
            await Promise.all(
              photoRows
                .filter((record) => record.entityId === entry.id)
                .map(mapPhotoRecordToDomain)
            )
          )
        )
      );
    },

    async insert(entry) {
      const [row] = await getDb()
        .insert(reviereinrichtungen)
        .values({
          id: entry.id,
          revierId: entry.revierId,
          type: entry.type,
          name: entry.name,
          status: entry.status,
          locationLat: entry.location.lat,
          locationLng: entry.location.lng,
          locationLabel: entry.location.label ?? null,
          beschreibung: entry.beschreibung ?? null,
          orientationDegrees: entry.orientationDegrees ?? null,
          details: entry.details ?? null,
          createdByMembershipId: entry.createdByMembershipId ?? null,
          createdAt: entry.createdAt,
          updatedAt: entry.createdAt
        })
        .returning();

      if (!row) {
        throw new Error("Reviereinrichtung konnte nicht gespeichert werden.");
      }

      return mapDbReviereinrichtungToListItem(row, [], [], []);
    },

    async countPhotos(einrichtungId) {
      const [row] = await getDb()
        .select({ value: sql<number>`count(*)::int` })
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.entityType, "reviereinrichtung"),
            eq(mediaAssets.entityId, einrichtungId)
          )
        );

      return Number(row?.value ?? 0);
    },

    async findUploadScope(einrichtungId, revierId) {
      const [row] = await getDb()
        .select({
          einrichtungId: reviereinrichtungen.id,
          revierId: reviereinrichtungen.revierId,
          tenantKey: reviere.tenantKey
        })
        .from(reviereinrichtungen)
        .innerJoin(reviere, eq(reviere.id, reviereinrichtungen.revierId))
        .where(
          and(eq(reviereinrichtungen.id, einrichtungId), eq(reviereinrichtungen.revierId, revierId))
        )
        .limit(1);

      return row ?? undefined;
    },

    async findPhotoById(photoId, einrichtungId, revierId) {
      const [row] = await getDb()
        .select()
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.id, photoId),
            eq(mediaAssets.revierId, revierId),
            eq(mediaAssets.entityType, "reviereinrichtung"),
            eq(mediaAssets.entityId, einrichtungId)
          )
        )
        .limit(1);

      return row;
    },

    async insertPhoto(entry) {
      const [row] = await getDb()
        .insert(mediaAssets)
        .values({
          id: entry.id,
          revierId: entry.revierId,
          entityType: "reviereinrichtung",
          entityId: entry.entityId,
          uploadedByMembershipId: entry.uploadedByMembershipId,
          title: entry.title,
          objectKey: entry.objectKey,
          fileName: entry.fileName,
          contentType: entry.contentType,
          createdAt: entry.createdAt
        })
        .returning();

      if (!row) {
        throw new Error("Foto konnte nicht gespeichert werden.");
      }

      return row;
    }
  };
}

async function listReviereinrichtungRows(
  db: ReturnType<typeof getDb>,
  revierId: string
): Promise<ReviereinrichtungRecordForMapping[]> {
  try {
    return await db
      .select()
      .from(reviereinrichtungen)
      .where(eq(reviereinrichtungen.revierId, revierId))
      .orderBy(reviereinrichtungen.name);
  } catch (error) {
    if (!isMissingColumnError(error, "reviereinrichtungen", "orientation_degrees")) {
      throw error;
    }
  }

  return db
    .select({
      id: reviereinrichtungen.id,
      revierId: reviereinrichtungen.revierId,
      type: reviereinrichtungen.type,
      name: reviereinrichtungen.name,
      status: reviereinrichtungen.status,
      locationLat: reviereinrichtungen.locationLat,
      locationLng: reviereinrichtungen.locationLng,
      locationLabel: reviereinrichtungen.locationLabel,
      beschreibung: reviereinrichtungen.beschreibung
    })
    .from(reviereinrichtungen)
    .where(eq(reviereinrichtungen.revierId, revierId))
    .orderBy(reviereinrichtungen.name);
}

async function mapPhotoRecordToDomain(record: ReviereinrichtungPhotoRecord): Promise<PhotoAsset> {
  return {
    id: record.id,
    title: normalizeDeAtVisibleText(record.title),
    url: await getStorageReadUrl(record.objectKey),
    createdAt: record.createdAt
  };
}
