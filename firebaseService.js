const { initializeApp, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

// Istante globali per i due diversi progetti Firebase (Multi-Account)
let iosApp = null;
let androidApp = null;

console.log('📡 [Firebase] Avvio inizializzazione degli SDK Firebase Admin...');

// =========================================================================
// 🍏 INIZIALIZZAZIONE ACCOUNT iOS
// =========================================================================
try {
    const iosCreds = require('./firebase-ios.json');
    iosApp = initializeApp({
        credential: cert(iosCreds)
    }, 'ios-project');
    console.log("🍏 [Firebase] Connessione al progetto iOS completata con successo.");
} catch (error) {
    console.error("❌ [Firebase] Errore critico: Impossibile caricare firebase-ios.json o autenticarsi:", error.message);
}

// =========================================================================
// 🤖 INIZIALIZZAZIONE ACCOUNT ANDROID
// =========================================================================
try {
    const androidCreds = require('./firebase-android.json');
    androidApp = initializeApp({
        credential: cert(androidCreds)
    }, 'android-project');
    console.log("🤖 [Firebase] Connessione al progetto Android completata con successo.");
} catch (error) {
    console.error("❌ [Firebase] Errore critico: Impossibile caricare firebase-android.json o autenticarsi:", error.message);
}

/**
 * Invia notifiche push massive a canali tematici (Topic) divisi per lingua e piattaforma
 * @param {Object} payload_tradotto - Oggetto contenente le traduzioni divise per lingua (es: { it: { title, body }, en: {...} })
 * @param {Array<string>} lingue - Elenco delle lingue da processare (es: ['it', 'en'])
 * @param {string} immagineUrl - URL di un'immagine da allegare alla notifica (opzionale)
 * @param {Array<string>} piattaforme - Array di canali di destinazione (es: ['ios', 'android'])
 * @param {string} topicPrefix - Nome base del topic dell'app (es: 'BigDays')
 */
async function inviaNotificheProduzione(payload_tradotto, lingue, immagineUrl, piattaforme = ['ios', 'android'], topicPrefix = 'BigDays') {
    console.log(`📡 [Firebase] Spedizione di produzione per l'app [${topicPrefix}]. Canali attivi: [${piattaforme.join(', ')}]`);

    // Cicliamo ogni lingua richiesta per generare l'invio al rispettivo sotto-topic
    for (const lang of lingue) {
        const datiLingua = payload_tradotto[lang];
        if (!datiLingua) continue; // Salta se l'AI non ha generato la traduzione per questa lingua specifica

        // 🌟 Compone il topic dinamico (es: BigDays_it, BigDays_en)
        const topicName = `${topicPrefix}_${lang}`;

        // Costruzione dell'oggetto messaggio secondo le specifiche standard di Firebase (FCM)
        const message = {
            notification: {
                title: datiLingua.title || datiLingua.titolo || "",
                body: datiLingua.body || datiLingua.corpo || datiLingua.testo || ""
            },
            topic: topicName
        };

        // 💡 Vincolo Firebase: la proprietà 'data' accetta ESCLUSIVAMENTE coppie chiave-valore di tipo STRINGA
        const campiExtra = datiLingua.custom_fields || datiLingua.data;
        if (campiExtra && Object.keys(campiExtra).length > 0) {
            message.data = {};
            Object.keys(campiExtra).forEach(key => {
                message.data[key] = String(campiExtra[key]); // Forza la conversione esplicita in stringa
            });
        }

        // Se presente, inserisce l'immagine per le notifiche rich-media
        if (immagineUrl && immagineUrl.trim() !== "") {
            message.notification.image = immagineUrl;
        }

        // --- INVIO DISPOSITIVI APPLE (iOS) ---
        if (piattaforme.includes('ios') && iosApp) {
            try {
                const response = await getMessaging(iosApp).send(message);
                console.log(`🍏 [Firebase - iOS] Inviata al topic: "${topicName}" | ID Messaggio: ${response}`);
            } catch (err) {
                console.error(`🍏 [Firebase - iOS] ❌ Fallito invio al topic "${topicName}":`, err.message);
            }
        }

        // --- INVIO DISPOSITIVI GOOGLE (Android) ---
        if (piattaforme.includes('android') && androidApp) {
            try {
                const response = await getMessaging(androidApp).send(message);
                console.log(`🤖 [Firebase - Android] Inviata al topic: "${topicName}" | ID Messaggio: ${response}`);
            } catch (err) {
                console.error(`🤖 [Firebase - Android] ❌ Fallito invio al topic "${topicName}":`, err.message);
            }
        }
    }
}

/**
 * Invia un messaggio mirato a un singolo token di dispositivo (Push di Test per gli sviluppatori)
 * Individua in automatico su quale istanza di progetto (iOS o Android) instradare la chiamata
 */
async function inviaNotificaTest(payloadLingua, token, immagineUrl, piattaforma = 'ios') {
    const tag = piattaforma.toUpperCase();
    console.log(`🧪 [Firebase - Test ${tag}] Processando invio di test verso il token: ${token.substring(0, 15)}...`);

    // Configurazione del messaggio standard FCM
    const message = {
        notification: { 
            title: payloadLingua.title || payloadLingua.titolo || "", 
            body: payloadLingua.body || payloadLingua.corpo || payloadLingua.testo || "" 
        },
        token: token
    };

    // Mapping e normalizzazione dei custom fields in sole stringhe
    const campiExtra = payloadLingua.custom_fields || payloadLingua.data;
    if (campiExtra && Object.keys(campiExtra).length > 0) {
        message.data = {};
        Object.keys(campiExtra).forEach(key => {
            message.data[key] = String(campiExtra[key]);
        });
    }

    if (immagineUrl && immagineUrl.trim() !== "") {
        message.notification.image = immagineUrl;
    }

    // Selezione dinamica del progetto corretto in base alla scelta del frontend
    const appTarget = (piattaforma === 'android') ? androidApp : iosApp;
    if (!appTarget) {
        throw new Error(`L'istanza Firebase ${tag} non risulta configurata o inizializzata sul server.`);
    }
    
    try {
        const response = await getMessaging(appTarget).send(message);
        console.log(`✅ [Firebase - Test ${tag}] Notifica di prova inoltrata con successo. MessageID: ${response}`);
        return response;
    } catch (error) {
        console.error(`❌ [Firebase - Test ${tag}] Errore di connessione o token non valido restituito dai server Google:`, error.message);
        // Stampa dettagliata solo in caso di errore strutturato per facilitare il debugging sistemistico
        if (error.code) console.error(`Codice Errore FCM: ${error.code}`);
        throw error;
    }
}

module.exports = { inviaNotificheProduzione, inviaNotificaTest };