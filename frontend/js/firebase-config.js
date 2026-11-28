const firebaseConfig = {
    apiKey: "AIzaSyDzhoh9ZQvMGleDgGhif0D4ufJzYt86jYo",
    authDomain: "metropulse-5b3fb.firebaseapp.com",
    projectId: "metropulse-5b3fb",
    storageBucket: "metropulse-5b3fb.firebasestorage.app",
    messagingSenderId: "593077026079",
    appId: "1:593077026079:web:e373d5687a1c7c7694042a",
    measurementId: "G-K0N0DMYVHN"
};

firebase.initializeApp(firebaseConfig);
window.metroPulseFirebaseAuth = firebase.auth();
