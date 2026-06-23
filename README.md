# 🔥 Firebase AI Multi-Console & Push Notification Manager

Una console amministrativa unificata, autonoma e intelligente per la gestione, la pianificazione e l'invio di notifiche push multi-piattaforma (**iOS & Android**) e multi-applicazione. 

Il sistema integra i modelli LLM di **Google Gemini** per il brainstorming di varianti creative e per la traduzione automatica dei payload in tempo reale, ottimizzando al massimo il consumo dei token tramite logiche di caching. L'intera infrastruttura è protetta da meccanismi di Basic Authentication ed è progettata per essere ospitata in Cloud sotto protocollo sicuro HTTPS.

---

## 🚀 Funzionalità Principali

* **Multi-App Ready:** Gestione flessibile dei target grazie all'estrazione dinamica dei prefissi dei topic (es. `BigDays`, `FitnessApp`).
* **Assistente AI Integrato (Gemini):** Generazione immediata di varianti accattivanti a partire da una semplice idea di marketing tramite una textarea fluida e auto-espandibile.
* **Traduzione Intelligente Multi-Lingua:** Traduzione automatica con caching locale. Se viene selezionata una sola lingua, il sistema salta la chiamata AI risparmiando token e tempo di elaborazione.
* **Database Storico (SQLite):** Registro completo delle notifiche inviate e programmate, con tracciamento esatto dell'orario di esecuzione reale (anche per gli invii immediati).
* **Interfaccia Fluida & Protetta:** UI basata su Tailwind CSS v4 con textarea responsive e blocco preventivo dei click multipli ("double-tap") sui pulsanti durante le chiamate asincrone.
* **Sandbox di Test:** Popup dedicato per inviare istantaneamente notifiche push di prova a un singolo FCM Token specifico prima del rilascio globale.

---

## 📂 Struttura del Progetto

```text
├── public/
│   └── index.html           # Frontend Single-Page Application (Tailwind v4 & JS)
├── .env.example             # Template per le variabili d'ambiente protette
├── .gitignore               # Esclusioni di sicurezza per Git (voci critiche: .env, chiavi, db)
├── dbService.js             # Query SQLite e migrazioni automatiche
├── firebase-android.json    # Chiave privata Firebase per App Android (NON inclusa in Git)
├── firebase-ios.json        # Chiave privata Firebase per App iOS (NON inclusa in Git)
├── firebaseService.js       # Interfaccia con Firebase Admin SDK (FCM Gateway)
├── geminiService.js         # Integrazione Google Gemini AI (Suggerimenti/Traduzioni)
├── INFO_PRIVATE.md          # Informazioni private
├── notifiche.db             # Database SQLite autogenerato al boot
├── package.json             # Package del server
├── README.md                # Questa documentazione
├── schedulerService.js      # Gestore dei cron-job in memoria volatile
├── server.js                # Server Express backend, API REST e Middleware di Sicurezza
├── test-ai.js               # Test AI
└── test-pianificazione.js   # Test di pianificazione
```

---

## 🛠️ Prerequisiti di Base

