import type { Reviereinrichtung, ReviereinrichtungListItem } from "@hege/domain";
import { describe, expect, it, vi } from "vitest";

import type {
  ReviereinrichtungDeleteScope,
  ReviereinrichtungPhotoInsert,
  ReviereinrichtungPhotoRecord,
  ReviereinrichtungenRepository,
  ReviereinrichtungUploadScope
} from "./repository";
import { createReviereinrichtungenService } from "./service";

describe("reviereinrichtungen service", () => {
  it("legt eine Ansitzeinrichtung mit Ausrichtung an", async () => {
    const service = createReviereinrichtungenService({
      generateId: () => "einrichtung-new",
      getNow: () => "2026-07-13T10:00:00.000Z",
      repository: createMemoryRepository(),
      useDemoStore: false
    });

    await expect(
      service.create({
        revierId: "revier-1",
        createdByMembershipId: "member-1",
        type: "kanzel",
        name: "Nordkanzel",
        location: { lat: 48.3, lng: 16.7 },
        orientationDegrees: 315,
        details: { capacityPersons: 2 }
      })
    ).resolves.toMatchObject({
      id: "einrichtung-new",
      orientationDegrees: 315,
      details: { capacityPersons: 2 },
      createdAt: "2026-07-13T10:00:00.000Z"
    });
  });

  it("meldet vor der Reviereinrichtungs-Migration einen klaren 503-Fehler", async () => {
    const repository = createMemoryRepository();
    repository.insert = vi.fn(async () => {
      throw Object.assign(new Error('column "orientation_degrees" does not exist'), {
        code: "42703"
      });
    });
    const service = createReviereinrichtungenService({
      repository,
      useDemoStore: false
    });

    await expect(
      service.create({
        revierId: "revier-1",
        createdByMembershipId: "member-1",
        type: "hochstand",
        name: "Legacy-Hochstand",
        location: { lat: 48.3, lng: 16.7 }
      })
    ).rejects.toMatchObject({
      status: 503,
      message: "Reviereinrichtungen müssen in dieser Umgebung zuerst migriert werden."
    });
  });

  it("speichert ein Foto unter dem revierbezogenen Objektpfad", async () => {
    const repository = createMemoryRepository({
      scope: { einrichtungId: "einrichtung-1", revierId: "revier-1", tenantKey: "gaenserndorf" }
    });
    const uploadObject = vi.fn(async (input: { key: string }) => ({
      objectKey: input.key,
      publicUrl: `https://storage.example/${input.key}`
    }));
    const service = createReviereinrichtungenService({
      generatePhotoId: () => "photo-1",
      getNow: () => "2026-07-13T10:05:00.000Z",
      repository,
      uploadObject: uploadObject as never,
      useDemoStore: false
    });

    await expect(
      service.uploadPhoto({
        body: Buffer.from("image"),
        contentType: "image/jpeg",
        einrichtungId: "einrichtung-1",
        fileName: "Nordkanzel.jpg",
        uploadedByMembershipId: "member-1",
        revierId: "revier-1"
      })
    ).resolves.toMatchObject({
      id: "photo-1",
      url: "https://storage.example/gaenserndorf/reviereinrichtungen/einrichtung-1/photo-1-Nordkanzel.jpg"
    });
    expect(repository.insertedPhotos).toHaveLength(1);
  });

  it("ordnet ein direkt hochgeladenes Einrichtungsfoto erst nach der Speicherprüfung zu", async () => {
    const repository = createMemoryRepository({
      scope: { einrichtungId: "einrichtung-1", revierId: "revier-1", tenantKey: "gaenserndorf" }
    });
    const service = createReviereinrichtungenService({
      repository,
      headObject: vi.fn(async () => ({ contentLength: 5_000_000, contentType: "image/png" })),
      getReadUrl: vi.fn(async () => "https://storage.example/signed-get"),
      verifyUploadGrant: vi.fn(() => ({
        version: 1 as const,
        kind: "direct-photo-upload" as const,
        entityType: "reviereinrichtung" as const,
        entityId: "einrichtung-1",
        photoId: "photo-direct",
        objectKey: "gaenserndorf/reviereinrichtungen/einrichtung-1/photo-direct-kanzel.png",
        fileName: "kanzel.png",
        contentType: "image/png" as const,
        sizeBytes: 5_000_000,
        title: "Kanzel",
        revierId: "revier-1",
        membershipId: "member-1",
        issuedAt: 1,
        expiresAt: 9999999999
      })),
      useDemoStore: false
    });

    await expect(service.completePhotoUpload({
      einrichtungId: "einrichtung-1",
      uploadedByMembershipId: "member-1",
      revierId: "revier-1",
      uploadToken: "grant"
    })).resolves.toMatchObject({
      id: "photo-direct",
      title: "Kanzel"
    });
    expect(repository.insertedPhotos).toHaveLength(1);
  });

  it("begrenzt Fotos auf drei und behandelt einen Storage-Ausfall als 503", async () => {
    const scope = { einrichtungId: "einrichtung-1", revierId: "revier-1", tenantKey: "gaenserndorf" };
    const fullService = createReviereinrichtungenService({
      repository: createMemoryRepository({ scope, existingPhotos: 3 }),
      uploadObject: vi.fn(),
      useDemoStore: false
    });
    const command = {
      body: Buffer.from("image"), contentType: "image/jpeg", einrichtungId: "einrichtung-1",
      fileName: "bild.jpg", uploadedByMembershipId: "member-1", revierId: "revier-1"
    };

    await expect(fullService.uploadPhoto(command)).rejects.toMatchObject({ status: 422 });

    const unavailableService = createReviereinrichtungenService({
      repository: createMemoryRepository({ scope }),
      uploadObject: vi.fn(async () => { throw new Error("socket hang up"); }),
      useDemoStore: false
    });
    await expect(unavailableService.uploadPhoto(command)).rejects.toMatchObject({
      status: 503,
      message: "Foto konnte nicht im Storage gespeichert werden."
    });
  });
});

