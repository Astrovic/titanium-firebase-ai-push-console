const schedule = require('node-schedule');
const dbService = require('./dbService');
const firebaseService = require('./firebaseService');

// 💡 MEMORIA VOLATILE: Oggetto JavaScript utilizzato per tracciare i puntatori ai timer attivi.
// SQLite memorizza lo stato futuro, ma Node-Schedule ha bisogno di risiedere in RAM per sparare l'evento.
const jobAttivi = {};

/**
 * Registra e pianifica un timer in memoria per una specifica notifica futura
 * @param {Object} notifica - Record completo della notifica estratto da DB o inviato da API
 */
function programmaNotificaInMemoria(notifica) {
    // Se l'utente ha scelto l'invio immediato, questa funzione non deve fare nulla
    if (notifica.data_invio === 'now') return;

    const dataEsecuzione = new Date(notifica.data_invio);

    // 🛑 SICUREZZA: Intercettiamo date corrotte o formati non ISO string prima che rompano lo scheduler
    if (isNaN(dataEsecuzione.getTime())) {
        console.error(`⚠️ [Scheduler] Errore: La data "${notifica.data_invio}" per l'ID ${notifica.id} non è valida. Schedulazione interrotta.`);
        return;
    }

    // GESTIONE CODA SCADUTA: Se il server è rimasto spento e la data di invio è passata mentre era offline
    if (dataEsecuzione < new Date()) {
        console.log(`⚠️ [Scheduler] Notifica ID ${notifica.id} saltata automaticamente (la data programmata era nel passato).`);
        dbService.aggiornaStatoNotifica(notifica.id, 'scaduta');
        return;
    }

    // SOVRASCRITTURA TIMER: Se la notifica era già programmata e l'utente l'ha modificata, 
    // spegniamo il vecchio timer per evitare invii duplicati.
    if (jobAttivi[notifica.id]) {
        jobAttivi[notifica.id].cancel();
    }
    
    // Inizializzazione del Cron-Job basato su Data Specifica
    const job = schedule.scheduleJob(dataEsecuzione, async function() {
        console.log(`🔥 [Scheduler] Timer Scaduto! Avvio spedizione programmata per la notifica ID: ${notifica.id}`);
        try {
            // 1. Inoltro definitivo ai server FCM di Google
            await firebaseService.inviaNotificheProduzione(notifica.payload_tradotto, notifica.lingue_scelte, notifica.immagine_url, notifica.piattaforme, notifica.topic_prefix);
            // 2. Consolidamento dello stato sul Database
            await dbService.aggiornaStatoNotifica(notifica.id, 'inviata');
            console.log(`✅ [Scheduler] Spedizione programmata completata con successo per ID: ${notifica.id}`);
        } catch (error) {
            console.error(`❌ [Scheduler] Fallimento durante l'invio automatico della notifica ID ${notifica.id}:`, error.message);
            await dbService.aggiornaStatoNotifica(notifica.id, 'fallita');
        }
        
        // Pulizia finale della RAM a compito eseguito
        delete jobAttivi[notifica.id];
    });

    // Salviamo il job attivo nell'oggetto di controllo usando l'ID del DB come chiave
    jobAttivi[notifica.id] = job;
    console.log(`⏰ [Scheduler] Timer registrato in RAM per ID ${notifica.id} ➡️ Pianificato per il: ${notifica.data_invio}`);
}

/**
 * Interrompe un timer attivo ed elimina il puntatore dalla memoria del server
 * @param {number|string} id - ID unico della notifica da de-schedulare
 */
function cancellaPianificazioneInMemoria(id) {
    if (jobAttivi[id]) {
        jobAttivi[id].cancel(); // Blocca l'esecuzione del timer di node-schedule
        delete jobAttivi[id];   // Libera la memoria RAM
        console.log(`🗑️ [Scheduler] Timer rimosso dalla memoria per la notifica ID: ${id}`);
    }
}

/**
 * Funzione di Sincronizzazione (Boot/Refresh): Legge i record pendenti dal Database 
 * e li ricarica nello scheduler. Fondamentale ad ogni riavvio dell'applicazione.
 */
async function rinfrescaScheduler() {
    try {
        const notifiche = await dbService.ottieniNotificheProgrammate();
        
        if (notifiche.length === 0) {
            console.log(`⏰ [Scheduler] Nessuna notifica in coda da rischedulare.`);
            return;
        }

        for (const n of notifiche) {
            programmaNotificaInMemoria(n);
        }
        console.log(`✅ [Scheduler] Sincronizzazione completata. Rimessi in coda ${notifiche.length} timer.`);
    } catch (error) {
        console.error(`🚨 [Scheduler] Errore critico durante il rinfresco dei timer:`, error.message);
    }
}

module.exports = { rinfrescaScheduler, programmaNotificaInMemoria, cancellaPianificazioneInMemoria };