import { beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ getLocalPreference: vi.fn(), setLocalPreference: vi.fn() }));
vi.mock("../src/services", () => ({ services: { fortnitePreference: api } }));
let store: typeof import("../src/stores/preferenceStore").usePreferenceStore;
const preference = { regionCode: "NA", subregionCode: "VA", profilePath: "C:/Profile/ClientSettings.Sav" };
beforeEach(async () => { vi.resetModules(); vi.resetAllMocks(); store = (await import("../src/stores/preferenceStore")).usePreferenceStore; });
it("saves the verified local preference, not a Fortcy-only selection", async () => {
  api.setLocalPreference.mockResolvedValue(preference);
  await store.getState().savePreference("virginia");
  expect(api.setLocalPreference).toHaveBeenCalledWith("virginia");
  expect(store.getState()).toMatchObject({ preference, savedLocally: true, isSaving: false, error: null });
});
it("saves a manually chosen location rather than forcing Virginia", async () => {
  api.setLocalPreference.mockResolvedValue({ ...preference, subregionCode: "OH" });
  await store.getState().savePreference("ohio");
  expect(api.setLocalPreference).toHaveBeenCalledWith("ohio");
  expect(store.getState()).toMatchObject({ preference: { subregionCode: "OH" }, savedLocally: true, isSaving: false });
});
it("unlocks and never reports success when Fortnite is running or saving fails", async () => {
  api.setLocalPreference.mockRejectedValue("Close Fortnite first.");
  await store.getState().savePreference("ohio");
  expect(store.getState()).toMatchObject({ savedLocally: false, isSaving: false, error: "Close Fortnite first." });
});
it("rejects arbitrary IDs and overlapping writes", async () => {
  await store.getState().savePreference("../file"); expect(api.setLocalPreference).not.toHaveBeenCalled();
  let finish!: (value: typeof preference) => void;
  api.setLocalPreference.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const pending = store.getState().savePreference("virginia");
  await store.getState().savePreference("ohio"); expect(api.setLocalPreference).toHaveBeenCalledTimes(1);
  finish(preference); await pending;
});
it("does not let a stale profile read overwrite a successful save", async () => {
  let finish!: (value: typeof preference) => void;
  api.getLocalPreference.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const pending = store.getState().loadPreference(); api.setLocalPreference.mockResolvedValue(preference);
  await store.getState().savePreference("virginia"); finish({ ...preference, subregionCode: "OH" }); await pending;
  expect(store.getState().preference?.subregionCode).toBe("VA");
});