describe("reviereinrichtungen service: gezielt löschen", () => {
  const deleteScope: ReviereinrichtungDeleteScope = {
    einrichtungId: "einrichtung-1",
    objectKeys: ["gaenserndorf/reviereinrichtungen/einrichtung-1/photo-1.jpg"],
    linkedReviermeldungen: 0,
    linkedAufgaben: 0
  };

  it("löscht zuerst die Fotos im Storage und danach den Datensatz", async () => {
    const deleteObject = vi.fn();
    const repository = createMemoryRepository({ deleteScope });
    const service = createReviereinrichtungenService({ deleteObject, repository, useDemoStore: false });

    await expect(
      service.delete({ einrichtungId: "einrichtung-1", revierId: "revier-1" })
    ).resolves.toEqual({
      deleted: true,
      id: "einrichtung-1",
      deletedPhotoObjectKeys: ["gaenserndorf/reviereinrichtungen/einrichtung-1/photo-1.jpg"]
    });
    expect(deleteObject).toHaveBeenCalledWith("gaenserndorf/reviereinrichtungen/einrichtung-1/photo-1.jpg");
    expect(repository.deletedIds).toEqual(["einrichtung-1"]);
  });

  it("behält den Datensatz, wenn das Foto nicht gelöscht werden kann", async () => {
    const repository = createMemoryRepository({ deleteScope });
    const service = createReviereinrichtungenService({
      deleteObject: vi.fn(async () => {
        throw new Error("R2 nicht erreichbar");
      }),
      repository,
      useDemoStore: false
    });

    await expect(
      service.delete({ einrichtungId: "einrichtung-1", revierId: "revier-1" })
    ).rejects.toMatchObject({ status: 503 });
    expect(repository.deletedIds).toEqual([]);
  });

  it("verweigert das Löschen bei zugeordneten Notizen oder Arbeiten", async () => {
    const deleteObject = vi.fn();
    const repository = createMemoryRepository({
      deleteScope: { ...deleteScope, linkedReviermeldungen: 1, linkedAufgaben: 2 }
    });
    const service = createReviereinrichtungenService({ deleteObject, repository, useDemoStore: false });

    await expect(
      service.delete({ einrichtungId: "einrichtung-1", revierId: "revier-1" })
    ).rejects.toMatchObject({ status: 409 });
    expect(deleteObject).not.toHaveBeenCalled();
    expect(repository.deletedIds).toEqual([]);
  });

  it("meldet eine Einrichtung außerhalb des aktiven Reviers als nicht gefunden", async () => {
    const service = createReviereinrichtungenService({
      repository: createMemoryRepository(),
      useDemoStore: false
    });

    await expect(
      service.delete({ einrichtungId: "einrichtung-404", revierId: "revier-1" })
    ).rejects.toMatchObject({ message: "Reviereinrichtung wurde nicht gefunden.", status: 404 });
  });

  it("verweigert das Löschen ohne Datenbank", async () => {
    const service = createReviereinrichtungenService({
      repository: createMemoryRepository({ deleteScope }),
      useDemoStore: true
    });

    await expect(
      service.delete({ einrichtungId: "einrichtung-1", revierId: "revier-1" })
    ).rejects.toMatchObject({ status: 503 });
  });
});

