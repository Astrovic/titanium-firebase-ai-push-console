const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Definiamo il percorso fisico del file di database SQLite
const dbPath = path.join(__dirname, 'notifiche.db');
const db = new sqlite3.Database(dbPath);

// Inizializzazione della struttura del Database
db.serialize(() => {
    console.log('🗄️ [DB] Connessione al database SQLite eseguita. Verifica tabelle...');
    
    // Creazione della tabella principale se non esiste ancora.
    // I campi complessi (es. lingue_scelte, payload_tradotto) sono memorizzati come TEXT (stringhe JSON).
    db.run(`
        CREATE TABLE IF NOT EXISTS notifiche (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT,
            topic_prefix TEXT DEFAULT 'BigDays',
            tipologia_invio TEXT DEFAULT 'programmata',
            idea_originale TEXT,
            titolo_base TEXT,
            corpo_base TEXT,
            immagine_url TEXT,
            lingue_scelte TEXT,       
            piattaforme TEXT,         
            payload_tradotto TEXT,    
            dati_personalizzati TEXT, 
            data_invio TEXT,          
            stato TEXT DEFAULT 'programmata'
        )
    `, (err) => {
        if (err) console.error('🚨 [DB] Errore critico durante la creazione della tabella:', err.message);
    });
});

/**
 * Salva una nuova notifica nel database, serializzando i campi oggetto/array in stringhe JSON
 * @param {Object} notifica - L'oggetto contenente tutti i dati inseriti da pannello
 * @returns {Promise<number>} L'ID del record appena inserito
 */
function salvaNotifica(notifica) {
    const nomeAnteprima = notifica.nome || 'Notifica Senza Nome';
    console.log(`🗄️ [DB] Salvataggio nuova notifica nel database: "${nomeAnteprima}"`);

    return new Promise((resolve, reject) => {
        const query = `INSERT INTO notifiche (nome, topic_prefix, tipologia_invio, idea_originale, titolo_base, corpo_base, immagine_url, lingue_scelte, piattaforme, payload_tradotto, dati_personalizzati, data_invio, stato) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        
        db.run(query, [
            notifica.nome || 'Notifica Senza Nome',
            notifica.topic_prefix || 'BigDays',
            notifica.tipologia_invio || 'programmata',
            notifica.idea_originale || '',
            notifica.titolo_base,
            notifica.corpo_base,
            notifica.immagine_url || '',
            // 💡 SQLite non supporta array/oggetti: li trasformiamo in stringhe di testo JSON
            JSON.stringify(notifica.lingue_scelte),
            JSON.stringify(notifica.piattaforme || ['ios', 'android']),
            JSON.stringify(notifica.payload_tradotto),
            JSON.stringify(notifica.dati_personalizzati || {}),
            notifica.data_invio,
            notifica.stato || 'programmata'
        ], function(err) {
            if (err) {
                console.error(`❌ [DB] Errore inserimento record per "${nomeAnteprima}":`, err.message);
                return reject(err);
            }
            console.log(`✅ [DB] Record inserito con successo. ID generato: ${this.lastID}`);
            resolve(this.lastID);
        });
    });
}

/**
 * Sovrascrive/Aggiorna completamente tutti i campi di una notifica esistente identificata da ID
 */
function aggiornaNotificaCompleta(id, notifica) {
    console.log(`🗄️ [DB] Aggiornamento completo per la notifica ID: ${id}`);

    return new Promise((resolve, reject) => {
        const query = `UPDATE notifiche SET nome = ?, topic_prefix = ?, tipologia_invio = ?, idea_originale = ?, titolo_base = ?, corpo_base = ?, immagine_url = ?, lingue_scelte = ?, piattaforme = ?, payload_tradotto = ?, dati_personalizzati = ?, data_invio = ?, stato = ? WHERE id = ?`;
        
        db.run(query, [
            notifica.nome || 'Notifica Senza Nome',
            notifica.topic_prefix || 'BigDays',
            notifica.tipologia_invio || 'programmata',
            notifica.idea_originale || '',
            notifica.titolo_base,
            notifica.corpo_base,
            notifica.immagine_url || '',
            JSON.stringify(notifica.lingue_scelte),
            JSON.stringify(notifica.piattaforme || ['ios', 'android']),
            JSON.stringify(notifica.payload_tradotto),
            JSON.stringify(notifica.dati_personalizzati || {}),
            notifica.data_invio,
            notifica.stato || 'programmata',
            id
        ], (err) => {
            if (err) {
                console.error(`❌ [DB] Errore aggiornamento record ID ${id}:`, err.message);
                return reject(err);
            }
            console.log(`✅ [DB] Record ID: ${id} aggiornato correttamente.`);
            resolve();
        });
    });
}

/**
 * Recupera l'intero storico delle notifiche ordinato dall'ultima inserita
 * Riconverte i campi testuali JSON in oggetti JavaScript nativi per il frontend
 */
function ottieniTutteLeNotifiche() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT * FROM notifiche ORDER BY data_invio DESC`, [], (err, rows) => {
            if (err) {
                console.error('❌ [DB] Errore lettura storico notifiche:', err.message);
                return reject(err);
            }
            
            // 💡 Riconvertiamo le stringhe di testo salvate nel DB in array/oggetti leggibili dal frontend
            const formattate = rows.map(r => ({
                ...r,
                lingue_scelte: JSON.parse(r.lingue_scelte || '[]'),
                piattaforme: JSON.parse(r.piattaforme || '["ios","android"]'),
                payload_tradotto: JSON.parse(r.payload_tradotto || '{}'),
                dati_personalizzati: JSON.parse(r.dati_personalizzati || '{}')
            }));
            resolve(formattate);
        });
    });
}

