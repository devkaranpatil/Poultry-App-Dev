import { isLoanTerms, type LoanTerms } from "@/lib/loan";
import { numbersOnly } from "@/lib/guestFarm";
import { normalizeFarmConfig, type FarmConfig } from "@/types/farm";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  (import.meta.env.DEV ? "http://localhost:5000" : "");

/** This app saves poultry setups only; the server never lists the polyhouse planner's records. */
export type ConfigurationType = "poultry";
export type AnyConfig = FarmConfig;

const toFarmConfig = (config: Partial<FarmConfig>): FarmConfig => normalizeFarmConfig(config);

export interface SavedConfiguration {
  id: string;
  name: string;
  configType: ConfigurationType;
  config: AnyConfig;
  /** The farmer's own words about the farm; empty when none. */
  description: string;
  /** The farmer's own prices and rates, where they differ from the usual ones. */
  assumptions?: Record<string, number>;
  /** The farmer's own loan terms; null or absent for the bird's usual ones. */
  loanTerms?: LoanTerms | null;
  updatedAt: string;
}

/** A farm's design with the farmer's own prices and loan. */
export interface FarmDesign {
  config: AnyConfig;
  assumptions?: Record<string, number>;
  loanTerms?: LoanTerms | null;
}

/** A refused request, with its HTTP status (0 when the server was not reached). */
export class ConfigurationError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
    this.name = "ConfigurationError";
  }
}

// Saves on their way: the list waits for them, so a farm left a moment ago is shown as it was left.
const saves = new Set<Promise<unknown>>();
const SAVE_WAIT_MS = 5000;

export function trackSave<T>(save: Promise<T>): Promise<T> {
  saves.add(save);
  const done = () => saves.delete(save);
  save.then(done, done);
  return save;
}

async function savesSettled() {
  if (saves.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.allSettled([...saves]), new Promise((resolve) => { timer = setTimeout(resolve, SAVE_WAIT_MS); })]);
  clearTimeout(timer);
}

interface CreateConfigurationInput {
  name: string;
  configType: ConfigurationType;
  config: AnyConfig;
  description?: string;
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    throw new ConfigurationError(payload?.message || "Request failed", response.status);
  }
  return payload as T;
}

function buildConfigurationServerError() {
  if (API_BASE_URL) {
    return `Cannot reach configuration server at ${API_BASE_URL}. Start backend and verify backend/.env (DATABASE_URL, SUPABASE_URL).`;
  }
  return "Cannot reach configuration server. Start backend and set VITE_API_BASE_URL in .env.";
}

async function requestConfigurations(input: RequestInfo | URL, init?: RequestInit) {
  try {
    return await fetch(input, init);
  } catch {
    throw new ConfigurationError(buildConfigurationServerError());
  }
}

/** As the server sends it: the description, prices and loan travel inside the config. */
type StoredConfiguration = Omit<SavedConfiguration, "description" | "assumptions" | "loanTerms" | "config"> & {
  config: AnyConfig & { description?: string; assumptions?: unknown; loanTerms?: unknown };
};

/** The design as the server stores it. */
const storedDesign = ({ config, assumptions, loanTerms }: FarmDesign) => ({
  ...toFarmConfig(config),
  ...(assumptions && Object.keys(assumptions).length > 0 ? { assumptions } : {}),
  ...(loanTerms ? { loanTerms } : {}),
});

function normalizeSavedConfiguration(item: StoredConfiguration): SavedConfiguration {
  const configType = item.configType ?? "poultry";
  const config = toFarmConfig(item.config);
  return {
    ...item,
    configType,
    config,
    description: item.config?.description ?? "",
    assumptions: numbersOnly(item.config?.assumptions),
    loanTerms: isLoanTerms(item.config?.loanTerms) ? item.config.loanTerms : null,
  };
}

export async function createConfiguration(token: string, input: CreateConfigurationInput) {
  const config = toFarmConfig(input.config);

  const response = await requestConfigurations(`${API_BASE_URL}/api/configurations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: input.name,
      configType: input.configType,
      config: input.description?.trim() ? { ...config, description: input.description.trim() } : config,
    }),
  });

  const payload = await parseResponse<{ configuration: StoredConfiguration }>(response);
  return normalizeSavedConfiguration(payload.configuration);
}

/** A new farm under an id of the app's choosing; a name already in use gets a number, so no other farm is overwritten. */
export async function addFarm(token: string, { id, name, description, ...design }: FarmDesign & { id: string; name: string; description?: string }) {
  const response = await requestConfigurations(`${API_BASE_URL}/api/configurations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ id, name, configType: "poultry", config: { ...storedDesign(design), ...(description?.trim() ? { description: description.trim() } : {}) } }),
    // Finishes even if the page is closed meanwhile.
    keepalive: true,
  });
  const payload = await parseResponse<{ configuration: StoredConfiguration }>(response);
  return normalizeSavedConfiguration(payload.configuration);
}

/** Autosave of a farm the account has. Refused with status 409 when it was changed elsewhere after `baseUpdatedAt`. */
export async function saveFarmDesign(token: string, id: string, design: FarmDesign, baseUpdatedAt: string | null) {
  const response = await requestConfigurations(`${API_BASE_URL}/api/configurations/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ config: storedDesign(design), baseUpdatedAt }),
    keepalive: true,
  });
  const payload = await parseResponse<{ configuration: StoredConfiguration }>(response);
  return normalizeSavedConfiguration(payload.configuration);
}

/** Renames a farm and changes its description; the farm itself stays as it is. */
export async function updateConfigurationDetails(token: string, id: string, details: { name: string; description: string }) {
  const response = await requestConfigurations(`${API_BASE_URL}/api/configurations/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(details),
  });
  const payload = await parseResponse<{ configuration: StoredConfiguration }>(response);
  return normalizeSavedConfiguration(payload.configuration);
}

export async function listConfigurations(token: string) {
  await savesSettled();
  const response = await requestConfigurations(`${API_BASE_URL}/api/configurations`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  const payload = await parseResponse<{ configurations: StoredConfiguration[] }>(response);
  return payload.configurations.map(normalizeSavedConfiguration);
}

export async function deleteConfiguration(token: string, id: string) {
  const response = await requestConfigurations(
    `${API_BASE_URL}/api/configurations/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  await parseResponse<{ id: string }>(response);
}
