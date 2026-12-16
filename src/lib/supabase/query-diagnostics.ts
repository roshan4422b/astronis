const missingTableCodes = new Set(["42P01", "PGRST205"]);
const missingColumnCodes = new Set(["42703", "PGRST204"]);
const permissionDeniedCodes = new Set(["42501"]);

export function getSupabaseQueryErrorDiagnostics(code: string | null | undefined) {
  const safeCode = code && /^[A-Z0-9]{4,8}$/.test(code) ? code : "unknown";
  return {
    code: safeCode,
    missingTable: missingTableCodes.has(safeCode),
    missingColumn: missingColumnCodes.has(safeCode),
    permissionDenied: permissionDeniedCodes.has(safeCode),
  };
}
