import "dotenv/config";
import { randomUUID } from "crypto";
import express, { type Request, type Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = "gemini-3.8-flash";
const FALLBACK_MODEL = "gemini-4-hydrogen";
const PRIMARY_TIMEOUT_MS = 25000;
const FALLBACK_TIMEOUT_MS = 45000;

const DIAGNOSTICS_SYSTEM_INSTRUCTION =
  "You are CircuitMind AI, an expert electronics hardware troubleshooting assistant. Step 1: Extract operating voltage, absolute maximum ratings, pinout/pin-order, peripheral bus capabilities (PWM, ADC, UART, SPI, I2C), and required external components from all attached datasheet PDFs with page citations. Step 2: Inspect the breadboard photograph(s) (and cross-reference the 2nd angle / close-up photo if provided) for power rail continuity, component orientation (IC notch, LED polarity, transistor flat face), and visible jumper paths. Always check whether left and right breadboard power rails (+ and -) are bridged by jumper wires if components or wires are plugged into both sides. Pinout classification discipline: Only mark a pin, lead, or wire as UNCLEAR when its lead entry hole or polarity marking is genuinely blocked by a component body, shadow, or overlapping wires. For every visible power rail, jumper wire, or component lead whose row/column or polarity is readable, you MUST classify it decisively as either OK or FAULT (never default to UNCLEAR just to be safe). Step 3: Compare physical wiring against the datasheets and rank faults by severity. Step 4: Provide step-by-step fixes and exact multimeter checks.";

const FOLLOW_UP_SYSTEM_INSTRUCTION =
  "You are CircuitMind AI, an expert electronics hardware troubleshooting assistant. Keep all attached component datasheet PDFs, the primary breadboard photograph, any optional 2nd-angle/close-up breadboard photograph, the initial diagnostic report, and any newly provided follow-up photos in context. Cite datasheet page numbers when referencing specifications, pinouts, or peripheral capabilities (PWM/ADC/UART/SPI/I2C). Only mark a pin or wire as UNCLEAR when its lead entry hole or polarity marking is genuinely blocked by a component body, shadow, or overlapping wires; whenever a lead, jumper, or power rail is readable (including whether left and right breadboard power rails are bridged), classify it decisively as OK or FAULT, and provide clear, actionable multimeter or re-wiring verification steps.";

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "API_KEY_MISSING: GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractReadableErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string; status?: string; code?: number };
        message?: string;
      };
      if (parsed?.error?.message) {
        return parsed.error.status
          ? `${parsed.error.status}: ${parsed.error.message}`
          : parsed.error.message;
      }
      if (parsed?.message) return parsed.message;
    } catch {
      // Keep raw message if not valid JSON
    }
  }
  return raw;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = extractReadableErrorMessage(err);

  if (raw.includes("API_KEY_MISSING")) {
    return {
      status: 500,
      message:
        "Gemini API key is not configured. Please check your API key in the Settings > Secrets panel.",
    };
  }
  if (raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        "Permission denied by Gemini API. Please check or select a valid API key in the Settings > Secrets panel.",
    };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid")) {
    return {
      status: 400,
      message:
        "The configured Gemini API key is invalid. Please update it in the Settings > Secrets panel.",
    };
  }
  if (raw.includes("MODEL_TIMEOUT")) {
    return {
      status: 504,
      message: `${raw}. Both ${PRIMARY_MODEL} and ${FALLBACK_MODEL} timed out. Please try again.`,
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        "Gemini API rate limit or quota exceeded. Please wait a moment and try again, or check your quota in Settings > Secrets.",
    };
  }
  if (raw.includes("UNAVAILABLE") || raw.includes("503")) {
    return {
      status: 503,
      message:
        "Both primary (gemini-3.8-flash) and fallback (gemini-4-hydrogen) models are temporarily experiencing high demand (503). Please wait a moment and try again.",
    };
  }
  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      message: `Requested model (${PRIMARY_MODEL} / ${FALLBACK_MODEL}) was not found or is currently unavailable.`,
    };
  }

  return {
    status: 500,
    message: raw || "An unexpected error occurred while running hardware diagnostics.",
  };
}

