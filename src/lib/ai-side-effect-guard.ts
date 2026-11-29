// Guard for tools that DO something (create a booking, send a mail, open the door) when several Gemini keys race in parallel
// (generateTextResilient in ai-gateway.server.ts). Every key runs its own full tool loop, so without this two keys could both
// call e.g. create_phone_booking or leave_message_for_studio. The first attempt that reaches such a tool "claims" the turn: all
// the other attempts are cancelled at once and their own calls of such tools are refused. Read-only tools are never touched, so a
// normal turn is exactly as fast as before; with a single key nothing is wrapped at all.

const SIDE_EFFECT_NAME = /(^|_)(create|send|leave|request|submit|cancel|delete|update|book)(_|$)|open_door/;

/** true for a tool that changes data / sends something (decided by its name, e.g. create_phone_booking, admin_send_email). */
export function isSideEffectTool(name: string): boolean {
  return SIDE_EFFECT_NAME.test(name);
}

/**
 * Returns `claim(attemptId)`: the first caller becomes the owner (and `abortOthers(owner)` runs once), later calls return true
 * only for that same owner and false for everybody else.
 */
export function createSideEffectClaim(abortOthers: (ownerId: number) => void): (attemptId: number) => boolean {
  let owner: number | null = null;
  return (attemptId: number) => {
    if (owner === null) {
      owner = attemptId;
      abortOthers(attemptId);
      return true;
    }
    return owner === attemptId;
  };
}

export const SIDE_EFFECT_REFUSED = {
  ok: false,
  error: true,
  message: "הפעולה הזו כבר מטופלת בבקשה מקבילה — אל תנסי אותה שוב.",
} as const;

/** Copy of `tools` where every side-effect tool first asks `claim`; other tools are returned as they are. */
export function wrapSideEffectTools<T extends Record<string, any> | undefined>(
  tools: T,
  attemptId: number,
  claim: (attemptId: number) => boolean,
): T {
  if (!tools) return tools;
  const out: Record<string, any> = {};
  for (const [name, def] of Object.entries(tools)) {
    if (isSideEffectTool(name) && def && typeof def.execute === "function") {
      out[name] = {
        ...def,
        execute: async (...args: unknown[]) => {
          if (!claim(attemptId)) return SIDE_EFFECT_REFUSED;
          return def.execute(...args);
        },
      };
    } else {
      out[name] = def;
    }
  }
  return out as T;
}
