-- MyLittleFatt - schema database
-- MariaDB 13 / utf8mb4

CREATE TABLE IF NOT EXISTS anagrafiche (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codice VARCHAR(10) NOT NULL,
  tipo TINYINT NOT NULL DEFAULT 1 COMMENT '1=cliente, 2=fornitore, 3=entrambi',
  attivo TINYINT(1) NOT NULL DEFAULT 1,
  ragione_sociale VARCHAR(150) NOT NULL,
  nome VARCHAR(80) NULL,
  cognome VARCHAR(80) NULL,
  indirizzo VARCHAR(150) NULL,
  cap VARCHAR(10) NULL,
  comune VARCHAR(80) NULL,
  provincia VARCHAR(5) NULL,
  stato VARCHAR(2) NOT NULL DEFAULT 'IT',
  nazione VARCHAR(2) NOT NULL DEFAULT 'IT',
  partita_iva VARCHAR(25) NULL,
  codice_fiscale VARCHAR(25) NULL,
  codice_destinatario VARCHAR(10) NULL COMMENT 'SDI',
  pec VARCHAR(100) NULL,
  persona_giuridica TINYINT(1) NOT NULL DEFAULT 1,
  tipo_fe VARCHAR(10) NULL COMMENT 'N n.a./PubbA/ZA... per fattura elettronica',
  data_nascita DATE NULL,
  luogo_nascita VARCHAR(80) NULL,
  sesso CHAR(1) NULL,
  metodo_pagamento_id INT UNSIGNED NULL,
  sconto_pct DECIMAL(5,2) NULL,
  listino VARCHAR(20) NULL,
  cod_iva VARCHAR(10) NULL,
  dicitura VARCHAR(150) NULL,
  banca VARCHAR(150) NULL,
  agenzia VARCHAR(150) NULL,
  iban VARCHAR(35) NULL,
  bic VARCHAR(15) NULL,
  banca_cliente VARCHAR(150) NULL,
  riferimento_persona VARCHAR(100) NULL,
  telefono1 VARCHAR(40) NULL,
  telefono2 VARCHAR(40) NULL,
  telefono3 VARCHAR(40) NULL,
  email1 VARCHAR(100) NULL,
  email2 VARCHAR(100) NULL,
  sito_web VARCHAR(100) NULL,
  campo1 VARCHAR(100) NULL,
  campo2 VARCHAR(100) NULL,
  campo3 VARCHAR(100) NULL,
  campo4 VARCHAR(100) NULL,
  campo5 VARCHAR(100) NULL,
  campo6 VARCHAR(100) NULL,
  note TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_codice (codice),
  KEY idx_rs (ragione_sociale),
  KEY idx_tipo (tipo, attivo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS anagrafiche_destinatari (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  anagrafica_id INT UNSIGNED NOT NULL,
  denominazione VARCHAR(150) NOT NULL,
  indirizzo VARCHAR(150) NULL,
  cap VARCHAR(10) NULL,
  comune VARCHAR(80) NULL,
  provincia VARCHAR(5) NULL,
  nazione VARCHAR(2) NOT NULL DEFAULT 'IT',
  telefono VARCHAR(40) NULL,
  note TEXT NULL,
  predefinito TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (anagrafica_id) REFERENCES anagrafiche(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tab_documenti (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codice VARCHAR(10) NOT NULL COMMENT 'es. FA, DDT, NC, PR, OC, OF, FAF, DDTF, NCF',
  descrizione VARCHAR(60) NOT NULL,
  direzione VARCHAR(10) NOT NULL DEFAULT 'U' COMMENT 'U=uscita, I=ingresso',
  serie VARCHAR(30) NOT NULL DEFAULT 'Fatturazione',
  attivo TINYINT(1) NOT NULL DEFAULT 1,
  predefinito TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uk_codice (codice)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS numerazioni (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tab_documento_id INT UNSIGNED NOT NULL,
  serie VARCHAR(30) NOT NULL,
  anno SMALLINT NOT NULL,
  ultimo INT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uk_doc_serie_anno (tab_documento_id, serie, anno),
  FOREIGN KEY (tab_documento_id) REFERENCES tab_documenti(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documenti (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tab_documento_id INT UNSIGNED NOT NULL,
  numero INT UNSIGNED NOT NULL,
  serie VARCHAR(30) NOT NULL DEFAULT 'Fatturazione',
  data DATE NOT NULL,
  direzione VARCHAR(10) NOT NULL DEFAULT 'U' COMMENT 'U=uscita, I=ingresso',
  anagrafica_id INT UNSIGNED NULL,
  destinatario_id INT UNSIGNED NULL,
  imponibile DECIMAL(14,2) NOT NULL DEFAULT 0,
  iva DECIMAL(14,2) NOT NULL DEFAULT 0,
  totale_doc DECIMAL(14,2) NOT NULL DEFAULT 0,
  netto_pagare DECIMAL(14,2) NOT NULL DEFAULT 0,
  bollo DECIMAL(12,2) NOT NULL DEFAULT 0,
  rivalsa_inps DECIMAL(12,2) NOT NULL DEFAULT 0,
  ritenuta DECIMAL(12,2) NOT NULL DEFAULT 0,
  sconto_netto_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
  metodo_pagamento_id INT UNSIGNED NULL,
  banca VARCHAR(150) NULL,
  note_interna TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (tab_documento_id) REFERENCES tab_documenti(id),
  FOREIGN KEY (anagrafica_id) REFERENCES anagrafiche(id),
  KEY idx_data (data),
  KEY idx_anagrafica (anagrafica_id),
  UNIQUE KEY uk_doc (tab_documento_id, numero, serie, data)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documento_voci (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  documento_id INT UNSIGNED NOT NULL,
  pos INT UNSIGNED NOT NULL DEFAULT 0,
  articolo_id INT UNSIGNED NULL,
  codice VARCHAR(30) NULL,
  descrizione VARCHAR(500) NOT NULL,
  um VARCHAR(10) NULL,
  quantita DECIMAL(12,4) NOT NULL DEFAULT 1,
  prezzo DECIMAL(12,4) NOT NULL DEFAULT 0 COMMENT 'prezzo unitario imponibile',
  sconto_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
  cod_iva VARCHAR(10) NOT NULL DEFAULT '22',
  imponibile DECIMAL(14,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (documento_id) REFERENCES documenti(id) ON DELETE CASCADE,
  KEY idx_doc (documento_id, pos)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS scadenze (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  documento_id INT UNSIGNED NOT NULL,
  data DATE NOT NULL,
  descrizione VARCHAR(200) NULL,
  importo DECIMAL(14,2) NOT NULL DEFAULT 0,
  saldata TINYINT(1) NOT NULL DEFAULT 0,
  data_saldatura DATE NULL,
  visibile TINYINT(1) NOT NULL DEFAULT 1,
  nascondi_stampa TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (documento_id) REFERENCES documenti(id) ON DELETE CASCADE,
  KEY idx_data (data),
  KEY idx_saldata (saldata)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tab_aliquote_iva (
  codice VARCHAR(10) PRIMARY KEY COMMENT 'es. 22, 10, 4, 5, N1, N2.., Aliquota, Esente',
  aliquota DECIMAL(5,2) NULL COMMENT 'NULL per nature/esenti',
  descrizione VARCHAR(80) NULL,
  attivo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tab_pagamenti (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codice VARCHAR(5) NOT NULL,
  descrizione VARCHAR(120) NOT NULL,
  giorni INT NOT NULL DEFAULT 30 COMMENT 'gg fine mese (FM) o data fine (DF), 0=immediato',
  fine_mese TINYINT(1) NOT NULL DEFAULT 1,
  tipo VARCHAR(20) NOT NULL DEFAULT 'bonifico' COMMENT 'bonifico, riba, assegno, contanti, carta',
  attivo TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uk_cod_desc (codice, descrizione)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tab_unita_misura (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codice VARCHAR(10) NOT NULL UNIQUE,
  descrizione VARCHAR(60) NULL,
  attivo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tab_dicitura (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codice VARCHAR(10) NOT NULL,
  descrizione VARCHAR(200) NOT NULL,
  attivo TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uk_cod_desc (codice, descrizione)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tab_banche (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  agenzia VARCHAR(150) NULL,
  iban VARCHAR(35) NOT NULL,
  bic VARCHAR(15) NULL,
  intestazione VARCHAR(150) NULL,
  attivo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS articoli (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codice VARCHAR(30) NOT NULL,
  descrizione VARCHAR(300) NOT NULL,
  um VARCHAR(10) NULL,
  attivo TINYINT(1) NOT NULL DEFAULT 1,
  prezzo_vendita DECIMAL(12,4) NOT NULL DEFAULT 0,
  prezzo_acquisto DECIMAL(12,4) NOT NULL DEFAULT 0,
  sconto_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
  cod_iva VARCHAR(10) NOT NULL DEFAULT '22',
  giacenza DECIMAL(12,4) NOT NULL DEFAULT 0,
  soglia_giacenza DECIMAL(12,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_codice (codice)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS movimenti_articoli (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  data_mov DATE NOT NULL,
  articolo_id INT UNSIGNED NOT NULL,
  documento_id INT UNSIGNED NULL,
  quantita DECIMAL(12,4) NOT NULL DEFAULT 0 COMMENT '>0 carica, <0 scarica',
  prezzo_unitario DECIMAL(12,4) NULL,
  note VARCHAR(200) NULL,
  FOREIGN KEY (articolo_id) REFERENCES articoli(id),
  KEY idx_data (data_mov),
  KEY idx_articolo (articolo_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  chiave VARCHAR(60) PRIMARY KEY,
  valore TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS utenti (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  nome VARCHAR(100) NULL,
  admin TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;