* **Node.js** (v18.x o superiore) installato sulla macchina locale o sul server.
* Un account **[Google AI Studio](https://aistudio.google.com/)** per ottenere la chiave API Gemini.
* Uno o più progetti attivi sulla **Firebase Console** con le notifiche push abilitate.

---

## 💻 Configurazione in Locale (Sviluppo)

### 1. Installazione
Clona il repository e installa le dipendenze Node.js:
```bash
git clone https://github.com/tuo-username/nome-repository.git
cd nome-repository
npm install
```

### 2. Configurazione Chiavi e `.env`
1. Accedi alle tue Firebase Console (iOS e Android).
2. Per ciascun progetto, scarica il file delle credenziali private JSON (*Impostazioni Progetto -> Account di Servizio -> Genera nuova chiave privata*).
3. Salva i due file nella root del progetto rinominandoli esattamente in:
   * `firebase-ios.json`
   * `firebase-android.json`
4. Crea un file `.env` basandoti su `.env.example`:
```env
PORT=3000
GEMINI_API_KEY=LaTuaChiaveDiGoogleAIStudio
DASHBOARD_USER=admin
DASHBOARD_PASS=UnaPasswordMoltoSicura
```

### 3. Avvio Locale
```bash
npm start
```
L'applicazione sarà disponibile su `http://localhost:3000` previo inserimento delle credenziali impostate nel `.env`.

---

## 🌐 Configurazione in Produzione (Google Cloud Platform)

Questa sezione descrive come configurare un server cloud Linux autonomo, associarvi un dominio personalizzato e blindarlo con HTTPS.

### 1. Provisioning della Macchina Virtuale
1. Accedi a **Google Cloud Console** -> **Compute Engine** -> **Istanze VM**.
2. Crea una nuova istanza (Consigliata: `e2-micro` o `e2-medium` con OS **Ubuntu LTS**).
3. **Fondamentale (Firewall):** Nella scheda di configurazione dell'istanza, sotto la voce *Firewall*, spunta le caselle:
   * `Consenti traffico HTTP`
   * `Consenti traffico HTTPS`

### 2. Configurazione del Dominio (Pannello DNS / cPanel)
Per evitare di esporre l'IP grezzo, associa un sottodominio alla macchina:
1. Accedi allo **Zone Editor** (Gestione DNS) del tuo provider di hosting.
2. Crea un **Record A** configurato così:
   * **Nome:** `ai-push-console.tuodominio.com`
   * **Tipo:** `A`
   * **Indirizzo/Valore:** L'IP Esterno della tua VM Google Cloud.

### 3. Configurazione dell'Ambiente Linux sul Server
Collegati in SSH alla macchina virtuale ed esegui il setup iniziale:
```bash
# Aggiorna il sistema operativo e installa Node.js & Nginx
sudo apt update
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs nginx

# Installa PM2 globalmente per mantenere l'app sempre attiva
sudo npm install pm2 -g
```

### 4. Configurazione di Nginx come Reverse Proxy
Dobbiamo fare in modo che le chiamate web standard sulla porta 80 vengano girate internamente all'applicazione Node (porta 3000).

1. Apri il file di configurazione di Nginx:
```bash
sudo nano /etc/nginx/sites-available/default
```
2. Sostituisci il contenuto con il seguente blocco:
```nginx
   server {
       listen 80;
       server_name ai-push-console.tuodominio.com;

       location / {
           proxy_pass http://localhost:3000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
       }
   }
```
3. Salva (`CTRL+O`, `Enter`) ed esci (`CTRL+X`), poi riavvia il servizio:
```bash
sudo systemctl restart nginx
```

### 5. Blindatura HTTPS con Let's Encrypt (Certbot)
Per crittografare i dati ed attivare il lucchetto verde di sicurezza:
```bash
# Installa Certbot
sudo apt install -y certbot python3-certbot-nginx

# Richiedi il certificato SSL gratuito
sudo certbot --nginx -d ai-push-console.tuodominio.com
```

Una volta ottenuto il certificato, modifica nuovamente il file `/etc/nginx/sites-available/default` per gestire il reindirizzamento automatico da HTTP a HTTPS sulla porta 443:
```nginx
server {
    listen 80;
    server_name ai-push-console.tuodominio.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name ai-push-console.tuodominio.com;

    ssl_certificate /etc/letsencrypt/live/ai-push-console.tuodominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/ai-push-console.tuodominio.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```
Riavvia Nginx per rendere definitive le modifiche: `sudo systemctl restart nginx`.

### 6. Deployment del Codice e Gestione Processi con PM2
Sposta la cartella del tuo progetto sul server (es. in `/home/nome_utente/dashboard`), entra nella cartella ed esegui l'app in background:
```bash
cd /home/nome_utente/dashboard
npm install --production

# Avvia l'applicazione con PM2
pm2 start server.js --name "dashboard-notifiche"

# Rendi il processo immortale (si riavvierà da solo se la VM va in crash o subisce un reboot)
pm2 save
pm2 startup
```

---

## 💻 Amministrazione Remota Visiva (VS Code Remote - SSH)

Per evitare di gestire il server via terminale testuale, è possibile mappare l'albero dei file direttamente all'interno del Finder di Visual Studio Code sul proprio Mac in totale sicurezza.

### 1. Generazione Chiavi SSH sul proprio computer locale
Apri il terminale del tuo Mac e genera una coppia di chiavi asimmetriche:
```bash
ssh-keygen -t rsa -b 4096 -f ~/.ssh/google_cloud_key -C "il_tuo_utente_cloud"
```
Leggi il contenuto della chiave pubblica appena generata e copialo negli appunti:
```bash
cat ~/.ssh/google_cloud_key.pub
```

### 2. Associazione Chiave su Google Cloud
1. Vai sulla dashboard di Google Cloud -> Istanze VM -> Clicca sulla tua macchina -> **Modifica**.
2. Scorri fino alla sezione **Chiavi SSH**, fai clic su **Aggiungi elemento** e incolla il testo copiato. Salva la pagina.

### 3. Configurazione Config di VS Code
1. Apri VS Code sul Mac, installa l'estensione ufficiale **Remote - SSH** di Microsoft.
2. Premi il pulsante verde in basso a sinistra (`><`), seleziona `Configure SSH Hosts` ed apri il file `~/.ssh/config`.
3. Incolla la seguente configurazione:
```text
   Host dashboard-google
       HostName IP_ESTERNO_DEL_TUO_SERVER
       User il_tuo_utente_cloud
       IdentityFile ~/.ssh/google_cloud_key
```
4. Clicca nuovamente sul pulsante in basso a sinistra, seleziona `Connect to Host...` -> `dashboard-google` ed apri la cartella `/home/il_tuo_utente_cloud/dashboard`.

---

## 🛠️ Comandi Utili per la Gestione del Server (Cheat Sheet)

Una volta aperto il terminale integrato in VS Code connesso al server, puoi usare questi comandi rapidi per monitorare e gestire l'applicazione:

### Gestione Applicazione (PM2)
* **Visualizzare i log in tempo reale:**
```bash
pm2 logs dashboard-notifiche
```
  *(Mostra tutti i `console.log` del server e gli errori di runtime di Node/Gemini. Premi `CTRL + C` per uscire).*
* **Controllare lo stato dei processi:**
```bash
  pm2 status
```
* **Riavviare l'applicazione (es. dopo una modifica al codice):**
```bash
  pm2 restart dashboard-notifiche
```
* **Arrestare o eliminare l'applicazione:**
```bash
  pm2 stop dashboard-notifiche
  pm2 delete dashboard-notifiche
```

### Gestione Server Web (Nginx)
* **Verificare la sintassi dei file di configurazione (per evitare errori al riavvio):**
```bash
sudo nginx -t
```
* **Riavviare il server web Nginx:**
```bash
sudo systemctl restart nginx
```
* **Controllare lo stato di salute di Nginx:**
```bash
sudo systemctl status nginx
```

---

## 🔒 Sicurezza e Gestione Git

Il file `.gitignore` è configurato rigorosamente per impedire l'upload di materiale sensibile.

> 🛑 **ATTENZIONE:** Non rimuovere mai le seguenti voci dal file `.gitignore`:
> * `.env` (contiene le chiavi API di Gemini e le password di accesso alla console).
> * `firebase-ios.json` e `firebase-android.json` (contengono le chiavi crittografiche master per l'accesso ai server Google Firebase).
> * `db/` (contiene il database SQLite con lo storico reale delle notifiche inviate).

---

## 📝 Note sulla Tolleranza ai Guasti (Fault Tolerance)
* **Persistenza dei Timer:** Poiché i processi di temporizzazione (`node-schedule`) risiedono nella memoria volatile (RAM), in caso di riavvio del server l'applicazione eseguirà una query di boot automatica leggendo lo storico sul file SQLite. Tutte le notifiche con `stato = 'programmata'` con data d'invio futura verranno ricalcolate e reinserite nello scheduler in automatico durante la phase di accensione, garantendo zero perdite di dati operativi.