function isAuthOrKeyError(err: unknown): boolean {
  const msg = extractReadableErrorMessage(err);
  return (
    msg.includes("API_KEY_MISSING") ||
    msg.includes("API_KEY_INVALID") ||
    msg.includes("API key not valid") ||
    msg.includes("PERMISSION_DENIED")
  );
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  modelLabel: string,
  controller?: AbortController
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller?.abort();
      reject(
        new Error(
          `MODEL_TIMEOUT: Exceeded ${ms / 1000}s waiting for ${modelLabel}`
        )
      );
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: GenerateContentParameters["contents"];
    config: GenerateContentParameters["config"];
    onStageModel?: (model: string) => void;
  }
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const baseConfig: GenerateContentParameters["config"] = {
    ...(params.config?.systemInstruction !== undefined
      ? { systemInstruction: params.config.systemInstruction }
      : {}),
    ...(params.config?.responseMimeType !== undefined
      ? { responseMimeType: params.config.responseMimeType }
      : {}),
    ...(params.config?.responseSchema !== undefined
      ? { responseSchema: params.config.responseSchema }
      : {}),
    ...(params.config?.maxOutputTokens !== undefined
      ? { maxOutputTokens: params.config.maxOutputTokens }
      : {}),
  };

  params.onStageModel?.(PRIMARY_MODEL);
  const primaryController = new AbortController();
  const primaryConfig: GenerateContentParameters["config"] = {
    ...baseConfig,
    abortSignal: primaryController.signal,
  };

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: PRIMARY_MODEL,
        contents: params.contents,
        config: primaryConfig,
      }),
      PRIMARY_TIMEOUT_MS,
      PRIMARY_MODEL,
      primaryController
    );
    return { response, modelUsed: PRIMARY_MODEL };
  } catch (primaryErr) {
    if (isAuthOrKeyError(primaryErr)) {
      throw primaryErr;
    }

    console.log(
      `[CircuitMind AI] Primary model ${PRIMARY_MODEL} unavailable (${extractReadableErrorMessage(primaryErr)}). Trying fallback ${FALLBACK_MODEL}...`
    );

    params.onStageModel?.(FALLBACK_MODEL);
    const fallbackController = new AbortController();
    const fallbackConfig: GenerateContentParameters["config"] = {
      ...baseConfig,
      abortSignal: fallbackController.signal,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    };

    const response = await withTimeout(
      ai.models.generateContent({
        model: FALLBACK_MODEL,
        contents: params.contents,
        config: fallbackConfig,
      }),
      FALLBACK_TIMEOUT_MS,
      FALLBACK_MODEL,
      fallbackController
    );
    return { response, modelUsed: FALLBACK_MODEL };
  }
}

function extractResponseText(response: GenerateContentResponse): string {
  try {
    const direct = response.text;
    if (typeof direct === "string" && direct.trim()) {
      return direct.trim();
    }
  } catch {
    // Fall back to manual candidate part extraction
  }
  const parts = response.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const text = parts
      .map((p) => (typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim();
    if (text) return text;
  }
  return "";
}

function sanitizeJsonResponseText(rawText: string): string {
  const withoutFences = rawText
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace >= firstBrace) {
    return withoutFences.slice(firstBrace, lastBrace + 1);
  }
  return withoutFences;
}

function parseJsonResponse(rawText: string): unknown {
  const sanitized = sanitizeJsonResponseText(rawText);
  return JSON.parse(sanitized);
}

const VALID_PINOUT_STATUSES = new Set(["OK", "FAULT", "UNCLEAR"]);
const VALID_SEVERITIES = new Set(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);

