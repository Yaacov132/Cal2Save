// Loaded only by the hosted version (see app.js). The server does the real access check;
// this file just signs in with Google and attaches the ID token to requests.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const app = initializeApp({
  apiKey: 'AIzaSyCawJYZn6tG-rZ_cZg5w-MuP79OnoGqxIw', // public web key, same as the app
  authDomain: 'cal2save.firebaseapp.com',
  projectId: 'cal2save',
  appId: '1:783416107813:web:8dda1a072a641cc84f30cc',
});
const auth = getAuth(app);
const ready = setPersistence(auth, browserSessionPersistence); // signed out when the tab closes

const $ = (id) => document.getElementById(id);

export function startAuth(onSignedIn) {
  $('login').hidden = false;
  for (const id of ['export', 'refresh', 'sourceBadge']) $(id).hidden = true;
  document.querySelector('main').hidden = true;
  $('signIn').addEventListener('click', async () => {
    $('loginError').textContent = '';
    try {
      await ready;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (e) {
      $('loginError').textContent = 'ההתחברות נכשלה (' + (e.code || e.message) + ')';
    }
  });
  $('signOut').addEventListener('click', async () => { await signOut(auth); location.reload(); });
  onAuthStateChanged(auth, (user) => {
    $('login').hidden = Boolean(user);
    for (const id of ['signOut', 'export', 'refresh', 'sourceBadge']) $(id).hidden = !user;
    document.querySelector('main').hidden = !user;
    if (user) onSignedIn();
  });
}

export async function authHeaders() {
  return auth.currentUser ? { Authorization: 'Bearer ' + await auth.currentUser.getIdToken() } : {};
}