function createMemoryRepository({
  deleteScope,
  existingPhotos = 0,
  scope
}: {
  deleteScope?: ReviereinrichtungDeleteScope;
  existingPhotos?: number;
  scope?: ReviereinrichtungUploadScope;
} = {}): ReviereinrichtungenRepository & {
  deletedIds: string[];
  insertedPhotos: ReviereinrichtungPhotoRecord[];
} {
  const deletedIds: string[] = [];
  const store: Reviereinrichtung[] = [];
  const insertedPhotos: ReviereinrichtungPhotoRecord[] = Array.from({ length: existingPhotos }, (_, index) => ({
    id: `photo-${index}`,
    revierId: "revier-1",
    entityType: "reviereinrichtung",
    entityId: "einrichtung-1",
    uploadedByMembershipId: "member-1",
    title: `Bild ${index}`,
    objectKey: `bild-${index}.jpg`,
    fileName: `bild-${index}.jpg`,
    contentType: "image/jpeg",
    createdAt: "2026-07-13T10:00:00.000Z"
  }));

  return {
    deletedIds,
    insertedPhotos,
    async findDeleteScope(einrichtungId, revierId) {
      return deleteScope?.einrichtungId === einrichtungId && revierId === "revier-1" ? deleteScope : undefined;
    },
    async deleteById(einrichtungId) {
      deletedIds.push(einrichtungId);
      return true;
    },
    async listByRevier() { return []; },
    async insert(entry) {
      store.push(entry);
      return { ...entry, offeneWartungen: 0 } as ReviereinrichtungListItem;
    },
    async countPhotos(einrichtungId) {
      return insertedPhotos.filter((photo) => photo.entityId === einrichtungId).length;
    },
    async findUploadScope(einrichtungId, revierId) {
      return scope?.einrichtungId === einrichtungId && scope.revierId === revierId ? scope : undefined;
    },
    async findPhotoById(photoId, einrichtungId, revierId) {
      return insertedPhotos.find(
        (photo) =>
          photo.id === photoId &&
          photo.entityId === einrichtungId &&
          photo.revierId === revierId
      );
    },
    async insertPhoto(entry: ReviereinrichtungPhotoInsert) {
      const row: ReviereinrichtungPhotoRecord = { ...entry, entityType: "reviereinrichtung" };
      insertedPhotos.push(row);
      return row;
    }
  };
}