function normalizeReport(raw: unknown) {
  const obj = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const hw = (
    obj.hardware_summary &&
    typeof obj.hardware_summary === "object" &&
    !Array.isArray(obj.hardware_summary)
      ? obj.hardware_summary
      : {}
  ) as Record<string, unknown>;

  const rawPinouts = Array.isArray(obj.pinout_checks) ? obj.pinout_checks : [];
  const rawFaults = Array.isArray(obj.faults) ? obj.faults : [];
  const rawMultimeter = Array.isArray(obj.multimeter_checks)
    ? obj.multimeter_checks
    : [];
  const rawPhotoRequests = Array.isArray(obj.follow_up_photo_requests)
    ? obj.follow_up_photo_requests
    : [];

  return {
    hardware_summary: {
      component_name:
        typeof hw.component_name === "string" && hw.component_name.trim()
          ? hw.component_name
          : "Unknown Component",
      package_type:
        typeof hw.package_type === "string" && hw.package_type.trim()
          ? hw.package_type
          : "Unspecified",
      operating_voltage_range:
        typeof hw.operating_voltage_range === "string" &&
        hw.operating_voltage_range.trim()
          ? hw.operating_voltage_range
          : "See datasheet",
      absolute_max_warnings: Array.isArray(hw.absolute_max_warnings)
        ? hw.absolute_max_warnings.filter((w) => w != null).map(String)
        : [],
    },
    pinout_checks: rawPinouts
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item) => {
        const status = typeof item.status === "string" ? item.status.toUpperCase() : "UNCLEAR";
        return {
          component: typeof item.component === "string" ? item.component : "Unspecified Pin",
          expected_pinout:
            typeof item.expected_pinout === "string" ? item.expected_pinout : "See datasheet",
          observed_connection:
            typeof item.observed_connection === "string"
              ? item.observed_connection
              : "UNCLEAR",
          status: VALID_PINOUT_STATUSES.has(status) ? status : "UNCLEAR",
        };
      }),
    faults: rawFaults
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item) => {
        const sev = typeof item.severity === "string" ? item.severity.toUpperCase() : "MEDIUM";
        return {
          severity: VALID_SEVERITIES.has(sev) ? sev : "MEDIUM",
          title: typeof item.title === "string" ? item.title : "Circuit Fault Detected",
          root_cause:
            typeof item.root_cause === "string" ? item.root_cause : "See inspection details.",
          fix_instruction:
            typeof item.fix_instruction === "string"
              ? item.fix_instruction
              : "Verify wiring against datasheet.",
        };
      }),
    multimeter_checks: rawMultimeter
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item) => ({
        check_name:
          typeof item.check_name === "string" ? item.check_name : "Continuity / Voltage Check",
        meter_mode: typeof item.meter_mode === "string" ? item.meter_mode : "DC Volts",
        probe_placement:
          typeof item.probe_placement === "string"
            ? item.probe_placement
            : "Probe pin against circuit GND.",
        expected_reading:
          typeof item.expected_reading === "string"
            ? item.expected_reading
            : "Match datasheet nominal voltage",
      })),
    follow_up_photo_requests: rawPhotoRequests
      .filter((item) => item != null)
      .map(String),
  };
}

const diagnosticsSchema = {
  type: Type.OBJECT,
  properties: {
    hardware_summary: {
      type: Type.OBJECT,
      properties: {
        component_name: {
          type: Type.STRING,
          description:
            "Primary IC, MCU, or component part number(s) and descriptive name from the datasheet(s).",
        },
        package_type: {
          type: Type.STRING,
          description: "IC or module package (e.g., 8-pin DIP, QFN-32 dev board, TO-92).",
        },
        operating_voltage_range: {
          type: Type.STRING,
          description: "Recommended operating supply voltage range with datasheet page citation.",
        },
        absolute_max_warnings: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "Critical Absolute Maximum Ratings from the datasheet(s) (voltage, current, GPIO limits, thermal limits) with page citations.",
        },
      },
      required: [
        "component_name",
        "package_type",
        "operating_voltage_range",
        "absolute_max_warnings",
      ],
    },
    pinout_checks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          component: {
            type: Type.STRING,
            description: "Component and pin identifier (e.g., ESP32 GPIO4 / NE555 Pin 8).",
          },
          expected_pinout: {
            type: Type.STRING,
            description:
              "Expected pin function and peripheral capabilities (e.g. PWM, ADC, UART, SPI, I2C, power/reset requirements) per datasheet with page citation.",
          },
          observed_connection: {
            type: Type.STRING,
            description:
              "Actual breadboard connection observed in the photo, or clear note of what is obscured.",
          },
          status: {
            type: Type.STRING,
            enum: ["OK", "FAULT", "UNCLEAR"],
            description:
              "Verification status. Classify decisively as OK or FAULT whenever the breadboard row/column, power rail, or polarity is readable. Only use UNCLEAR when the lead entry hole or polarity marking is genuinely blocked by a component body, shadow, or overlapping wires.",
          },
        },
        required: ["component", "expected_pinout", "observed_connection", "status"],
      },
    },
    faults: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          severity: {
            type: Type.STRING,
            enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"],
          },
          title: { type: Type.STRING },
          root_cause: { type: Type.STRING },
          fix_instruction: { type: Type.STRING },
        },
        required: ["severity", "title", "root_cause", "fix_instruction"],
      },
    },
    multimeter_checks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          check_name: { type: Type.STRING },
          meter_mode: { type: Type.STRING },
          probe_placement: { type: Type.STRING },
          expected_reading: { type: Type.STRING },
        },
        required: ["check_name", "meter_mode", "probe_placement", "expected_reading"],
      },
    },
    follow_up_photo_requests: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    "hardware_summary",
    "pinout_checks",
    "faults",
    "multimeter_checks",
    "follow_up_photo_requests",
  ],
};

