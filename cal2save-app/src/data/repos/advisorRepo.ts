/** Firestore implementation of AdvisorRepo. Every call is the exact Firestore call advisorClientsService used to make inline. */
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, onSnapshot, writeBatch, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { docItems } from '../advisorPort';
import type { AdvisorRepo } from '../advisorPort';

export type { AdvisorRepo, DocItem } from '../advisorPort';

const activeLinksForClient = (clientUid: string) =>
  query(collection(db, 'advisor_links'), where('clientUid', '==', clientUid), where('active', '==', true));
const activeLinksForAdvisor = (advisorUid: string) =>
  query(collection(db, 'advisor_links'), where('advisorUid', '==', advisorUid), where('active', '==', true));

export const firestoreAdvisorRepo: AdvisorRepo = {
  async getDirectoryEntry(code) {
    const snap = await getDoc(doc(db, 'advisors', code));
    return snap.exists() ? { id: snap.id, data: snap.data() } : null;
  },
  async saveDirectoryEntry(code, data) {
    await setDoc(doc(db, 'advisors', code), data, { merge: true });
  },
  async getLink(linkId) {
    const snap = await getDoc(doc(db, 'advisor_links', linkId));
    return snap.exists() ? snap.data() : null;
  },
  async mergeLink(linkId, data) {
    await setDoc(doc(db, 'advisor_links', linkId), data, { merge: true });
  },
  async updateLink(linkId, data) {
    await updateDoc(doc(db, 'advisor_links', linkId), data);
  },
  async listActiveLinksForClient(clientUid) {
    return docItems(await getDocs(activeLinksForClient(clientUid)));
  },
  async listActiveLinksForAdvisor(advisorUid) {
    return docItems(await getDocs(activeLinksForAdvisor(advisorUid)));
  },
  subscribeActiveLinksForAdvisor(advisorUid, onItems, onError) {
    return onSnapshot(activeLinksForAdvisor(advisorUid), snap => onItems(docItems(snap)), onError);
  },
  subscribeActiveLinksForClient(clientUid, onItems, onError) {
    return onSnapshot(activeLinksForClient(clientUid), snap => onItems(docItems(snap)), onError);
  },
  async listMonths(linkId) {
    return docItems(await getDocs(collection(db, 'advisor_links', linkId, 'months')));
  },
  subscribeMonths(linkId, onItems, onError) {
    return onSnapshot(collection(db, 'advisor_links', linkId, 'months'), snap => onItems(docItems(snap)), onError);
  },
  async commitMonths(linkId, toSet, removed) {
    const batch = writeBatch(db);
    for (const { month, data } of toSet) batch.set(doc(db, 'advisor_links', linkId, 'months', month), data);
    for (const month of removed) batch.delete(doc(db, 'advisor_links', linkId, 'months', month));
    await batch.commit();
  },
  subscribeTasks(linkId, onItems, onError) {
    return onSnapshot(collection(db, 'advisor_links', linkId, 'tasks'), snap => onItems(docItems(snap)), onError);
  },
  async createTask(linkId, task, linkUpdate) {
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'advisor_links', linkId, 'tasks')), task);
    batch.update(doc(db, 'advisor_links', linkId), linkUpdate);
    await batch.commit();
  },
  async updateTask(linkId, taskId, task, linkUpdate) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'advisor_links', linkId, 'tasks', taskId), task);
    batch.update(doc(db, 'advisor_links', linkId), linkUpdate);
    await batch.commit();
  },
  async deleteTask(linkId, taskId) {
    await deleteDoc(doc(db, 'advisor_links', linkId, 'tasks', taskId));
  },
  async updateTaskFields(linkId, taskId, data) {
    await updateDoc(doc(db, 'advisor_links', linkId, 'tasks', taskId), data);
  },
};

let active: AdvisorRepo = firestoreAdvisorRepo;
export const advisorRepo = (): AdvisorRepo => active;
/** test seam / future backend switch */
export function setAdvisorRepo(r: AdvisorRepo) { active = r; }
