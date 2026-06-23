require('dotenv').config();
const express = require('express');
const path = require('path');

// Importazione dei servizi dedicati alla logica di business
const dbService = require('./dbService');
const geminiService = require('./geminiService');
const firebaseService = require('./firebaseService');
const schedulerService = require('./schedulerService');

const app = express();
const PORT = process.env.PORT || 3000;

// ==========================================
// PROTEZIONE CON PASSWORD (BASIC AUTH)
// ==========================================
app.use((req, res, next) => {
    // Legge le credenziali dal file .env
    const credenziali = { 
        username: process.env.DASHBOARD_USER, 
        password: process.env.DASHBOARD_PASS 
    };

    const authHeader = req.headers.authorization;
    if (!authHeader) {
        res.set('WWW-Authenticate', 'Basic realm="Dashboard Protetta"');
        return res.status(401).send('Autenticazione richiesta per accedere alla dashboard.');
    }

    const auth = Buffer.from(authHeader.split(' ')[1], 'base64').toString().split(':');
    const user = auth[0];
    const pass = auth[1];

    if (user === credenziali.username && pass === credenziali.password) {
        return next();
    }

    res.set('WWW-Authenticate', 'Basic realm="Dashboard Protetta"');
    return res.status(401).send('Credenziali errate.');
});

// Middleware standard per interpretare i body JSON e servire l'interfaccia frontend (cartella public)
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// =========================================================================
// 1. OTTIENI LO STORICO DELLE NOTIFICHE
// =========================================================================
app.get('/api/notifications', async (req, res) => {
    console.log('📬 [API] Richiesta elenco storico delle notifiche...');
    try {
        const list = await dbService.ottieniTutteLeNotifiche();
        console.log(`✅ [API] Storico recuperato con successo. Trovate ${list.length} notifiche.`);
        res.json(list);
    } catch (err) { 
        console.error('❌ [API] Errore durante il recupero dello storico:', err.message);
        res.status(500).json({ error: err.message }); 
    }
});

// =========================================================================
// 2. CHIEDI SUGGERIMENTI ALL'AI (GENERAZIONE VARIANTI)
// =========================================================================
app.post('/api/ai/suggest', async (req, res) => {
    console.log('🤖 [API] Richiesta di generazione nuove varianti push tramite AI');
    try {
        // La funzione di geminiService gestisce internamente i log di dettaglio dell'idea utente
        const varianti = await geminiService.generaSuggerimenti(req.body.idea);
        res.json(varianti);
    } catch (err) { 
        console.error('❌ [API] Errore nel routing dei suggerimenti AI:', err.message);
        res.status(500).json({ error: err.message }); 
    }
});

// =========================================================================
// 3. TRADUCI LA NOTIFICA CONFIGURATA
// =========================================================================
app.post('/api/ai/translate', async (req, res) => {
    console.log('🌐 [API] Richiesta di localizzazione e adattamento multilingua...');
    const { titolo, corpo, lingue, campiCustom } = req.body;
    try {
        const traduzioni = await geminiService.traduciNotificaConfigurata(titolo, corpo, lingue, campiCustom);
        res.json(traduzioni);
    } catch (err) { 
        console.error('❌ [API] Errore nel routing della traduzione AI:', err.message);
        res.status(500).json({ error: err.message }); 
    }
});

// =========================================================================
// 4. SALVA / PIANIFICA UNA NUOVA NOTIFICA
// =========================================================================
app.post('/api/notifications', async (req, res) => {
    try {
        const nData = req.body;
        
        // GESTIONE INVIO IMMEDIATO
        if (nData.data_invio === 'now') {
            console.log(`🚀 [API] Richiesta creazione ed invio IMMEDIATO notifica.`);
            nData.stato = 'inviata';
            nData.tipologia_invio = 'immediata';
            nData.data_invio = new Date().toISOString();
            
            // 1. Scrittura su Database logico
            const insertedId = await dbService.salvaNotifica(nData);
            // 2. Dispatch effettivo verso i server Google Firebase (FCM)
            await firebaseService.inviaNotificheProduzione(nData.payload_tradotto, nData.lingue_scelte, nData.immagine_url, nData.piattaforme, nData.topic_prefix);
            
            console.log(`✅ [API] Notifica immediata elaborata ed inviata. ID DB: ${insertedId}`);
            res.json({ success: true, id: insertedId, status: 'inviata' });
        } 
        // GESTIONE NOTIFICA PROGRAMMATA
        else {
            console.log(`📅 [API] Richiesta PROGRAMMAZIONE notifica impostata per il: ${nData.data_invio}`);
            nData.stato = 'programmata';
            nData.tipologia_invio = 'programmata';
            
            // 1. Salviamo lo stato futuro nel DB
            const insertedId = await dbService.salvaNotifica(nData);
            nData.id = insertedId;
            // 2. Inseriamo il timer attivo nella memoria volatile del server Node.js
            schedulerService.programmaNotificaInMemoria(nData);
            
            console.log(`✅ [API] Schedulazione completata con successo. ID DB: ${insertedId}`);
            res.json({ success: true, id: insertedId, status: 'programmata' });
        }
    } catch (err) { 
        console.error('❌ [API] Errore durante il salvataggio o l\'invio della notifica:', err.message);
        res.status(500).json({ error: err.message }); 
    }
});