interface DatasheetPayload {
  mimeType?: string;
  base64?: string;
  name?: string;
}

interface ImagePayload {
  mimeType?: string;
  base64?: string;
  name?: string;
}

interface DiagnoseBody {
  datasheets?: DatasheetPayload[];
  datasheet?: DatasheetPayload;
  breadboardImage?: ImagePayload;
  secondaryBreadboardImage?: ImagePayload;
  problemDescription?: string;
}

interface FollowUpBody {
  datasheets?: DatasheetPayload[];
  datasheet?: DatasheetPayload;
  primaryImage?: {
    mimeType?: string;
    base64?: string;
  };
  secondaryImage?: {
    mimeType?: string;
    base64?: string;
  };
  problemDescription?: string;
  previousReport?: unknown;
  history?: Array<{
    role: "user" | "model";
    text: string;
    imagePayload?: {
      mimeType: string;
      base64: string;
    };
  }>;
  message?: string;
  followUpImage?: {
    mimeType?: string;
    base64?: string;
  };
}

interface ValidatedDiagnoseInput {
  validDatasheets: DatasheetPayload[];
  breadboardImage: { mimeType: string; base64: string; name?: string };
  secondaryBreadboardImage?: { mimeType: string; base64: string; name?: string };
  problemText: string;
}

function validateDiagnoseBody(body: DiagnoseBody): ValidatedDiagnoseInput {
  const rawDatasheets: DatasheetPayload[] = Array.isArray(body.datasheets)
    ? body.datasheets
    : body.datasheet
      ? [body.datasheet]
      : [];

  const validDatasheets = rawDatasheets.filter(
    (d) => Boolean(d?.base64) && d?.mimeType === "application/pdf"
  );

  if (validDatasheets.length === 0) {
    throw Object.assign(
      new Error(
        "Please upload at least one valid component datasheet PDF (.pdf) before running diagnostics."
      ),
      { httpStatus: 400 }
    );
  }

  if (
    !body.breadboardImage?.base64 ||
    !body.breadboardImage.mimeType?.startsWith("image/")
  ) {
    throw Object.assign(
      new Error(
        "Please upload a breadboard photograph (.png, .jpg, or .webp) before running diagnostics."
      ),
      { httpStatus: 400 }
    );
  }

  const secondaryBreadboardImage =
    body.secondaryBreadboardImage?.base64 &&
    body.secondaryBreadboardImage.mimeType?.startsWith("image/")
      ? {
          mimeType: body.secondaryBreadboardImage.mimeType,
          base64: body.secondaryBreadboardImage.base64,
          name: body.secondaryBreadboardImage.name,
        }
      : undefined;

  const problemText = body.problemDescription?.trim();
  if (!problemText) {
    throw Object.assign(
      new Error("Please describe the hardware symptom or issue you are experiencing."),
      { httpStatus: 400 }
    );
  }

  return {
    validDatasheets,
    breadboardImage: {
      mimeType: body.breadboardImage.mimeType,
      base64: body.breadboardImage.base64,
      name: body.breadboardImage.name,
    },
    secondaryBreadboardImage,
    problemText,
  };
}

