/** The exact text an owner signs for an action on their vault. Shared by the browser and the server. */
export function ownerMessage(action: string, vault: string, detail: string, issuedAt: string) {
  return `BARYON\n${action} for vault ${vault.toLowerCase()}\n${detail}\nIssued ${issuedAt}`;
}

/** What the owner signs to show their vault on the public board, or take it off. */
export const LIST_DETAIL = { on: "Show this vault on the public board", off: "Take this vault off the public board" } as const;
