const { generaSuggerimenti, traduciNotifica } = require('./geminiService');
const dbService = require('./dbService');
const schedulerService = require('./schedulerService');

async function eseguiTestPianificazione() {
    try {
        console.log("🤖 1. Chiedo a Gemini l'idea...");
        const suggerimenti = await generaSuggerimenti("Nuovi arrivi autunnali in catalogo");
        const scelta = suggerimenti[0];

        console.log("🌍 2. Traduzione in corso...");
        const traduzioni = await traduciNotifica(scelta.titolo, scelta.corpo, ['it', 'en', 'es', 'fr']);

        // Calcoliamo la data di invio: ADESSO + 1 MINUTO
        const adesso = new Date();
        const dataFutura = new Date(adesso.getTime() + 60000); // 60.000 millisecondi = 1 minuto
        const dataFuturaISO = dataFutura.toISOString();

        console.log(`💾 3. Salvo la notifica nel Database impostando l'invio per le: ${dataFutura.toLocaleTimeString()}`);
        
        // Salviamo nel DB
        const nuovoId = await dbService.salvaNotifica("Nuovi arrivi autunnali", traduzioni, dataFuturaISO);
        console.log(`✅ Salvata con successo! ID nel database: ${nuovoId}`);

        console.log("\n🕰️ 4. Avvio lo Scheduler per intercettare la notifica...");
        // Facciamo partire lo scheduler
        await schedulerService.rinfrescaScheduler();

        console.log("\n⏳ In attesa del minuto... NON chiudere questo terminale, altrimenti il timer si interrompe!");

    } catch (error) {
        console.error("Errore nel test di pianificazione:", error);
    }
}

eseguiTestPianificazione();