// =========================================================================
// 5. ELIMINA UNA NOTIFICA
// =========================================================================
app.delete('/api/notifications/:id', async (req, res) => {
    const id = req.params.id;
    console.log(`🗑️ [API] Richiesta eliminazione notifica ID: ${id}`);
    try {
        // Rimuoviamo prima l'eventuale cronjob attivo per evitare invii fantasma
        schedulerService.cancellaPianificazioneInMemoria(id);
        // Cancellazione fisica o logica dal DB
        await dbService.eliminaNotifica(id);
        
        console.log(`✅ [API] Notifica ID: ${id} rimossa definitivamente.`);
        res.json({ success: true });
    } catch (err) { 
        console.error(`❌ [API] Errore durante l'eliminazione della notifica ${id}:`, err.message);
        res.status(500).json({ error: err.message }); 
    }
});

// =========================================================================
// 6. MODIFICA UNA NOTIFICA ESISTENTE
// =========================================================================
app.put('/api/notifications/:id', async (req, res) => {
    const id = req.params.id;
    const nData = req.body;
    console.log(`📝 [API] Richiesta modifica/aggiornamento per notifica ID: ${id}`);
    try {
        // Rimuoviamo preventivamente la vecchia schedulazione in memoria per resettare il timer
        schedulerService.cancellaPianificazioneInMemoria(id);
        
        // CASO A: La notifica è stata modificata per partire immediatamente
        if (nData.data_invio === 'now') {
            console.log(`🚀 [API] Modifica -> Conversione ad invio IMMEDIATO per ID: ${id}`);
            nData.stato = 'inviata';
            nData.tipologia_invio = 'immediata';
            nData.data_invio = new Date().toISOString();
            
            await dbService.aggiornaNotificaCompleta(id, nData);
            await firebaseService.inviaNotificheProduzione(nData.payload_tradotto, nData.lingue_scelte, nData.immagine_url, nData.piattaforme, nData.topic_prefix);
            
            console.log(`✅ [API] Notifica ID: ${id} aggiornata ed inviata all'istante.`);
            res.json({ success: true, id, status: 'inviata' });
        } 
        // CASO B: La notifica rimane programmata (o cambia data/ora nel futuro)
        else {
            console.log(`📅 [API] Modifica -> Rischedulazione notifica ID: ${id} alla data: ${nData.data_invio}`);
            nData.stato = 'programmata';
            nData.tipologia_invio = 'programmata';
            
            await dbService.aggiornaNotificaCompleta(id, nData);
            nData.id = id;
            schedulerService.programmaNotificaInMemoria(nData);
            
            console.log(`✅ [API] Notifica ID: ${id} aggiornata e rischedulata in memoria.`);
            res.json({ success: true, id, status: 'programmata' });
        }
    } catch (err) { 
        console.error(`❌ [API] Errore durante la modifica della notifica ${id}:`, err.message);
        res.status(500).json({ error: err.message }); 
    }
});

// =========================================================================
// 7. INVIA UN MESSAGGIO DI PROVA IMMEDIATO (TOKEN POPUP)
// =========================================================================
app.post('/api/test-send', async (req, res) => {
    const { payloadLingua, token, immagineUrl, piattaforma } = req.body; 
    console.log(`🧪 [API] Richiesta invio push di TEST su singola app locale [Piattaforma: ${piattaforma.toUpperCase()}]`);
    try {
        const response = await firebaseService.inviaNotificaTest(payloadLingua, token, immagineUrl, piattaforma);
        console.log(`✅ [API] Push di test inoltrata correttamente al gateway Firebase.`);
        res.json({ success: true, response });
    } catch (err) {
        console.error(`❌ [API] Errore nell'invio del test di notifica:`, err.message);
        res.status(500).json({ error: err.message });
    }
});

// =========================================================================
// ACCENSIONE SERVER E INIZIALIZZAZIONE LOGICHE DI BOOT
// =========================================================================
app.listen(PORT, async () => {
    console.log(`🌐 [Server] Dashboard attiva su http://localhost:${PORT}`);
    console.log(`⏰ [Server] Sincronizzazione dello scheduler: recupero notifiche pendenti dal DB...`);
    try {
        // Al riavvio del server Node (es. dopo un crash o deploy), lo scheduler legge il DB 
        // per riprogrammare in memoria le notifiche che devono ancora essere inviate.
        await schedulerService.rinfrescaScheduler();
        console.log(`🚀 [Server] Sincronizzazione completata. Server pronto a ricevere eventi.`);
    } catch (bootError) {
        console.error(`🚨 [Server] Errore critico durante la sincronizzazione iniziale dello scheduler:`, bootError.message);
    }
});