/**
 * Recupera solo le notifiche che sono in stato 'programmata'.
 * Utilizzato principalmente al boot del server per riattivare i timer in memoria.
 */
function ottieniNotificheProgrammate() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT * FROM notifiche WHERE stato = 'programmata'`, [], (err, rows) => {
            if (err) {
                console.error('❌ [DB] Errore recupero notifiche programmate:', err.message);
                return reject(err);
            }
            
            // Riconvertiamo le stringhe in JSON anche qui
            const formattate = rows.map(r => ({
                ...r,
                lingue_scelte: JSON.parse(r.lingue_scelte || '[]'),
                piattaforme: JSON.parse(r.piattaforme || '["ios","android"]'),
                payload_tradotto: JSON.parse(r.payload_tradotto || '{}'),
                dati_personalizzati: JSON.parse(r.dati_personalizzati || '{}')
            }));
            resolve(formattate);
        });
    });
}

/**
 * Aggiorna esclusivamente lo stato di una notifica (es: da 'programmata' a 'inviata')
 */
function aggiornaStatoNotifica(id, stato) {
    console.log(`🗄️ [DB] Cambio stato notifica ID ${id} ➡️ "${stato.toUpperCase()}"`);

    return new Promise((resolve, reject) => {
        db.run(`UPDATE notifiche SET stato = ? WHERE id = ?`, [stato, id], (err) => {
            if (err) {
                console.error(`❌ [DB] Errore cambio stato ID ${id}:`, err.message);
                return reject(err);
            }
            resolve();
        });
    });
}

/**
 * Cancella definitivamente un record dal database in base al suo ID
 */
function eliminaNotifica(id) {
    console.log(`🗄️ [DB] Rimozione definitiva del record ID: ${id}`);

    return new Promise((resolve, reject) => {
        db.run(`DELETE FROM notifiche WHERE id = ?`, [id], (err) => {
            if (err) {
                console.error(`❌ [DB] Errore eliminazione record ID ${id}:`, err.message);
                return reject(err);
            }
            resolve();
        });
    });
}

module.exports = { 
    salvaNotifica, 
    ottieniTutteLeNotifiche, 
    ottieniNotificheProgrammate, 
    aggiornaStatoNotifica, 
    eliminaNotifica,
    aggiornaNotificaCompleta
};