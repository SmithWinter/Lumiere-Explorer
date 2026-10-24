import "reflect-metadata";

import { plainToInstance, Transform } from "class-transformer";
import { Equals, IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength, ValidateIf, validateSync } from "class-validator";

// The only module that reads process.env. Two layers share the same parsing rules:
//   - validateEnvironment(): strict, run once at boot (ConfigModule), reports every invalid variable at once.
//   - appConfig(): typed accessor that re-reads the environment on every call and never throws, so tests can
//     change variables between cases. A value that fails validation falls back to its default; at boot the
//     strict layer has already rejected it where that matters.

const NODE_ENVIRONMENTS = ["development", "production", "test"] as const;

const DEFAULT_PORT = 4000;
const DEFAULT_FRONTEND_ORIGIN = "http://localhost:3000";
const DEFAULT_DATA_DIR = "storage";
const DEFAULT_OTP_RATE_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_OTP_REQUEST_EMAIL_LIMIT = 3;
const DEFAULT_OTP_REQUEST_IP_LIMIT = 20;
const DEFAULT_OTP_VERIFY_IP_EMAIL_LIMIT = 10;
const DEFAULT_OTP_RATE_MAX_BUCKETS = 10_000;

const OTP_VARIABLES = [
  "WIKIEXPLORER_OTP_RATE_WINDOW_MS",
  "WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT",
  "WIKIEXPLORER_OTP_REQUEST_IP_LIMIT",
  "WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT",
  "WIKIEXPLORER_OTP_RATE_MAX_BUCKETS",
] as const;

const VARIABLE_NAMES = [
  "NODE_ENV",
  "WIKIEXPLORER_BACKEND_PORT",
  "WIKIEXPLORER_FRONTEND_ORIGIN",
  "WIKIEXPLORER_DATA_DIR",
  "WIKIEXPLORER_AUTH_SECRET",
  "WIKIEXPLORER_ADMIN_EMAILS",
  "WIKIEXPLORER_RESEND_API_KEY",
  "WIKIEXPLORER_EMAIL_FROM",
  "WIKIEXPLORER_EXPOSE_DEV_OTP",
  "WIKIEXPLORER_TRUST_PROXY_HOPS",
  ...OTP_VARIABLES,
] as const;

type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];

export type AppConfig = {
  nodeEnv: NodeEnvironment | undefined;
  isProduction: boolean;
  isDevelopment: boolean;
  port: number;
  /** Raw comma-separated origin list, undefined when unset (used to build login links in emails). */
  frontendOrigin: string | undefined;
  /** Parsed CORS origins; falls back to the local frontend when the variable is unset. */
  corsOrigins: string[];
  dataDir: string;
  authSecret: string | undefined;
  /** Raw comma-separated bootstrap admin emails. */
  adminEmails: string;
  resendApiKey: string | undefined;
  emailFrom: string | undefined;
  exposeDevOtp: boolean;
  trustProxyHops: number;
  otp: {
    windowMs: number;
    requestEmailLimit: number;
    requestAddressLimit: number;
    verifyAddressEmailLimit: number;
    maxBuckets: number;
  };
};

function trimmed(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

/** A plain non-negative decimal integer, or the original value so the validator can report it. */
function toInteger(value: unknown) {
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) {
      return parsed;
    }
  }
  return value;
}

function integerOr(value: unknown, fallback: number, minimum: number) {
  const parsed = toInteger(trimmed(value));
  return typeof parsed === "number" && parsed >= minimum ? parsed : fallback;
}

function nodeEnvironment(value: unknown): NodeEnvironment | undefined {
  const normalized = trimmed(value)?.toLowerCase();
  return NODE_ENVIRONMENTS.find((candidate) => candidate === normalized);
}

const inProduction = (variables: EnvironmentVariables) => variables.NODE_ENV === "production";
const parseInteger = ({ value }: { value: unknown }) => toInteger(value);

class EnvironmentVariables {
  @IsOptional()
  @IsIn(NODE_ENVIRONMENTS, { message: `NODE_ENV must be one of: ${NODE_ENVIRONMENTS.join(", ")}` })
  NODE_ENV?: string;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_BACKEND_PORT must be an integer between 1 and 65535" })
  @Min(1, { message: "WIKIEXPLORER_BACKEND_PORT must be an integer between 1 and 65535" })
  @Max(65535, { message: "WIKIEXPLORER_BACKEND_PORT must be an integer between 1 and 65535" })
  WIKIEXPLORER_BACKEND_PORT?: number;

  @IsOptional()
  @IsString()
  WIKIEXPLORER_FRONTEND_ORIGIN?: string;

  @IsOptional()
  @IsString()
  WIKIEXPLORER_DATA_DIR?: string;

  @ValidateIf(inProduction)
  // Required at boot in production; no minimum length so the secret already deployed keeps working.
  @MinLength(1, { message: "WIKIEXPLORER_AUTH_SECRET is required in production" })
  WIKIEXPLORER_AUTH_SECRET?: string;

  @IsOptional()
  @IsString()
  WIKIEXPLORER_ADMIN_EMAILS?: string;

  // Mail settings are not required at boot: a missing value makes OTP requests fail with a service
  // error instead, exactly as before.
  @IsOptional()
  @IsString()
  WIKIEXPLORER_RESEND_API_KEY?: string;

  @IsOptional()
  @IsString()
  WIKIEXPLORER_EMAIL_FROM?: string;

