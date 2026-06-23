const { generaSuggerimenti, traduciNotifica } = require('./geminiService');
const { inviaNotificheTestDispositivo } = require('./firebaseService');
require('dotenv').config();

async function eseguiFlussoCompleto() {
    const tokenTest = process.env.TEST_FCM_TOKEN;

    if (!tokenTest || tokenTest.includes("INSERISCI_QUI")) {
        console.error("❌ Errore: Non hai inserito un TEST_FCM_TOKEN valido nel file .env!");
        return;
    }

    try {
        console.log("🤖 1. Chiedo a Gemini varianti per l'idea...");
        const suggerimenti = await generaSuggerimenti("Sconto del 20% sulle scarpe da ginnastica solo per oggi");
        
        const scelta = suggerimenti[0];
        console.log(`✨ Variante scelta: "${scelta.titolo}"`);

        console.log("\n🌍 2. Chiedo a Gemini di tradurla nelle varie lingue...");
        const traduzioni = await traduciNotifica(scelta.titolo, scelta.corpo, ['it', 'en', 'es', 'fr']);

        console.log("\n🔥 3. Invio i test sequenziali al tuo dispositivo...");
        await inviaNotificheTestDispositivo(traduzioni, tokenTest);

        console.log("\n🏁 Flusso di test completato!");

    } catch (error) {
        console.error("Si è verificato un errore durante il flusso:", error);
    }
}

eseguiFlussoCompleto();