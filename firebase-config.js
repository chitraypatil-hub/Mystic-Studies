import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";

import {
    initializeAuth,
    inMemoryPersistence,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";

import {
    getDatabase
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-database.js";


const firebaseConfig = {
    apiKey: "AIzaSyA07XdnErHo2n4WIcn-pTruwf_JI_MVLtk",
    authDomain: "mystic-studies-6f946.firebaseapp.com",
    databaseURL: "https://mystic-studies-6f946-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "mystic-studies-6f946",
    storageBucket: "mystic-studies-6f946.firebasestorage.app",
    messagingSenderId: "756326007335",
    appId: "1:756326007335:web:e3b34d087f6f4629380402",
    measurementId: "G-PRF2VRERN6"
};


const app = initializeApp(firebaseConfig);

// Do not restore an old login on app startup. A fresh email/password sign-in
// is required for every full app launch.
const auth = initializeAuth(app, { persistence: inMemoryPersistence });

const database = getDatabase(app);


export {
    app,
    auth,
    database,

    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    signOut,
    onAuthStateChanged
};
