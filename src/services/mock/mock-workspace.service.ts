import { getErpDatabase, resetAllDemoData, updateErpDatabase } from "@/mocks/persistence";
import type {
  MockActivityRecord,
  MockFileRecord,
  MockWorkspaceSettings,
} from "@/mocks/types";

export const mockWorkspaceService = {
  getFiles(): MockFileRecord[] {
    return getErpDatabase().files;
  },

  addFiles(items: MockFileRecord[]): MockFileRecord[] {
    return updateErpDatabase((db) => {
      db.files = [...items, ...db.files];
      return db.files;
    });
  },

  removeFile(id: string): void {
    updateErpDatabase((db) => {
      db.files = db.files.filter((f) => f.id !== id);
    });
  },

  getActivities(): MockActivityRecord[] {
    return getErpDatabase().activities;
  },

  getWorkspaceSettings(): MockWorkspaceSettings {
    return getErpDatabase().workspace;
  },

  updateWorkspaceSettings(patch: Partial<MockWorkspaceSettings>): MockWorkspaceSettings {
    return updateErpDatabase((db) => {
      db.workspace = {
        ...db.workspace,
        ...patch,
      };
      return db.workspace;
    });
  },

  resetAllDemoData() {
    return resetAllDemoData();
  },
};
