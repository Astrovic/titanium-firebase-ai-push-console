require('dotenv').config();
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Inizializziamo l'SDK di Gemini utilizzando la chiave API memorizzata nelle variabili d'ambiente (.env)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// ConfiguriAMO il modello di punta per compiti veloci ed economici (gemini-2.5-flash-lite)
const model = genAI.getGenerativeModel({ 
    model: "gemini-2.5-flash-lite",
    // 🌟 Impostazione cruciale: costringe l'engine di Google a rispondere SEMPRE con un JSON valido,
    // eliminando il rischio che l'AI inserisca testo discorsivo o blocchi di codice markdown (```json ... ```)
    generationConfig: { responseMimeType: "application/json" } 
});

/**
 * Funzione 1: Analizza un'idea testuale fornita dall'utente e genera 3 varianti creative di notifiche push
 * @param {string} ideaUtente - Il concetto o l'argomento base inserito nel pannello
 * @returns {Promise<Array>} Un array di 3 oggetti contenenti id, titolo e corpo
 */
async function generaSuggerimenti(ideaUtente) {
    // Tronchiamo la stringa nei log se è troppo lunga, per mantenere pulito il terminale
    const ideaAnteprima = ideaUtente.length > 40 ? ideaUtente.substring(0, 40) + "..." : ideaUtente;
    console.log(`🤖 [Gemini AI] Richiesta varianti per idea: "${ideaAnteprima}"`);

    const prompt = `
    Sei un copywriter esperto di notifiche push app mobile. Analizza l'idea: "${ideaUtente}".
    Genera 3 varianti per una notifica push. Fornisci un "titolo" (max 50 car) e un "corpo" (max 150 car).
    Rispondi ESCLUSIVAMENTE con un array JSON:
    [
      {"id": 1, "titolo": "Titolo 1", "corpo": "Corpo 1"},
      {"id": 2, "titolo": "Titolo 2", "corpo": "Corpo 2"},
      {"id": 3, "titolo": "Titolo 3", "corpo": "Corpo 3"}
    ]`;

    try {
        const result = await model.generateContent(prompt);
        const risposteVarianti = JSON.parse(result.response.text());
        
        console.log(`✅ [Gemini AI] Suggerimenti generati con successo. Varianti restituite: ${risposteVarianti.length}`);
        return risposteVarianti;
    } catch (error) {
        console.error(`❌ [Gemini AI] Errore durante la generazione dei suggerimenti:`, error.message);
        throw error; // Rilanciamo l'errore per farlo gestire dal router Express (server.js)
    }
}

/**
 * Funzione 2: Traduce e adatta contestualmente titolo, corpo e i campi personalizzati (ove applicabile) nelle lingue scelte
 * @param {string} titolo - Titolo originale in italiano
 * @param {string} corpo - Corpo originale in italiano
 * @param {Array<string>} lingue - Array di codici lingua richiesti (es. ['en', 'es'])
 * @param {Object} campiCustom - Oggetto chiave-valore dei parametri personalizzati (custom fields) della notifica
 * @returns {Promise<Object>} Un oggetto mappato per lingua con all'interno i testi tradotti e i campi custom
 */
async function traduciNotificaConfigurata(titolo, corpo, lingue, campiCustom) {
    console.log(`🤖 [Gemini AI] Avvio processo di traduzione. Lingue target richieste: [${lingue.join(', ')}]`);

    const prompt = `
    Prendi questa notifica base in italiano:
    Titolo: "${titolo}"
    Corpo: "${corpo}"
    
    E prendi questo oggetto di campi personalizzati (chiave-valore):
    ${JSON.stringify(campiCustom)}

    Traduci e adatta i testi nelle seguenti lingue: ${lingue.join(', ')}.
    IMPORTANTE: Se tra i campi personalizzati compaiono chiavi come "title" o "body", traduci anche i loro valori in linea con la lingua di destinazione. Campi come "amount", "url", o "android_channel" non vanno tradotti ma mantenuti identici.
    Tutti i valori dell'oggetto "custom_fields" finale devono essere stringhe.

    Rispondi ESCLUSIVAMENTE con un oggetto JSON strutturato esattamente così (usa le chiavi "title" e "body" in inglese per compatibilità con il frontend):
    {
      "it": { "title": "${titolo}", "body": "${corpo}", "custom_fields": ${JSON.stringify(campiCustom)} },
      ...genera le traduzioni per le altre lingue richieste usando sempre "title", "body" e "custom_fields"...
    }`;

    try {
        const result = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: prompt }] }]
        });

        let rawText = result.response.text();
        
        // 🛡️ Filtro di Sicurezza: Rimuove i caratteri di controllo ASCII invisibili (intervalli 0x00-0x1F e 0x7F-0x9F).
        // A volte i modelli LLM inseriscono involontariamente tabulazioni o ritorni a capo reali dentro le stringhe, 
        // mandando in crash il JSON.parse() nativo di Node.js.
        rawText = rawText.replace(/[\u0000-\u001F\u007F-\u009F]/g, "");
        
        const jsonTradotto = JSON.parse(rawText);
        
        // Loggiamo l'elenco delle chiavi effettivamente generate dall'AI per conferma visiva
        const lingueEffettive = Object.keys(jsonTradotto);
        console.log(`✅ [Gemini AI] Traduzione completata e verificata per le lingue: [${lingueEffettive.join(', ')}]`);
        
        return jsonTradotto;
    } catch (parseError) {
        console.error("❌ [Gemini AI] Errore critico nel processing o nel parsing della risposta dell'AI:", parseError.message);
        console.error("--- TESTO GREZZO GENERATO DA GEMINI ---");
        console.error(result?.response?.text() || "Nessun testo ricevuto");
        console.error("---------------------------------------");
        throw new Error("La risposta dell'AI non è stata formattata correttamente o è incompleta. Riprova.");
    }
}

module.exports = { generaSuggerimenti, traduciNotificaConfigurata };