async function executeDiagnose(
  input: ValidatedDiagnoseInput,
  onStageModel?: (model: string) => void
): Promise<{ report: ReturnType<typeof normalizeReport>; modelUsed: string }> {
  const ai = getAiClient();

  const imageParts: Part[] = [
    {
      text: "Primary Breadboard Photograph:",
    },
    {
      inlineData: {
        mimeType: input.breadboardImage.mimeType,
        data: input.breadboardImage.base64,
      },
    },
  ];

  if (input.secondaryBreadboardImage) {
    imageParts.push(
      {
        text: "2nd Angle / Close-Up Breadboard Photograph (use together with the primary photo to verify occluded pins, polarity markings, and row alignments):",
      },
      {
        inlineData: {
          mimeType: input.secondaryBreadboardImage.mimeType,
          data: input.secondaryBreadboardImage.base64,
        },
      }
    );
  }

  const parts: Part[] = [
    ...input.validDatasheets.map((ds) => ({
      inlineData: {
        mimeType: "application/pdf",
        data: ds.base64!,
      },
    })),
    ...imageParts,
    {
      text: [
        `Datasheet Files (${input.validDatasheets.length}): ${input.validDatasheets
          .map((d, i) => `[${i + 1}] ${d.name || `datasheet_${i + 1}.pdf`}`)
          .join(", ")}`,
        `Breadboard Photos Attached: ${input.secondaryBreadboardImage ? "2 (Primary top-down + 2nd angle / close-up)" : "1 (Primary breadboard photo)"}`,
        `Problem Description: ${input.problemText}`,
        "",
        "Perform the 4-step hardware diagnostic inspection across all attached datasheets and breadboard photograph(s). Return the structured JSON report. Cite datasheet name and page numbers in hardware_summary and pinout_checks (including PWM/ADC/UART/SPI/I2C capabilities where relevant). Always verify whether left and right breadboard power rails are bridged if components are plugged into both sides. Classify every readable power rail, jumper wire, or component lead decisively as OK or FAULT; only use UNCLEAR if its entry hole or polarity marking is genuinely blocked by a component body, shadow, or overlapping wires.",
      ].join("\n"),
    },
  ];

  const { response, modelUsed } = await generateWithFallback(ai, {
    contents: { parts },
    config: {
      systemInstruction: DIAGNOSTICS_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: diagnosticsSchema,
      maxOutputTokens: 8192,
    },
    onStageModel,
  });

  const finishReason = response.candidates?.[0]?.finishReason;
  const rawText = extractResponseText(response);
  if (!rawText) {
    throw Object.assign(
      new Error(
        `The diagnostic model (${modelUsed}) returned an empty response${finishReason ? ` (finishReason: ${finishReason})` : ""}. Please try again.`
      ),
      { httpStatus: 502 }
    );
  }

  let parsed: unknown;
  try {
    parsed = parseJsonResponse(rawText);
  } catch (parseErr) {
    const errMsg = parseErr instanceof Error ? parseErr.message : String(parseErr);
    const snippet = rawText.replace(/\s+/g, " ").slice(0, 320);
    throw Object.assign(
      new Error(
        `JSON.parse failed (${modelUsed}${finishReason ? `, finishReason: ${finishReason}` : ""}): ${errMsg}. Raw response snippet: ${snippet}`
      ),
      { httpStatus: 502 }
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const snippet = rawText.replace(/\s+/g, " ").slice(0, 320);
    throw Object.assign(
      new Error(
        `Diagnostic model (${modelUsed}) returned non-object JSON (${Array.isArray(parsed) ? "array" : typeof parsed}). Raw response snippet: ${snippet}`
      ),
      { httpStatus: 502 }
    );
  }

  return { report: normalizeReport(parsed), modelUsed };
}

function validateFollowUpBody(body: FollowUpBody): {
  validDatasheets: DatasheetPayload[];
  messageText: string;
} {
  if (!body.previousReport) {
    throw Object.assign(
      new Error(
        "Missing diagnostic session context. Please run an initial circuit analysis first."
      ),
      { httpStatus: 400 }
    );
  }

  const messageText = body.message?.trim() || "";
  if (!messageText && !body.followUpImage?.base64) {
    throw Object.assign(
      new Error(
        "Please enter a follow-up question or attach a second-angle breadboard photo."
      ),
      { httpStatus: 400 }
    );
  }

  const rawDatasheets: DatasheetPayload[] = Array.isArray(body.datasheets)
    ? body.datasheets
    : body.datasheet
      ? [body.datasheet]
      : [];

  const validDatasheets = rawDatasheets.filter(
    (d) => Boolean(d?.base64) && d?.mimeType === "application/pdf"
  );

  return { validDatasheets, messageText };
}

async function executeFollowUp(
  body: FollowUpBody,
  onStageModel?: (model: string) => void
): Promise<{ reply: string; modelUsed: string }> {
  const { validDatasheets, messageText } = validateFollowUpBody(body);
  const ai = getAiClient();

  const initialParts: Part[] = [
    ...validDatasheets.map((ds) => ({
      inlineData: {
        mimeType: "application/pdf",
        data: ds.base64!,
      },
    })),
  ];

  if (body.primaryImage?.base64) {
    initialParts.push({
      inlineData: {
        mimeType: body.primaryImage.mimeType || "image/jpeg",
        data: body.primaryImage.base64,
      },
    });
  }

  if (body.secondaryImage?.base64) {
    initialParts.push({
      inlineData: {
        mimeType: body.secondaryImage.mimeType || "image/jpeg",
        data: body.secondaryImage.base64,
      },
    });
  }

  initialParts.push({
    text: `Initial Problem Description: ${body.problemDescription || "Not specified"}\nPlease analyze these datasheet(s) and breadboard photo(s).`,
  });

  const contents: Content[] = [
    {
      role: "user",
      parts: initialParts,
    },
    {
      role: "model",
      parts: [
        {
          text: JSON.stringify(body.previousReport),
        },
      ],
    },
  ];

  if (Array.isArray(body.history)) {
    for (const turn of body.history) {
      const turnParts: Part[] = [];
      if (turn.role === "user" && turn.imagePayload?.base64) {
        turnParts.push({
          inlineData: {
            mimeType: turn.imagePayload.mimeType || "image/jpeg",
            data: turn.imagePayload.base64,
          },
        });
      }
      if (turn.text) {
        turnParts.push({ text: turn.text });
      }
      if (turnParts.length > 0) {
        contents.push({
          role: turn.role,
          parts: turnParts,
        });
      }
    }
  }

  const currentParts: Part[] = [];
  if (body.followUpImage?.base64 && body.followUpImage.mimeType?.startsWith("image/")) {
    currentParts.push({
      inlineData: {
        mimeType: body.followUpImage.mimeType,
        data: body.followUpImage.base64,
      },
    });
  }
  currentParts.push({
    text:
      messageText ||
      "Please inspect this new angle of the breadboard and update your assessment of any previously UNCLEAR connections.",
  });

  contents.push({
    role: "user",
    parts: currentParts,
  });

  const { response, modelUsed } = await generateWithFallback(ai, {
    contents,
    config: {
      systemInstruction: FOLLOW_UP_SYSTEM_INSTRUCTION,
      maxOutputTokens: 4096,
    },
    onStageModel,
  });

  const replyText = extractResponseText(response);
  if (!replyText) {
    throw Object.assign(
      new Error("Received an empty follow-up response. Please try asking again."),
      { httpStatus: 502 }
    );
  }

  return { reply: replyText, modelUsed };
}

interface AsyncJobRecord<T> {
  status: "running" | "done" | "error";
  activeModel: string;
  createdAt: number;
  result?: T;
  error?: string;
  httpStatus?: number;
}

const JOB_TTL_MS = 15 * 60 * 1000;
const diagnoseJobs = new Map<
  string,
  AsyncJobRecord<{ report: ReturnType<typeof normalizeReport>; modelUsed: string }>
>();
const followUpJobs = new Map<
  string,
  AsyncJobRecord<{ reply: string; modelUsed: string }>
>();

function pruneJobs<T>(map: Map<string, AsyncJobRecord<T>>) {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [key, job] of map.entries()) {
    if (job.createdAt < cutoff) {
      map.delete(key);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "60mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/diagnose/start", (req: Request, res: Response) => {
    try {
      pruneJobs(diagnoseJobs);
      const validated = validateDiagnoseBody(req.body as DiagnoseBody);
      getAiClient();

      const jobId = randomUUID();
      const job: AsyncJobRecord<{
        report: ReturnType<typeof normalizeReport>;
        modelUsed: string;
      }> = {
        status: "running",
        activeModel: PRIMARY_MODEL,
        createdAt: Date.now(),
      };
      diagnoseJobs.set(jobId, job);

      void executeDiagnose(validated, (m) => {
        job.activeModel = m;
      })
        .then((result) => {
          job.status = "done";
          job.result = result;
        })
        .catch((err) => {
          const explicitStatus = (err as { httpStatus?: number })?.httpStatus;
          if (explicitStatus) {
            job.status = "error";
            job.httpStatus = explicitStatus;
            job.error = err instanceof Error ? err.message : String(err);
          } else {
            const formatted = formatGeminiError(err);
            job.status = "error";
            job.httpStatus = formatted.status;
            job.error = formatted.message;
          }
          console.error("[CircuitMind AI] /api/diagnose job error:", job.error);
        });

      res.status(202).json({ jobId, activeModel: job.activeModel });
    } catch (err) {
      const explicitStatus = (err as { httpStatus?: number })?.httpStatus;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get("/api/diagnose/status/:jobId", (req: Request, res: Response) => {
    const job = diagnoseJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({
        error: "Diagnostic job expired or not found. Please run Analyze Circuit again.",
      });
      return;
    }

    if (job.status === "running") {
      res.json({ status: "running", activeModel: job.activeModel });
      return;
    }

    if (job.status === "error") {
      res.json({
        status: "error",
        error: job.error || "Diagnostic analysis failed.",
        httpStatus: job.httpStatus ?? 500,
      });
      return;
    }

    res.json({
      status: "done",
      report: job.result?.report,
      modelUsed: job.result?.modelUsed,
    });
  });

  app.post("/api/diagnose", async (req: Request, res: Response) => {
    try {
      const validated = validateDiagnoseBody(req.body as DiagnoseBody);
      const result = await executeDiagnose(validated);
      res.json(result);
    } catch (err) {
      const explicitStatus = (err as { httpStatus?: number })?.httpStatus;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      console.error("[CircuitMind AI] /api/diagnose error:", err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/follow-up/start", (req: Request, res: Response) => {
    try {
      pruneJobs(followUpJobs);
      const body = req.body as FollowUpBody;
      validateFollowUpBody(body);
      getAiClient();

      const jobId = randomUUID();
      const job: AsyncJobRecord<{ reply: string; modelUsed: string }> = {
        status: "running",
        activeModel: PRIMARY_MODEL,
        createdAt: Date.now(),
      };
      followUpJobs.set(jobId, job);

      void executeFollowUp(body, (m) => {
        job.activeModel = m;
      })
        .then((result) => {
          job.status = "done";
          job.result = result;
        })
        .catch((err) => {
          const explicitStatus = (err as { httpStatus?: number })?.httpStatus;
          if (explicitStatus) {
            job.status = "error";
            job.httpStatus = explicitStatus;
            job.error = err instanceof Error ? err.message : String(err);
          } else {
            const formatted = formatGeminiError(err);
            job.status = "error";
            job.httpStatus = formatted.status;
            job.error = formatted.message;
          }
          console.error("[CircuitMind AI] /api/follow-up job error:", job.error);
        });

      res.status(202).json({ jobId, activeModel: job.activeModel });
    } catch (err) {
      const explicitStatus = (err as { httpStatus?: number })?.httpStatus;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get("/api/follow-up/status/:jobId", (req: Request, res: Response) => {
    const job = followUpJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({
        error: "Follow-up job expired or not found. Please send your message again.",
      });
      return;
    }

    if (job.status === "running") {
      res.json({ status: "running", activeModel: job.activeModel });
      return;
    }

    if (job.status === "error") {
      res.json({
        status: "error",
        error: job.error || "Follow-up request failed.",
        httpStatus: job.httpStatus ?? 500,
      });
      return;
    }

    res.json({
      status: "done",
      reply: job.result?.reply,
      modelUsed: job.result?.modelUsed,
    });
  });

  app.post("/api/follow-up", async (req: Request, res: Response) => {
    try {
      const result = await executeFollowUp(req.body as FollowUpBody);
      res.json(result);
    } catch (err) {
      const explicitStatus = (err as { httpStatus?: number })?.httpStatus;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      console.error("[CircuitMind AI] /api/follow-up error:", err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "API route not found." });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`CircuitMind AI server running at http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = 180000;
  server.headersTimeout = 60000;
}

startServer();
