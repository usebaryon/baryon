/** The practice vault's place in the browser, shared by /demo and the "move it here" list in /app. */
export const PRACTICE_KEY = "baryon-practice-v1";
export const PRACTICE_EVENT = "baryon-practice";
/** Ids of practice orders already moved to a real vault, or dismissed there. */
export const PRACTICE_MOVED = "baryon-practice-moved";

/** What the owner signs to move practice orders into a real vault: every order, line by line. */
export const practiceDetail = (texts: string[]) => `Practice orders:\n${texts.join("\n")}`;
