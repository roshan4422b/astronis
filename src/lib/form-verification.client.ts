const GENERIC_VERIFICATION_ERROR = "Something went wrong, please try again in a moment.";
const RETRYABLE_CAPTCHA_CODES = new Set([
  "captcha_timeout_or_duplicate",
]);
const REFRESHABLE_CAPTCHA_CODES = new Set([
  "captcha_missing_token",
  "captcha_invalid_token",
]);
const REFRESHABLE_HUMAN_PROOF_CODES = new Set(["human_proof_expired"]);

type CaptchaRequestDetail = {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  fresh?: boolean;
};

function verificationScope(form: HTMLElement) {
  return form instanceof HTMLFormElement
    ? form
    : form.closest("form") ?? form.closest<HTMLElement>('[role="dialog"]') ?? form;
}

export async function requestFormCaptchaToken(form: HTMLElement, fresh = false) {
  const scope = verificationScope(form);
  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(GENERIC_VERIFICATION_ERROR));
    }, 8000);
    const detail: CaptchaRequestDetail = {
      resolve: (token) => {
        window.clearTimeout(timer);
        resolve(token);
      },
      reject: (error) => {
        window.clearTimeout(timer);
        reject(new Error(GENERIC_VERIFICATION_ERROR, { cause: error }));
      },
      fresh,
    };
    scope.dispatchEvent(new CustomEvent<CaptchaRequestDetail>("astronis:request-turnstile-token", { detail }));
  });
}

export async function getFormVerification(form: HTMLElement, captchaTokenOverride?: string) {
  const emailVerificationToken =
    form.querySelector<HTMLInputElement>('input[name="emailVerificationToken"]')?.value ?? "";
  const humanVerificationToken =
    form.querySelector<HTMLInputElement>('input[name="humanVerificationToken"]')?.value ?? "";
  if (!emailVerificationToken) {
    throw new Error("Verify your email address before submitting this form.");
  }

  let captchaToken = captchaTokenOverride ?? "";
  if (!humanVerificationToken && !captchaToken) {
    captchaToken = await requestFormCaptchaToken(form, true);
    const input = form.querySelector<HTMLInputElement>('input[name="captchaToken"]');
    if (input) input.value = captchaToken;
  }
  return { captchaToken, emailVerificationToken, humanVerificationToken };
}

export function getEmailVerification(form: HTMLElement) {
  const emailVerificationToken = form.querySelector<HTMLInputElement>('input[name="emailVerificationToken"]')?.value ?? "";
  if (!emailVerificationToken) {
    throw new Error("Verify your email address before submitting this form.");
  }
  const humanVerificationToken =
    form.querySelector<HTMLInputElement>('input[name="humanVerificationToken"]')?.value ?? "";
  return { emailVerificationToken, humanVerificationToken };
}

function updateRequestBody(body: BodyInit | null | undefined, captchaToken: string, humanVerificationToken: string) {
  if (body instanceof FormData) {
    const updated = new FormData();
    body.forEach((value, key) => updated.append(key, value));
    updated.set("captchaToken", captchaToken);
    updated.set("humanVerificationToken", humanVerificationToken);
    return updated;
  }
  if (typeof body === "string") {
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return JSON.stringify({ ...parsed, captchaToken, humanVerificationToken });
      }
    } catch {
      throw new Error(GENERIC_VERIFICATION_ERROR);
    }
  }
  throw new Error(GENERIC_VERIFICATION_ERROR);
}

export async function refreshFormHumanProof(form: HTMLElement) {
  const scope = verificationScope(form);
  const email = scope.querySelector<HTMLInputElement>('input[type="email"], input[name="email"]')?.value.trim() ?? "";
  const website = scope.querySelector<HTMLInputElement>('input[name="website"]')?.value ?? "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const captchaToken = await requestFormCaptchaToken(scope, true);
    const response = await fetch("/api/verification/refresh-human-proof", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, website, captchaToken }),
    });
    const result = await response.json() as {
      humanVerificationToken?: string;
      retryable?: boolean;
    };
    if (response.ok && result.humanVerificationToken) {
      const proofInput = scope.querySelector<HTMLInputElement>('input[name="humanVerificationToken"]');
      if (proofInput) proofInput.value = result.humanVerificationToken;
      return {
        captchaToken,
        humanVerificationToken: result.humanVerificationToken,
      };
    }
    if (!result.retryable || attempt === 1) return null;
  }
  return null;
}

export async function fetchWithCaptchaRetry(
  form: HTMLElement,
  input: RequestInfo | URL,
  init: RequestInit,
) {
  const scope = verificationScope(form);
  const humanVerificationToken =
    scope.querySelector<HTMLInputElement>('input[name="humanVerificationToken"]')?.value ?? "";
  let requestInit = init;
  if (!humanVerificationToken) {
    const captchaToken = await requestFormCaptchaToken(scope, true);
    const captchaInput = scope.querySelector<HTMLInputElement>('input[name="captchaToken"]');
    if (captchaInput) captchaInput.value = captchaToken;
    requestInit = {
      ...init,
      body: updateRequestBody(init.body, captchaToken, humanVerificationToken),
    };
  }
  const firstResponse = await fetch(input, requestInit);
  let failure: { code?: string } | null = null;
  try {
    failure = await firstResponse.clone().json() as { code?: string };
  } catch {
    return firstResponse;
  }
  if (
    !failure.code ||
    (!RETRYABLE_CAPTCHA_CODES.has(failure.code) &&
      !REFRESHABLE_CAPTCHA_CODES.has(failure.code) &&
      !REFRESHABLE_HUMAN_PROOF_CODES.has(failure.code))
  ) return firstResponse;

  try {
    const refreshed = await refreshFormHumanProof(scope);
    if (!refreshed) return firstResponse;
    return fetch(input, {
      ...requestInit,
      body: updateRequestBody(requestInit.body, refreshed.captchaToken, refreshed.humanVerificationToken),
    });
  } catch {
    return firstResponse;
  }
}
