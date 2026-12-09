/**
 * Backend-neutral port for the human-advisor feature: advisor directory (advisors/{code}), links (advisor_links/{linkId}),
 * month history (…/months/{month}) and tasks (…/tasks/{taskId}). GCP migration V2 step 4. No Firebase imports here.
 * Errors from the backend are passed through unchanged: callers (and Hebrew error texts) depend on their `code`
 * ('permission-denied', 'not-found', 'unavailable', 'unauthenticated').
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface DocItem { id: string; data: Record<string, any> }

export interface AdvisorRepo {
  // advisor directory
  getDirectoryEntry(code: string): Promise<DocItem | null>;
  /** merge write */
  saveDirectoryEntry(code: string, data: Record<string, unknown>): Promise<void>;
  // links
  getLink(linkId: string): Promise<Record<string, any> | null>;
  /** merge write (creates the link when missing) */
  mergeLink(linkId: string, data: Record<string, unknown>): Promise<void>;
  /** update of an existing link: rejects with code 'not-found' when it does not exist */
  updateLink(linkId: string, data: Record<string, unknown>): Promise<void>;
  listActiveLinksForClient(clientUid: string): Promise<DocItem[]>;
  listActiveLinksForAdvisor(advisorUid: string): Promise<DocItem[]>;
  subscribeActiveLinksForAdvisor(advisorUid: string, onItems: (items: DocItem[]) => void, onError: (e: unknown) => void): () => void;
  subscribeActiveLinksForClient(clientUid: string, onItems: (items: DocItem[]) => void, onError: (e: unknown) => void): () => void;
  // month history
  listMonths(linkId: string): Promise<DocItem[]>;
  subscribeMonths(linkId: string, onItems: (items: DocItem[]) => void, onError: (e: unknown) => void): () => void;
  /** one atomic write: set the given months, delete the removed ones */
  commitMonths(linkId: string, toSet: Array<{ month: string; data: Record<string, unknown> }>, removed: string[]): Promise<void>;
  // tasks
  subscribeTasks(linkId: string, onItems: (items: DocItem[]) => void, onError: (e: unknown) => void): () => void;
  /** one atomic write: new task + update of the link (advisorActivityAt) */
  createTask(linkId: string, task: Record<string, unknown>, linkUpdate: Record<string, unknown>): Promise<void>;
  /** one atomic write: update of the task + update of the link */
  updateTask(linkId: string, taskId: string, task: Record<string, unknown>, linkUpdate: Record<string, unknown>): Promise<void>;
  deleteTask(linkId: string, taskId: string): Promise<void>;
  updateTaskFields(linkId: string, taskId: string, data: Record<string, unknown>): Promise<void>;
}

export const linkDocPath = (linkId: string) => `advisor_links/${linkId}`;

export function docItems(snap: { docs: Array<{ id: string; data(): any }> }): DocItem[] {
  return snap.docs.map(d => ({ id: d.id, data: d.data() }));
}