  @ValidateIf(inProduction)
  @Transform(({ value }) => trimmed(value)?.toLowerCase() === "true")
  @Equals(false, { message: "WIKIEXPLORER_EXPOSE_DEV_OTP must be false or unset in production" })
  WIKIEXPLORER_EXPOSE_DEV_OTP?: boolean;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_TRUST_PROXY_HOPS must be a non-negative integer" })
  @Min(0, { message: "WIKIEXPLORER_TRUST_PROXY_HOPS must be a non-negative integer" })
  WIKIEXPLORER_TRUST_PROXY_HOPS?: number;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_OTP_RATE_WINDOW_MS must be a positive integer" })
  @Min(1, { message: "WIKIEXPLORER_OTP_RATE_WINDOW_MS must be a positive integer" })
  WIKIEXPLORER_OTP_RATE_WINDOW_MS?: number;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT must be a positive integer" })
  @Min(1, { message: "WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT must be a positive integer" })
  WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT?: number;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_OTP_REQUEST_IP_LIMIT must be a positive integer" })
  @Min(1, { message: "WIKIEXPLORER_OTP_REQUEST_IP_LIMIT must be a positive integer" })
  WIKIEXPLORER_OTP_REQUEST_IP_LIMIT?: number;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT must be a positive integer" })
  @Min(1, { message: "WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT must be a positive integer" })
  WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT?: number;

  @IsOptional()
  @Transform(parseInteger)
  @IsInt({ message: "WIKIEXPLORER_OTP_RATE_MAX_BUCKETS must be a positive integer" })
  @Min(1, { message: "WIKIEXPLORER_OTP_RATE_MAX_BUCKETS must be a positive integer" })
  WIKIEXPLORER_OTP_RATE_MAX_BUCKETS?: number;
}

/** Picks the known variables, trims them and treats blank values as unset. */
function normalizeEnvironment(source: Record<string, unknown>) {
  const normalized: Record<string, string | undefined> = {};
  for (const name of VARIABLE_NAMES) {
    normalized[name] = trimmed(source[name]);
  }
  normalized.NODE_ENV = normalized.NODE_ENV?.toLowerCase();

  // Outside production an unusable OTP limit keeps falling back to its default (development bypasses
  // these buckets anyway); production refuses to boot with one.
  if (normalized.NODE_ENV !== "production") {
    for (const name of OTP_VARIABLES) {
      if (normalized[name] !== undefined && integerOr(normalized[name], 0, 1) === 0) {
        normalized[name] = undefined;
      }
    }
  }
  return normalized;
}

/**
 * Strict boot-time validation. Throws one error that lists every invalid variable, and returns the
 * source unchanged so Nest does not rewrite process.env with converted values.
 */
export function validateEnvironment<T extends Record<string, unknown>>(source: T): T {
  const instance = plainToInstance(EnvironmentVariables, normalizeEnvironment(source));
  const errors = validateSync(instance);
  if (errors.length === 0) {
    return source;
  }

  // A rejected boot is still written to the file log. Nest copies .env values into process.env only
  // after validation succeeds, so expose the configured data directory to the log writer here.
  const dataDirectory = trimmed(source.WIKIEXPLORER_DATA_DIR);
  if (dataDirectory && trimmed(process.env.WIKIEXPLORER_DATA_DIR) === undefined) {
    process.env.WIKIEXPLORER_DATA_DIR = dataDirectory;
  }

  // IsInt and Min share one message per variable; report it once.
  const messages = new Set(errors.flatMap((error) => Object.values(error.constraints ?? {})));
  const lines = [...messages].map((message) => `  - ${message}`);
  const plural = lines.length === 1 ? "" : "s";
  throw new Error(`Invalid environment configuration (${lines.length} problem${plural}):\n${lines.join("\n")}`);
}

/** Typed view of the environment. Re-reads `env` on every call and never throws. */
export function appConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = nodeEnvironment(env.NODE_ENV);
  const frontendOrigin = trimmed(env.WIKIEXPLORER_FRONTEND_ORIGIN);
  const port = integerOr(env.WIKIEXPLORER_BACKEND_PORT, DEFAULT_PORT, 1);

  return {
    nodeEnv,
    isProduction: nodeEnv === "production",
    isDevelopment: nodeEnv === "development",
    port: port <= 65535 ? port : DEFAULT_PORT,
    frontendOrigin,
    corsOrigins: (frontendOrigin ?? DEFAULT_FRONTEND_ORIGIN)
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    dataDir: trimmed(env.WIKIEXPLORER_DATA_DIR) ?? DEFAULT_DATA_DIR,
    authSecret: trimmed(env.WIKIEXPLORER_AUTH_SECRET),
    adminEmails: env.WIKIEXPLORER_ADMIN_EMAILS ?? "",
    resendApiKey: trimmed(env.WIKIEXPLORER_RESEND_API_KEY),
    emailFrom: trimmed(env.WIKIEXPLORER_EMAIL_FROM),
    exposeDevOtp: trimmed(env.WIKIEXPLORER_EXPOSE_DEV_OTP)?.toLowerCase() === "true",
    trustProxyHops: integerOr(env.WIKIEXPLORER_TRUST_PROXY_HOPS, 0, 0),
    otp: {
      windowMs: integerOr(env.WIKIEXPLORER_OTP_RATE_WINDOW_MS, DEFAULT_OTP_RATE_WINDOW_MS, 1),
      requestEmailLimit: integerOr(env.WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT, DEFAULT_OTP_REQUEST_EMAIL_LIMIT, 1),
      requestAddressLimit: integerOr(env.WIKIEXPLORER_OTP_REQUEST_IP_LIMIT, DEFAULT_OTP_REQUEST_IP_LIMIT, 1),
      verifyAddressEmailLimit: integerOr(env.WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT, DEFAULT_OTP_VERIFY_IP_EMAIL_LIMIT, 1),
      maxBuckets: integerOr(env.WIKIEXPLORER_OTP_RATE_MAX_BUCKETS, DEFAULT_OTP_RATE_MAX_BUCKETS, 1),
    },
  };
}
